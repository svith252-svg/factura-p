using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quotes.Api.Auth;
using Quotes.Application.Features.Receipts;
using Quotes.Domain.Enums;

namespace Quotes.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/receipts")]
public sealed class ReceiptsController : ControllerBase
{
    private readonly ReceiptsService _service;

    public ReceiptsController(ReceiptsService service)
    {
        _service = service;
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
    public async Task<ActionResult<ReceiptDto>> Emit([FromBody] EmitReceiptRequest request, [FromQuery] Guid? id, CancellationToken ct) =>
        Ok(await _service.EmitAsync(id, request, ct));

    [HttpPost("{id:guid}/credit-note")]
    [Authorize(Policy = AuthorizationPolicies.CanManageCash)]
    public async Task<ActionResult<ReceiptDto>> IssueCreditNote(Guid id, [FromBody] IssueCreditNoteRequest request, [FromQuery] Guid? creditNoteId, CancellationToken ct) =>
        Ok(await _service.IssueCreditNoteAsync(id, creditNoteId, request, ct));

    [HttpPost("{id:guid}/void")]
    [Authorize(Policy = AuthorizationPolicies.CanManageCash)]
    public async Task<ActionResult<ReceiptDto>> Void(Guid id, [FromBody] VoidReceiptRequest request, CancellationToken ct) =>
        Ok(await _service.VoidReceiptAsync(id, request, ct));
}
