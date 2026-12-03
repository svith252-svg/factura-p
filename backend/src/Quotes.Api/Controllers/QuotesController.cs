using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quotes.Api.Auth;
using Quotes.Application.Features.CashFlow;
using Quotes.Application.Features.Quotes;
using Quotes.Domain.Enums;
using Quotes.Domain.Services.CashFlow;

namespace Quotes.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/quotes")]
public sealed class QuotesController : ControllerBase
{
    private readonly QuotesService _service;
    private readonly CashFlowService _cashFlow;

    public QuotesController(QuotesService service, CashFlowService cashFlow)
    {
        _service = service;
        _cashFlow = cashFlow;
    }

    [HttpGet]
    public async Task<IActionResult> List(
        [FromQuery] string? search,
        [FromQuery] QuoteStatus? status,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default) =>
        Ok(await _service.ListAsync(search, status, page, pageSize, ct));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<QuoteDto>> Get(Guid id, CancellationToken ct) =>
        Ok(await _service.GetAsync(id, ct));

    [HttpGet("{id:guid}/financial-summary")]
    public async Task<ActionResult<ProjectProfitabilitySummary>> GetFinancialSummary(Guid id, CancellationToken ct) =>
        Ok(await _cashFlow.GetQuoteFinancialSummaryAsync(id, ct));

    [HttpPost]
    [Authorize(Policy = AuthorizationPolicies.CanManageClients)]
    public async Task<ActionResult<QuoteDto>> Create([FromBody] QuoteUpsertRequest request, [FromQuery] Guid? id, CancellationToken ct)
    {
        var created = await _service.CreateAsync(id, request, ct);
        return CreatedAtAction(nameof(Get), new { id = created.Id }, created);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = AuthorizationPolicies.CanManageClients)]
    public async Task<ActionResult<QuoteDto>> Update(Guid id, [FromBody] QuoteUpsertRequest request, [FromQuery] int? expectedVersion, CancellationToken ct) =>
        Ok(await _service.UpdateAsync(id, request, expectedVersion, ct));

    [HttpPost("{id:guid}/emit")]
    [Authorize(Policy = AuthorizationPolicies.CanManageClients)]
    public async Task<ActionResult<QuoteDto>> Emit(Guid id, CancellationToken ct) =>
        Ok(await _service.EmitAsync(id, ct));

    [HttpPost("{id:guid}/status")]
    [Authorize(Policy = AuthorizationPolicies.CanAcceptQuotes)]
    public async Task<ActionResult<QuoteDto>> ChangeStatus(Guid id, [FromBody] QuoteStatusRequest request, CancellationToken ct) =>
        Ok(await _service.ChangeStatusAsync(id, request.Status, ct));

    [HttpPost("{id:guid}/duplicate")]
    [Authorize(Policy = AuthorizationPolicies.CanManageClients)]
    public async Task<ActionResult<QuoteDto>> Duplicate(Guid id, CancellationToken ct)
    {
        var created = await _service.DuplicateAsync(id, ct);
        return CreatedAtAction(nameof(Get), new { id = created.Id }, created);
    }

    [HttpDelete("{id:guid}")]
    [Authorize(Policy = AuthorizationPolicies.CanManageClients)]
    public async Task<IActionResult> Delete(Guid id, [FromQuery] int? expectedVersion, CancellationToken ct)
    {
        await _service.DeleteAsync(id, expectedVersion, tolerateMissing: false, ct);
        return NoContent();
    }
}
