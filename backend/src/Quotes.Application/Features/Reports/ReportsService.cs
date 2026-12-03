using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Application.Features.CashFlow;
using Quotes.Domain.Enums;
using Quotes.Domain.Services.CashFlow;

namespace Quotes.Application.Features.Reports;

public sealed record CurrencyTotalDto(string CurrencyIso, long AmountMinor);

public sealed record QuoteStatusCountDto(string Status, int Count);

public sealed record DashboardReportDto(
    DateTime GeneratedAtUtc,
    IReadOnlyList<QuoteStatusCountDto> QuotesByStatus,
    IReadOnlyList<CurrencyTotalDto> AccountBalancesByCurrency,
    IReadOnlyList<CurrencyTotalDto> OverdueReceivablesByCurrency,
    IReadOnlyList<CurrencyTotalDto> PendingReceivablesByCurrency,
    int OverdueInstallmentsCount,
    IReadOnlyList<CurrencyTotalDto> MonthlySalesByCurrency,
    int MonthlyReceiptsCount);

public sealed record QuotesReportRowDto(
    Guid QuoteId,
    string Code,
    string ProjectName,
    string ClientName,
    string Status,
    string CurrencyIso,
    long TotalFinalMinor,
    DateTime IssuedAtUtc);

public sealed record QuotesCommercialReportDto(
    int TotalQuotes,
    int AcceptedCount,
    decimal AcceptanceRatePercent,
    IReadOnlyList<QuoteStatusCountDto> ByStatus,
    IReadOnlyList<CurrencyTotalDto> TotalQuotedByCurrency,
    IReadOnlyList<CurrencyTotalDto> AcceptedQuotedByCurrency,
    IReadOnlyList<QuotesReportRowDto> Items);

public sealed record CashFlowCurrencySectionDto(
    string CurrencyIso,
    long RealInflowsMinor,
    long RealOutflowsMinor,
    long RealNetCashFlowMinor,
    long ProjectedReceivablesMinor,
    long OverdueProjectedMinor);

public sealed record CashFlowReportDto(
    DateTime FromUtc,
    DateTime ToUtc,
    IReadOnlyList<CashFlowCurrencySectionDto> RealVsProjectedByCurrency);

public sealed record ProjectProfitabilityRowDto(
    Guid QuoteId,
    string Code,
    string ProjectName,
    string ClientName,
    string CurrencyIso,
    ProjectProfitabilitySummary Summary);

public sealed record SalesLedgerRowDto(
    Guid ReceiptId,
    string Number,
    string DocumentType,
    DateTime IssuedAtUtc,
    string ClientDocumentType,
    string? ClientDocumentNumber,
    string ClientName,
    string CurrencyIso,
    long TaxableAmountMinor,
    long TaxAmountMinor,
    long TotalAmountMinor,
    string Status,
    string TaxStatus);

public sealed record SalesLedgerReportDto(
    DateTime FromUtc,
    DateTime ToUtc,
    IReadOnlyList<CurrencyTotalDto> NetSalesByCurrency,
    IReadOnlyList<SalesLedgerRowDto> Rows);

/// <summary>
/// Reportes gerenciales y libro de ventas con separacion estricta por moneda y Flujo Real vs Proyectado.
/// </summary>
public sealed class ReportsService
{
    private readonly IAppDbContext _db;
    private readonly IDateTimeProvider _clock;

    public ReportsService(IAppDbContext db, IDateTimeProvider clock)
    {
        _db = db;
        _clock = clock;
    }

    public async Task<DashboardReportDto> GetDashboardAsync(CancellationToken ct)
    {
        var now = _clock.UtcNow;
        var monthStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);

        var quotes = await _db.Quotes.AsNoTracking()
            .Select(q => new { q.Status, q.CurrencyIso, q.TotalFinalMinor })
            .ToListAsync(ct);

        var quotesByStatus = quotes
            .GroupBy(q => q.Status.ToString())
            .Select(g => new QuoteStatusCountDto(g.Key, g.Count()))
            .OrderBy(x => x.Status)
            .ToList();

        var accounts = await _db.FinancialAccounts.AsNoTracking()
            .Where(a => a.IsActive)
            .Select(a => new { a.Id, a.CurrencyIso, a.InitialBalanceMinor })
            .ToListAsync(ct);

