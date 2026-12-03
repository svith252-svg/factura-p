using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quotes.Application.Features.Reports;

namespace Quotes.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/reports")]
public sealed class ReportsController : ControllerBase
{
    private readonly ReportsService _service;

    public ReportsController(ReportsService service)
    {
        _service = service;
    }

    [HttpGet("dashboard")]
    public async Task<ActionResult<DashboardReportDto>> Dashboard(CancellationToken ct) =>
        Ok(await _service.GetDashboardAsync(ct));

    [HttpGet("quotes")]
    public async Task<ActionResult<QuotesCommercialReportDto>> Quotes(
        [FromQuery] DateTime? fromUtc,
        [FromQuery] DateTime? toUtc,
        CancellationToken ct) =>
        Ok(await _service.GetQuotesReportAsync(fromUtc, toUtc, ct));

    [HttpGet("cashflow")]
    public async Task<ActionResult<CashFlowReportDto>> CashFlow(
        [FromQuery] DateTime? fromUtc,
        [FromQuery] DateTime? toUtc,
        CancellationToken ct) =>
        Ok(await _service.GetCashFlowReportAsync(fromUtc, toUtc, ct));

    [HttpGet("project-profitability")]
    public async Task<ActionResult<IReadOnlyList<ProjectProfitabilityRowDto>>> ProjectProfitability(CancellationToken ct) =>
        Ok(await _service.GetProjectProfitabilityReportAsync(ct));

    [HttpGet("sales-ledger")]
    public async Task<ActionResult<SalesLedgerReportDto>> SalesLedger(
        [FromQuery] DateTime? fromUtc,
        [FromQuery] DateTime? toUtc,
        CancellationToken ct) =>
        Ok(await _service.GetSalesLedgerReportAsync(fromUtc, toUtc, ct));
}
