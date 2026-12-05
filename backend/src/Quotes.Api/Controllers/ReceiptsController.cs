using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quotes.Api.Auth;
using Quotes.Api.Services;
using Quotes.Application.Common;
using Quotes.Application.Features.Receipts;
using Quotes.Domain.Enums;

namespace Quotes.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/receipts")]
public sealed class ReceiptsController : ControllerBase
{
    private readonly ReceiptsService _service;
    private readonly IReceiptDeliveryService _deliveryService;
    private readonly BatchImportService _batchImportService;

    public ReceiptsController(
        ReceiptsService service,
        IReceiptDeliveryService deliveryService,
        BatchImportService batchImportService)
    {
        _service = service;
        _deliveryService = deliveryService;
        _batchImportService = batchImportService;
    }

    [HttpGet]
    public async Task<IActionResult> List(
        [FromQuery] DocumentType? documentType,
        [FromQuery] ReceiptStatus? status,
        [FromQuery] string? search,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default) =>
        Ok(await _service.ListAsync(documentType, status, search, page, pageSize, ct));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<ReceiptDto>> Get(Guid id, CancellationToken ct) =>
        Ok(await _service.GetAsync(id, ct));

    [HttpPost("emit")]
    [Authorize(Policy = AuthorizationPolicies.CanManageCash)]
    public async Task<ActionResult<ReceiptDto>> Emit(
        [FromBody] EmitReceiptRequest request,
        [FromQuery] Guid? id,
        [FromHeader(Name = "Idempotency-Key")] string? idempotencyKey,
        CancellationToken ct) =>
        Ok(await _service.EmitAsync(id, request, ct, idempotencyKey));

    [HttpPost("batch-import")]
    [Authorize(Policy = AuthorizationPolicies.CanManageCash)]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(11 * 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = 11 * 1024 * 1024)]
    public async Task<ActionResult<BatchImportResponse>> BatchImport(
        [FromForm] IFormFile? file,
        CancellationToken ct)
    {
        if (file is null || file.Length == 0 || file.Length > 10 * 1024 * 1024)
        {
            throw AppException.BadRequest("BATCH_FILE_SIZE_INVALID", "Selecciona un archivo CSV o XLSX de hasta 10 MB.");
        }

        await using var stream = new MemoryStream();
        await file.CopyToAsync(stream, ct);
        return Ok(await _batchImportService.ImportAsync(file.FileName, stream.ToArray(), ct));
    }

    [HttpPost("{id:guid}/credit-note")]
    [Authorize(Policy = AuthorizationPolicies.CanManageCash)]
    public async Task<ActionResult<ReceiptDto>> IssueCreditNote(
        Guid id,
        [FromBody] IssueCreditNoteRequest request,
        [FromQuery] Guid? creditNoteId,
        [FromHeader(Name = "Idempotency-Key")] string? idempotencyKey,
        CancellationToken ct) =>
        Ok(await _service.IssueCreditNoteAsync(id, creditNoteId, request, ct, idempotencyKey));

    [HttpPost("{id:guid}/void")]
    [Authorize(Policy = AuthorizationPolicies.CanManageCash)]
    public async Task<ActionResult<ReceiptDto>> Void(Guid id, [FromBody] VoidReceiptRequest request, CancellationToken ct) =>
        Ok(await _service.VoidReceiptAsync(id, request, ct));

    [HttpPost("{id:guid}/retry-sunat")]
    [Authorize(Policy = AuthorizationPolicies.CanManageCash)]
    public async Task<ActionResult<ReceiptDto>> RetrySunat(Guid id, CancellationToken ct) =>
        Ok(await _service.RetrySunatAsync(id, ct));

    [HttpGet("{id:guid}/files/{type}")]
    public async Task<IActionResult> GetFiscalFile(Guid id, string type, CancellationToken ct)
    {
        var (content, fileName) = await _service.OpenFiscalFileAsync(id, type, ct);
        return File(content, "application/xml", fileName);
    }

    /// <summary>Envía el comprobante por correo o devuelve un enlace de envío por WhatsApp.</summary>
    [HttpPost("{id:guid}/deliver")]
    [Authorize(Policy = AuthorizationPolicies.CanManageCash)]
    [ProducesResponseType(typeof(ReceiptDeliveryResponse), StatusCodes.Status200OK)]
    public async Task<ActionResult<ReceiptDeliveryResponse>> Deliver(
        Guid id,
        [FromBody] DeliverReceiptRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _deliveryService.DeliverAsync(id, request.Channel, cancellationToken));
}

/// <summary>Solicita la entrega de un comprobante por EMAIL o WHATSAPP.</summary>
public sealed record DeliverReceiptRequest
{
    /// <summary>Canal de entrega: EMAIL o WHATSAPP.</summary>
    public required string Channel { get; init; }
}
