using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quotes.Api.Auth;
using Quotes.Api.Services;
using Quotes.Application.Common;
using Quotes.Application.Features.Payments;

namespace Quotes.Api.Controllers;

[ApiController]
[Route("api/v1")]
public sealed class PaymentLinksController : ControllerBase
{
    private const int MaximumWebhookBodyBytes = 64 * 1024;
    private static readonly string[] SupportedWebhookProviders = ["CULQI", "IZIPAY", "NIUBIZ"];

    private readonly IPaymentLinksService _service;
    private readonly IReceiptDeliveryService _receiptDelivery;
    private readonly IConfiguration _configuration;

    public PaymentLinksController(
        IPaymentLinksService service,
        IReceiptDeliveryService receiptDelivery,
        IConfiguration configuration)
    {
        _service = service;
        _receiptDelivery = receiptDelivery;
        _configuration = configuration;
    }

    [HttpPost("payment-links")]
    [Authorize(Policy = AuthorizationPolicies.CanManageCash)]
    public async Task<ActionResult<PaymentLinkResponse>> Create(
        [FromBody] CreatePaymentLinkRequest request,
        CancellationToken ct)
    {
        var created = await _service.CreateAsync(request, ct);
        return CreatedAtAction(nameof(GetPublic), new { code = created.Code }, created);
    }

    [HttpGet("payment-links")]
    [Authorize]
    public async Task<ActionResult<PagedResult<PaymentLinkResponse>>> List(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default) =>
        Ok(await _service.ListAsync(page, pageSize, ct));

    [HttpGet("public/pay/{code}")]
    [AllowAnonymous]
    public async Task<ActionResult<PublicPaymentLinkResponse>> GetPublic(string code, CancellationToken ct) =>
        Ok(await _service.GetPublicAsync(code, ct));

    [HttpPost("payment-links/{id:guid}/confirm")]
    [Authorize(Policy = AuthorizationPolicies.CanManageCash)]
    public async Task<ActionResult<PaymentConfirmationResponse>> ConfirmManual(
        Guid id,
        [FromBody] ConfirmManualPaymentRequest request,
        CancellationToken ct)
    {
        var result = await _service.ConfirmManualAsync(id, request.ExternalPaymentId, ct);
        var delivery = result.WasAlreadyPaid
            ? null
            : await _receiptDelivery.DeliverForCompanyAsync(
                result.CompanyId,
                result.ReceiptId,
                result.DeliveryChannel!,
                ct);
        return Ok(new PaymentConfirmationResponse(
            result.PaymentLinkId,
            "PAGADO",
            result.ReceiptId,
            result.ReceiptNumber,
            delivery?.ShareUrl,
            delivery?.WhatsAppUrl));
    }

    [HttpPost("webhooks/payments/{provider}")]
    [AllowAnonymous]
    [Consumes("application/json")]
    public async Task<ActionResult<PaymentConfirmationResponse>> ReceivePaymentWebhook(
        string provider,
        CancellationToken ct)
    {
        var normalizedProvider = provider.Trim().ToUpperInvariant();
        if (!SupportedWebhookProviders.Contains(normalizedProvider, StringComparer.Ordinal))
        {
            throw AppException.BadRequest("PAYMENT_WEBHOOK_PROVIDER_UNSUPPORTED", "El proveedor del webhook no está soportado.");
        }

        var secret = _configuration[$"PAYMENT_WEBHOOK_SECRET_{normalizedProvider}"];
        if (string.IsNullOrWhiteSpace(secret))
        {
            secret = _configuration["PAYMENT_WEBHOOK_SECRET"];
        }

        if (string.IsNullOrWhiteSpace(secret))
        {
            throw new AppException(
                StatusCodes.Status503ServiceUnavailable,
                "PAYMENT_WEBHOOK_NOT_CONFIGURED",
                "No hay un secreto configurado para verificar este webhook de pago.");
        }

        var signatureHeader = GetSignatureHeaderName();
        var signature = Request.Headers.TryGetValue(signatureHeader, out var headerValues) &&
                        headerValues.Count == 1 &&
                        headerValues[0]?.Length <= 128
            ? headerValues[0]
            : null;
        if (string.IsNullOrWhiteSpace(signature))
        {
            throw AppException.Unauthorized("PAYMENT_WEBHOOK_SIGNATURE_INVALID", "La firma del webhook no es válida.");
        }

        var body = await ReadWebhookBodyAsync(ct);
        if (!PaymentWebhookSignatureVerifier.IsValid(secret, body, signature))
        {
            throw AppException.Unauthorized("PAYMENT_WEBHOOK_SIGNATURE_INVALID", "La firma del webhook no es válida.");
        }

        PaymentWebhookRequest request;
        try
        {
            request = JsonSerializer.Deserialize<PaymentWebhookRequest>(body, JsonDefaults.Options)
                      ?? throw new JsonException();
        }
        catch (JsonException)
        {
            throw AppException.BadRequest("PAYMENT_WEBHOOK_PAYLOAD_INVALID", "El cuerpo del webhook de pago no es válido.");
        }

        var result = await _service.ProcessWebhookAsync(normalizedProvider, request, ct);
        var delivery = result.WasAlreadyPaid
            ? null
            : await _receiptDelivery.DeliverForCompanyAsync(
                result.CompanyId,
                result.ReceiptId,
                result.DeliveryChannel!,
                ct);
        return Ok(new PaymentConfirmationResponse(
            result.PaymentLinkId,
            "PAGADO",
            result.ReceiptId,
            result.ReceiptNumber,
            delivery?.ShareUrl,
            delivery?.WhatsAppUrl));
    }

    private string GetSignatureHeaderName()
    {
        var headerName = _configuration["PAYMENT_WEBHOOK_SIGNATURE_HEADER"];
        if (string.IsNullOrWhiteSpace(headerName))
        {
            return "X-Payment-Signature";
        }

        var normalized = headerName.Trim();
        if (normalized.Length > 128 ||
            normalized.Length == 0 ||
            normalized.Any(character => !char.IsAsciiLetterOrDigit(character) && character != '-'))
        {
            throw new AppException(
                StatusCodes.Status503ServiceUnavailable,
                "PAYMENT_WEBHOOK_CONFIGURATION_INVALID",
                "El encabezado de firma configurado para webhooks no es válido.");
        }

        return normalized;
    }

    private async Task<byte[]> ReadWebhookBodyAsync(CancellationToken ct)
    {
        if (Request.ContentLength > MaximumWebhookBodyBytes)
        {
            throw new AppException(
                StatusCodes.Status413RequestEntityTooLarge,
                "PAYMENT_WEBHOOK_BODY_TOO_LARGE",
                "El cuerpo del webhook supera el tamaño permitido.");
        }

        await using var buffer = new MemoryStream();
        var chunk = new byte[4096];
        while (true)
        {
            var read = await Request.Body.ReadAsync(chunk.AsMemory(), ct);
            if (read == 0)
            {
                break;
            }

            if (buffer.Length + read > MaximumWebhookBodyBytes)
            {
                throw new AppException(
                    StatusCodes.Status413RequestEntityTooLarge,
                    "PAYMENT_WEBHOOK_BODY_TOO_LARGE",
                    "El cuerpo del webhook supera el tamaño permitido.");
            }

            await buffer.WriteAsync(chunk.AsMemory(0, read), ct);
        }

        return buffer.ToArray();
    }
}
