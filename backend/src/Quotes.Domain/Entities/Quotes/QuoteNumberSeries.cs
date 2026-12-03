using Quotes.Domain.Common;

namespace Quotes.Domain.Entities.Quotes;

/// <summary>
/// Correlativo anual de presupuestos por prefijo (ej. COT-2026-0014).
/// </summary>
public class QuoteNumberSeries : EntityBase
{
    public Guid CompanyId { get; set; }
    public int Year { get; set; }
    public string Prefix { get; set; } = "COT";
    public long LastNumber { get; set; }
}