        var movements = await _db.CashMovements.AsNoTracking()
            .Where(m => m.Status == CashMovementStatus.CONFIRMADO || m.Status == CashMovementStatus.EXTORNADO)
            .Select(m => new { m.FinancialAccountId, m.MovementType, m.AmountMinor })
            .ToListAsync(ct);

        var deltaByAccount = movements
            .GroupBy(m => m.FinancialAccountId)
            .ToDictionary(
                g => g.Key,
                g => g.Sum(m => CashFlowService.IsInflowType(m.MovementType) ? m.AmountMinor : -m.AmountMinor));

        var balancesByCurrency = accounts
            .GroupBy(a => a.CurrencyIso)
            .Select(g => new CurrencyTotalDto(
                g.Key,
                g.Sum(a => a.InitialBalanceMinor + deltaByAccount.GetValueOrDefault(a.Id, 0))))
            .ToList();

        var schedules = await _db.QuotePaymentSchedules.AsNoTracking()
            .Where(s => s.PaidAmountMinor < s.DueAmountMinor)
            .Join(_db.Quotes.AsNoTracking(), s => s.QuoteId, q => q.Id, (s, q) => new
            {
                q.CurrencyIso,
                PendingMinor = s.DueAmountMinor - s.PaidAmountMinor,
                IsOverdue = s.DueDateUtc < now
            })
            .ToListAsync(ct);

        var overdueByCurrency = schedules
            .Where(s => s.IsOverdue)
            .GroupBy(s => s.CurrencyIso)
            .Select(g => new CurrencyTotalDto(g.Key, g.Sum(x => x.PendingMinor)))
            .ToList();

        var pendingByCurrency = schedules
            .GroupBy(s => s.CurrencyIso)
            .Select(g => new CurrencyTotalDto(g.Key, g.Sum(x => x.PendingMinor)))
            .ToList();

        var monthReceipts = await _db.Receipts.AsNoTracking()
            .Where(r => r.IssuedAtUtc >= monthStart &&
                        (r.Status == ReceiptStatus.EMITIDO || r.Status == ReceiptStatus.ANULADO_POR_NC || r.Status == ReceiptStatus.PENDIENTE_EMISION_OFICIAL))
            .Select(r => new { r.CurrencyIso, r.DocumentType, r.TotalAmountMinor })
            .ToListAsync(ct);

        var monthlySales = monthReceipts
            .GroupBy(r => r.CurrencyIso)
            .Select(g => new CurrencyTotalDto(
                g.Key,
                g.Sum(r => r.DocumentType == DocumentType.NOTA_CREDITO ? -r.TotalAmountMinor : r.TotalAmountMinor)))
            .ToList();

