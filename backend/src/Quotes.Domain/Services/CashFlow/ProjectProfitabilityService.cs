namespace Quotes.Domain.Services.CashFlow;

public sealed record ProjectProfitabilitySummary(
    long QuotedTotalMinor,
    long EstimatedCatalogCostMinor,
    long TotalCollectedMinor,
    long ReceivableMinor,
    long NetInvoicedMinor,
    long PendingToInvoiceMinor,
    long RealExpenseMinor,
    long ProjectCashFlowMinor,
    long ProjectedProfitMinor,
    decimal RealMarginPercent,
    long CostDeviationMinor);

/// <summary>
/// Metricas exactas de rentabilidad por obra (PRD.md seccion 7.4).
/// </summary>
public static class ProjectProfitabilityService
{
    public static ProjectProfitabilitySummary Calculate(
        long quotedTotalMinor,
        long estimatedCatalogCostMinor,
        long totalCollectedMinor,
        long netInvoicedMinor,
        long realExpenseMinor)
    {
        var receivable = quotedTotalMinor - totalCollectedMinor;
        var pendingToInvoice = quotedTotalMinor - netInvoicedMinor;
        var projectCashFlow = totalCollectedMinor - realExpenseMinor;
        var projectedProfit = quotedTotalMinor - realExpenseMinor;
        var marginPercent = quotedTotalMinor > 0
            ? Math.Round((decimal)projectedProfit / quotedTotalMinor * 100m, 2, MidpointRounding.AwayFromZero)
            : 0m;
        var costDeviation = realExpenseMinor - estimatedCatalogCostMinor;

        return new ProjectProfitabilitySummary(
            quotedTotalMinor,
            estimatedCatalogCostMinor,
            totalCollectedMinor,
            receivable,
            netInvoicedMinor,
            pendingToInvoice,
            realExpenseMinor,
            projectCashFlow,
            projectedProfit,
            marginPercent,
            costDeviation);
    }
}
