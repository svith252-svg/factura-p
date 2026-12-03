using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quotes.Api.Auth;
using Quotes.Application.Features.CashFlow;

namespace Quotes.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/cashflow")]
public sealed class CashFlowController : ControllerBase
{
    private readonly CashFlowService _service;

    public CashFlowController(CashFlowService service)
    {
        _service = service;
    }

    [HttpGet("accounts")]
    public async Task<ActionResult<IReadOnlyList<FinancialAccountDto>>> ListAccounts(CancellationToken ct) =>
        Ok(await _service.ListAccountsAsync(ct));

    [HttpPost("accounts")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<ActionResult<FinancialAccountDto>> CreateAccount([FromBody] FinancialAccountUpsertRequest request, [FromQuery] Guid? id, CancellationToken ct) =>
        Ok(await _service.UpsertAccountAsync(id, request, null, ct));

    [HttpPut("accounts/{id:guid}")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<ActionResult<FinancialAccountDto>> UpdateAccount(Guid id, [FromBody] FinancialAccountUpsertRequest request, [FromQuery] int? expectedVersion, CancellationToken ct) =>
        Ok(await _service.UpsertAccountAsync(id, request, expectedVersion, ct));

    [HttpGet("categories")]
    public async Task<ActionResult<IReadOnlyList<CashCategoryDto>>> ListCategories(CancellationToken ct) =>
        Ok(await _service.ListCategoriesAsync(ct));

    [HttpPost("categories")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<ActionResult<CashCategoryDto>> CreateCategory([FromBody] CashCategoryUpsertRequest request, [FromQuery] Guid? id, CancellationToken ct) =>
        Ok(await _service.UpsertCategoryAsync(id, request, ct));

    [HttpPut("categories/{id:guid}")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<ActionResult<CashCategoryDto>> UpdateCategory(Guid id, [FromBody] CashCategoryUpsertRequest request, CancellationToken ct) =>
        Ok(await _service.UpsertCategoryAsync(id, request, ct));

    [HttpGet("sessions/active")]
    public async Task<ActionResult<CashSessionDto?>> GetActiveSession([FromQuery] Guid? financialAccountId, CancellationToken ct) =>
        Ok(await _service.GetActiveSessionAsync(financialAccountId, ct));

    [HttpPost("sessions/open")]
    [Authorize(Policy = AuthorizationPolicies.CanManageCash)]
    public async Task<ActionResult<CashSessionDto>> OpenSession([FromBody] OpenCashSessionRequest request, [FromQuery] Guid? id, CancellationToken ct) =>
        Ok(await _service.OpenSessionAsync(id, request, ct));

    [HttpPost("sessions/{id:guid}/close")]
    [Authorize(Policy = AuthorizationPolicies.CanManageCash)]
    public async Task<ActionResult<CashSessionDto>> CloseSession(Guid id, [FromBody] CloseCashSessionRequest request, CancellationToken ct) =>
        Ok(await _service.CloseSessionAsync(id, request, ct));

    [HttpGet("movements")]
    public async Task<IActionResult> ListMovements([FromQuery] Guid? accountId, [FromQuery] Guid? quoteId, [FromQuery] int page = 1, [FromQuery] int pageSize = 50, CancellationToken ct = default) =>
        Ok(await _service.ListMovementsAsync(accountId, quoteId, page, pageSize, ct));

    [HttpPost("movements")]
    [Authorize(Policy = AuthorizationPolicies.CanRecordCashMovement)]
    public async Task<ActionResult<CashMovementDto>> CreateMovement([FromBody] CreateCashMovementRequest request, [FromQuery] Guid? id, CancellationToken ct) =>
        Ok(await _service.CreateMovementAsync(id, request, ct));

    [HttpPost("transfers")]
    [Authorize(Policy = AuthorizationPolicies.CanManageCash)]
    public async Task<ActionResult<IReadOnlyList<CashMovementDto>>> Transfer([FromBody] TransferCashRequest request, CancellationToken ct) =>
        Ok(await _service.TransferAsync(request, ct));

    [HttpPost("movements/{id:guid}/reverse")]
    [Authorize(Policy = AuthorizationPolicies.CanManageCash)]
    public async Task<ActionResult<CashMovementDto>> Reverse(Guid id, [FromBody] ReverseCashMovementRequest request, CancellationToken ct) =>
        Ok(await _service.ReverseMovementAsync(id, request, ct));

    [HttpGet("receivables")]
    public async Task<ActionResult<IReadOnlyList<ReceivableScheduleItemDto>>> Receivables(CancellationToken ct) =>
        Ok(await _service.ListReceivablesAsync(ct));

    [HttpPost("quotes/{quoteId:guid}/collect")]
    [Authorize(Policy = AuthorizationPolicies.CanManageCash)]
    public async Task<ActionResult<CashMovementDto>> CollectQuote(Guid quoteId, [FromBody] CollectQuoteRequest request, CancellationToken ct) =>
        Ok(await _service.CollectQuoteAsync(quoteId, request, ct));
}
