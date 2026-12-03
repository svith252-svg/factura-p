using Quotes.Domain.Common;
using Quotes.Domain.Enums;

namespace Quotes.Domain.Entities.Quotes;

public class Quote : SyncEntityBase
{
    public string LocalCode { get; set; } = string.Empty;
    public string? QuoteNumber { get; set; }
    public Guid ClientId { get; set; }
    public Guid? TemplateId { get; set; }
    public string ProjectName { get; set; } = string.Empty;
    public string? ProjectAddress { get; set; }
    public QuoteStatus Status { get; set; } = QuoteStatus.BORRADOR;
    public string CurrencyIso { get; set; } = "PEN";
    public int CurrencyDecimals { get; set; } = 2;
    public TaxMode TaxMode { get; set; } = TaxMode.IMPUESTO_ANADIDO;
    public int TaxRateBps { get; set; } = 1800;
    public long SubtotalMinor { get; set; }
    public long LineDiscountTotalMinor { get; set; }
    public DiscountType GlobalDiscountType { get; set; } = DiscountType.NONE;
    public int GlobalDiscountBps { get; set; }
    public long GlobalDiscountMinor { get; set; }
    public long AdditionalChargesMinor { get; set; }
    public long TaxableBaseMinor { get; set; }
    public long TaxAmountMinor { get; set; }
    public long TotalFinalMinor { get; set; }
    public DateTime IssuedAtUtc { get; set; }
    public DateTime ValidUntilUtc { get; set; }
    public int ValidityDays { get; set; } = 15;
    public string? Notes { get; set; }
    public string? SnapshotJson { get; set; }
    public Guid CreatedByUserId { get; set; }
    public bool IsDemo { get; set; }

    public ICollection<QuoteDimension> Dimensions { get; set; } = new List<QuoteDimension>();
    public ICollection<QuoteItem> Items { get; set; } = new List<QuoteItem>();
    public ICollection<QuoteDiscount> Discounts { get; set; } = new List<QuoteDiscount>();
    public ICollection<QuoteCondition> Conditions { get; set; } = new List<QuoteCondition>();
    public ICollection<QuotePaymentSchedule> PaymentSchedules { get; set; } = new List<QuotePaymentSchedule>();
}

public class QuoteDimension : EntityBase
{
    public Guid QuoteId { get; set; }
    public string Key { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string Unit { get; set; } = "m";
    public bool IsDerived { get; set; }
    public bool IsManualOverride { get; set; }
    public string? Formula { get; set; }
    public decimal Value { get; set; }
    public int DisplayOrder { get; set; }
}

public class QuoteItem : EntityBase
{
    public Guid QuoteId { get; set; }
    public Guid? TemplateItemId { get; set; }
    public Guid? ProductId { get; set; }
    public string Name { get; set; } = string.Empty;
    public ConceptType ConceptType { get; set; } = ConceptType.MATERIAL;
    public InclusionRule InclusionRule { get; set; } = InclusionRule.OBLIGATORIO;
    public string Unit { get; set; } = "und";
    public string? FormulaUsed { get; set; }
    public decimal BaseQuantity { get; set; }
    public bool ApplyWaste { get; set; }
    public int WasteBps { get; set; }
    public decimal QuantityWithWaste { get; set; }
    public RoundingMode RoundingMode { get; set; } = RoundingMode.NONE;
    public decimal? CommercialStep { get; set; }
    public int? RoundingDecimals { get; set; }
    public decimal FinalQuantity { get; set; }
    public long CatalogPurchasePriceMinor { get; set; }
    public long OriginalUnitPriceMinor { get; set; }
    public long AppliedUnitPriceMinor { get; set; }
    public DiscountType LineDiscountType { get; set; } = DiscountType.NONE;
    public int LineDiscountBps { get; set; }
    public long LineDiscountMinor { get; set; }
    public long LineGrossMinor { get; set; }
    public long LineNetMinor { get; set; }
    public TaxAffectation TaxAffectation { get; set; } = TaxAffectation.GRAVADO;
    public bool IsIncluded { get; set; } = true;
    public string? ExclusionReason { get; set; }
    public bool IsManual { get; set; }
    public bool IsQuantityManual { get; set; }
    public bool IsEligibleForGlobalDiscount { get; set; } = true;
    public int DisplayOrder { get; set; }
}

public class QuoteDiscount : EntityBase
{
    public Guid QuoteId { get; set; }
    public string Description { get; set; } = string.Empty;
    public DiscountType DiscountType { get; set; } = DiscountType.NONE;
    public int PercentageBps { get; set; }
    public long AmountMinor { get; set; }
}

public class QuoteCondition : EntityBase
{
    public Guid QuoteId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;
    public int DisplayOrder { get; set; }
}

public class QuotePaymentSchedule : SyncEntityBase
{
    public Guid QuoteId { get; set; }
    public int InstallmentNumber { get; set; }
    public string Title { get; set; } = string.Empty;
    public int PercentageBps { get; set; }
    public long DueAmountMinor { get; set; }
    public long PaidAmountMinor { get; set; }
    public DateTime DueDateUtc { get; set; }
    public PaymentScheduleStatus Status { get; set; } = PaymentScheduleStatus.PENDIENTE;
}
