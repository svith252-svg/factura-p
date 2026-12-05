using System.Net;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Domain.Enums;

namespace Quotes.Api.Services;

public sealed class WebhookDispatcher
{
    private static readonly TimeSpan ProcessingLease = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan MaximumRetryDelay = TimeSpan.FromHours(1);
    private const int MaximumAttempts = 8;

    private readonly IAppDbContext _db;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ISecretProtector _secretProtector;
    private readonly IDateTimeProvider _clock;
    private readonly ILogger<WebhookDispatcher> _logger;

    public WebhookDispatcher(
        IAppDbContext db,
        IHttpClientFactory httpClientFactory,
        ISecretProtector secretProtector,
        IDateTimeProvider clock,
        ILogger<WebhookDispatcher> logger)
    {
        _db = db;
        _httpClientFactory = httpClientFactory;
        _secretProtector = secretProtector;
        _clock = clock;
        _logger = logger;
    }

    public static string CreateSignature(string secret, string payload)
    {
        var digest = HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(payload));
        return $"sha256={Convert.ToHexString(digest).ToLowerInvariant()}";
    }

    public async Task<bool> DispatchOneAsync(CancellationToken ct)
    {
        var now = _clock.UtcNow;
        var delivery = await _db.WebhookDeliveries.IgnoreQueryFilters().AsNoTracking()
            .Where(item =>
                (item.Status == WebhookDeliveryStatus.PENDIENTE &&
                 (item.NextAttemptAtUtc == null || item.NextAttemptAtUtc <= now)) ||
                (item.Status == WebhookDeliveryStatus.PROCESANDO &&
                 item.ProcessingAtUtc <= now.Subtract(ProcessingLease)))
            .OrderBy(item => item.NextAttemptAtUtc ?? item.CreatedAtUtc)
            .FirstOrDefaultAsync(ct);
        if (delivery is null)
        {
            return false;
        }

        var claimed = await _db.WebhookDeliveries.IgnoreQueryFilters()
            .Where(item => item.Id == delivery.Id && item.CompanyId == delivery.CompanyId &&
                           ((item.Status == WebhookDeliveryStatus.PENDIENTE &&
                             (item.NextAttemptAtUtc == null || item.NextAttemptAtUtc <= now)) ||
                            (item.Status == WebhookDeliveryStatus.PROCESANDO &&
                             item.ProcessingAtUtc <= now.Subtract(ProcessingLease))))
            .ExecuteUpdateAsync(
                setters => setters
                    .SetProperty(item => item.Status, WebhookDeliveryStatus.PROCESANDO)
                    .SetProperty(item => item.ProcessingAtUtc, now)
                    .SetProperty(item => item.Attempts, item => item.Attempts + 1)
                    .SetProperty(item => item.Version, item => item.Version + 1)
                    .SetProperty(item => item.UpdatedAtUtc, now),
                ct);
        if (claimed == 0)
        {
            return true;
        }

        var endpoint = await _db.WebhookEndpoints.IgnoreQueryFilters().AsNoTracking()
            .FirstOrDefaultAsync(
                item => item.Id == delivery.WebhookEndpointId && item.CompanyId == delivery.CompanyId,
                ct);
        if (endpoint is null || !endpoint.IsActive)
        {
            await CompleteAsync(delivery.Id, delivery.CompanyId, null, false, "El webhook ya no está disponible.", retryable: false, ct);
            return true;
        }

        try
        {
            var secret = _secretProtector.Unprotect("webhook-signing-secret", endpoint.SigningSecretEncrypted);
            using var request = new HttpRequestMessage(HttpMethod.Post, endpoint.Url)
            {
                Content = new StringContent(delivery.PayloadJson, Encoding.UTF8, "application/json")
            };
            request.Headers.TryAddWithoutValidation("X-Signature-256", CreateSignature(secret, delivery.PayloadJson));
            request.Headers.TryAddWithoutValidation("X-Webhook-Event", delivery.EventType);
            request.Headers.TryAddWithoutValidation("X-Webhook-Delivery", delivery.Id.ToString());
            using var response = await _httpClientFactory.CreateClient("webhooks").SendAsync(
                request,
                HttpCompletionOption.ResponseHeadersRead,
                ct);

            var retryable = response.StatusCode == HttpStatusCode.RequestTimeout ||
                            response.StatusCode == (HttpStatusCode)429 ||
                            (int)response.StatusCode >= 500;
            await CompleteAsync(
                delivery.Id,
                delivery.CompanyId,
                (int)response.StatusCode,
                response.IsSuccessStatusCode,
                response.IsSuccessStatusCode ? null : $"El endpoint respondió HTTP {(int)response.StatusCode}.",
                retryable,
                ct);
        }
        catch (HttpRequestException exception)
        {
            _logger.LogWarning(exception, "No se pudo enviar el webhook {DeliveryId}.", delivery.Id);
            await CompleteAsync(delivery.Id, delivery.CompanyId, null, false, "No se pudo conectar con el endpoint.", retryable: true, ct);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            await CompleteAsync(delivery.Id, delivery.CompanyId, null, false, "El endpoint excedió el tiempo de espera.", retryable: true, ct);
        }
        catch (System.Security.Cryptography.CryptographicException exception)
        {
            _logger.LogError(exception, "No se pudo descifrar el secreto del webhook {EndpointId}.", endpoint.Id);
            await CompleteAsync(delivery.Id, delivery.CompanyId, null, false, "No se pudo abrir el secreto de firma.", retryable: false, ct);
        }

        return true;
    }

    private async Task CompleteAsync(
        Guid deliveryId,
        Guid companyId,
        int? statusCode,
        bool succeeded,
        string? error,
        bool retryable,
        CancellationToken ct)
    {
        var delivery = await _db.WebhookDeliveries.IgnoreQueryFilters()
            .FirstOrDefaultAsync(item => item.Id == deliveryId && item.CompanyId == companyId, ct);
        if (delivery is null)
        {
            return;
        }

        delivery.HttpStatusCode = statusCode;
        delivery.ProcessingAtUtc = null;
        delivery.LastErrorMessage = error;
        if (succeeded)
        {
            delivery.Status = WebhookDeliveryStatus.ENTREGADO;
            delivery.DeliveredAtUtc = _clock.UtcNow;
            delivery.NextAttemptAtUtc = null;
        }
        else if (retryable && delivery.Attempts < MaximumAttempts)
        {
            delivery.Status = WebhookDeliveryStatus.PENDIENTE;
            var delaySeconds = Math.Min(15 * Math.Pow(2, delivery.Attempts - 1), MaximumRetryDelay.TotalSeconds);
            delivery.NextAttemptAtUtc = _clock.UtcNow.AddSeconds(delaySeconds);
        }
        else
        {
            delivery.Status = WebhookDeliveryStatus.FALLIDO;
            delivery.NextAttemptAtUtc = null;
        }

        await _db.SaveChangesAsync(ct);
    }
}