        return new DashboardReportDto(
            now,
            quotesByStatus,
            balancesByCurrency,
            overdueByCurrency,
            pendingByCurrency,
            schedules.Count(s => s.IsOverdue),
            monthlySales,
            monthReceipts.Count);
    }

    public async Task<QuotesCommercialReportDto> GetQuotesReportAsync(DateTime? fromUtc, DateTime? toUtc, CancellationToken ct)
    {
        var q = _db.Quotes.AsNoTracking();
        if (fromUtc.HasValue) q = q.Where(x => x.IssuedAtUtc >= fromUtc.Value);
        if (toUtc.HasValue) q = q.Where(x => x.IssuedAtUtc <= toUtc.Value);

        var rows = await q.OrderByDescending(x => x.IssuedAtUtc).ToListAsync(ct);
        var clientIds = rows.Select(x => x.ClientId).Distinct().ToList();
        var clientMap = await _db.Clients.AsNoTracking()
            .Where(c => clientIds.Contains(c.Id))
            .ToDictionaryAsync(c => c.Id, c => c.Name, ct);

        var accepted = rows.Count(r => r.Status == QuoteStatus.ACEPTADO);
        var rate = rows.Count > 0
            ? Math.Round((decimal)accepted / rows.Count * 100m, 2, MidpointRounding.AwayFromZero)
            : 0m;

        return new QuotesCommercialReportDto(
            rows.Count,
            accepted,
            rate,
            rows.GroupBy(r => r.Status.ToString()).Select(g => new QuoteStatusCountDto(g.Key, g.Count())).ToList(),
            rows.GroupBy(r => r.CurrencyIso).Select(g => new CurrencyTotalDto(g.Key, g.Sum(x => x.TotalFinalMinor))).ToList(),
            rows.Where(r => r.Status == QuoteStatus.ACEPTADO).GroupBy(r => r.CurrencyIso).Select(g => new CurrencyTotalDto(g.Key, g.Sum(x => x.TotalFinalMinor))).ToList(),
            rows.Select(r => new QuotesReportRowDto(
                r.Id,
                r.QuoteNumber ?? r.LocalCode,
                r.ProjectName,
                clientMap.GetValueOrDefault(r.ClientId, "Cliente"),
                r.Status.ToString(),
                r.CurrencyIso,
                r.TotalFinalMinor,
                r.IssuedAtUtc)).ToList());
    }

    public async Task<CashFlowReportDto> GetCashFlowReportAsync(DateTime? fromUtc, DateTime? toUtc, CancellationToken ct)
    {
        var from = fromUtc ?? _clock.UtcNow.AddDays(-30);
        var to = toUtc ?? _clock.UtcNow.AddDays(1);
        var now = _clock.UtcNow;

        var movements = await _db.CashMovements.AsNoTracking()
            .Where(m => m.OccurredAtUtc >= from && m.OccurredAtUtc <= to &&
                        (m.Status == CashMovementStatus.CONFIRMADO || m.Status == CashMovementStatus.EXTORNADO))
            .Select(m => new { m.CurrencyIso, m.MovementType, m.AmountMinor })
            .ToListAsync(ct);

        var projected = await _db.QuotePaymentSchedules.AsNoTracking()
            .Where(s => s.PaidAmountMinor < s.DueAmountMinor)
            .Join(_db.Quotes.AsNoTracking(), s => s.QuoteId, q => q.Id, (s, q) => new
            {
                q.CurrencyIso,
                PendingMinor = s.DueAmountMinor - s.PaidAmountMinor,
                IsOverdue = s.DueDateUtc < now
            })
            .ToListAsync(ct);

        var currencies = movements.Select(m => m.CurrencyIso)
            .Concat(projected.Select(p => p.CurrencyIso))
            .Distinct()
            .OrderBy(c => c)
            .ToList();

        var sections = new List<CashFlowCurrencySectionDto>(currencies.Count);
        foreach (var iso in currencies)
        {
            var movIso = movements.Where(m => m.CurrencyIso == iso).ToList();
            var realIn = movIso
                .Where(m => m.MovementType is CashMovementType.INGRESO or CashMovementType.AJUSTE_SOBRANTE)
                .Sum(m => m.AmountMinor);
            var realOut = movIso
                .Where(m => m.MovementType is CashMovementType.EGRESO or CashMovementType.AJUSTE_FALTANTE)
                .Sum(m => m.AmountMinor);

            var projIso = projected.Where(p => p.CurrencyIso == iso).ToList();
            var projTotal = projIso.Sum(p => p.PendingMinor);
            var projOverdue = projIso.Where(p => p.IsOverdue).Sum(p => p.PendingMinor);

            sections.Add(new CashFlowCurrencySectionDto(iso, realIn, realOut, realIn - realOut, projTotal, projOverdue));
        }

        return new CashFlowReportDto(from, to, sections);
    }

    public async Task<IReadOnlyList<ProjectProfitabilityRowDto>> GetProjectProfitabilityReportAsync(CancellationToken ct)
    {
        var quotes = await _db.Quotes.AsNoTracking()
            .Include(q => q.Items)
            .OrderByDescending(q => q.UpdatedAtUtc)
            .Take(100)
            .ToListAsync(ct);

        var quoteIds = quotes.Select(q => q.Id).ToList();
        var clientIds = quotes.Select(q => q.ClientId).Distinct().ToList();

        var clients = await _db.Clients.AsNoTracking()
            .Where(c => clientIds.Contains(c.Id))
            .ToDictionaryAsync(c => c.Id, c => c.Name, ct);

        var movements = await _db.CashMovements.AsNoTracking()
            .Where(m => m.QuoteId != null && quoteIds.Contains(m.QuoteId.Value) &&
                        (m.Status == CashMovementStatus.CONFIRMADO || m.Status == CashMovementStatus.EXTORNADO))
            .Select(m => new { QuoteId = m.QuoteId!.Value, m.MovementType, m.AmountMinor, m.AppliedQuoteAmountMinor })
            .ToListAsync(ct);

        var receipts = await _db.Receipts.AsNoTracking()
            .Where(r => r.QuoteId != null && quoteIds.Contains(r.QuoteId.Value) &&
                        (r.Status == ReceiptStatus.EMITIDO || r.Status == ReceiptStatus.ANULADO_POR_NC || r.Status == ReceiptStatus.PENDIENTE_EMISION_OFICIAL))
            .Select(r => new { QuoteId = r.QuoteId!.Value, r.DocumentType, r.TotalAmountMinor })
            .ToListAsync(ct);

        var result = new List<ProjectProfitabilityRowDto>(quotes.Count);
        foreach (var q in quotes)
        {
            var estCost = q.Items
                .Where(i => i.IsIncluded)
                .Sum(i => (long)Math.Round(i.FinalQuantity * i.CatalogPurchasePriceMinor, 0, MidpointRounding.AwayFromZero));

            var qMovs = movements.Where(m => m.QuoteId == q.Id).ToList();
            var collected = qMovs.Where(m => m.MovementType == CashMovementType.INGRESO)
                .Sum(m => m.AppliedQuoteAmountMinor ?? m.AmountMinor);
            var realExp = qMovs.Where(m => m.MovementType == CashMovementType.EGRESO)
                .Sum(m => m.AppliedQuoteAmountMinor ?? m.AmountMinor);

            var qRecs = receipts.Where(r => r.QuoteId == q.Id).ToList();
            var grossInv = qRecs.Where(r => r.DocumentType is DocumentType.BOLETA or DocumentType.FACTURA or DocumentType.NOTA_VENTA)
                .Sum(r => r.TotalAmountMinor);
            var cns = qRecs.Where(r => r.DocumentType == DocumentType.NOTA_CREDITO).Sum(r => r.TotalAmountMinor);

            result.Add(new ProjectProfitabilityRowDto(
                q.Id,
                q.QuoteNumber ?? q.LocalCode,
                q.ProjectName,
                clients.GetValueOrDefault(q.ClientId, "Cliente"),
                q.CurrencyIso,
                ProjectProfitabilityService.Calculate(q.TotalFinalMinor, estCost, collected, grossInv - cns, realExp)));
        }

        return result;
    }

    public async Task<SalesLedgerReportDto> GetSalesLedgerReportAsync(DateTime? fromUtc, DateTime? toUtc, CancellationToken ct)
    {
        var from = fromUtc ?? _clock.UtcNow.AddDays(-30);
        var to = toUtc ?? _clock.UtcNow.AddDays(1);

        var recs = await _db.Receipts.AsNoTracking()
            .Where(r => r.IssuedAtUtc >= from && r.IssuedAtUtc <= to)
            .OrderByDescending(r => r.IssuedAtUtc)
            .ToListAsync(ct);

        var netByCurrency = recs
            .Where(r => r.Status is ReceiptStatus.EMITIDO or ReceiptStatus.ANULADO_POR_NC or ReceiptStatus.PENDIENTE_EMISION_OFICIAL)
            .GroupBy(r => r.CurrencyIso)
            .Select(g => new CurrencyTotalDto(
                g.Key,
                g.Sum(r => r.DocumentType == DocumentType.NOTA_CREDITO ? -r.TotalAmountMinor : r.TotalAmountMinor)))
            .ToList();

        var rows = recs.Select(r => new SalesLedgerRowDto(
            r.Id,
            r.FullNumber ?? r.LocalReceiptCode,
            r.DocumentType.ToString(),
            r.IssuedAtUtc,
            r.ClientDocumentType.ToString(),
            r.ClientDocumentNumber,
            r.ClientName,
            r.CurrencyIso,
            r.TaxableAmountMinor,
            r.TaxAmountMinor,
            r.TotalAmountMinor,
            r.Status.ToString(),
            r.TaxStatus.ToString())).ToList();

        return new SalesLedgerReportDto(from, to, netByCurrency, rows);
    }
}
