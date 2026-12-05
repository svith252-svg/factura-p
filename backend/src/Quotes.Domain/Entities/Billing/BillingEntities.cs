using Quotes.Domain.Common;
using Quotes.Domain.Enums;

namespace Quotes.Domain.Entities.Billing;

public class Receipt : SyncEntityBase
{
    public Guid DocumentSeriesId { get; set; }
    public DocumentType DocumentType { get; set; }
    public string SeriesCode { get; set; } = string.Empty;
    public long? Correlative { get; set; }
    public string? FullNumber { get; set; }
    public string LocalReceiptCode { get; set; } = string.Empty;
    public Guid? QuoteId { get; set; }
    public Guid? ClientId { get; set; }
    public ClientDocumentType ClientDocumentType { get; set; } = ClientDocumentType.SIN_DOCUMENTO;
    public string? ClientDocumentNumber { get; set; }
    public string ClientName { get; set; } = string.Empty;
    public string? ClientAddress { get; set; }
    public DateTime IssuedAtUtc { get; set; }
    public DateTime? DueDateUtc { get; set; }
    public string CurrencyIso { get; set; } = "PEN";
    public int CurrencyDecimals { get; set; } = 2;
    public TaxMode TaxMode { get; set; } = TaxMode.IMPUESTO_ANADIDO;
    public int TaxRateBps { get; set; } = 1800;
    public long TaxableAmountMinor { get; set; }
    public long ExemptAmountMinor { get; set; }
    public long UnaffectedAmountMinor { get; set; }
    public long DiscountTotalMinor { get; set; }
    public long TaxAmountMinor { get; set; }
    public long TotalAmountMinor { get; set; }
    public string AmountInWords { get; set; } = string.Empty;
    public PaymentCondition PaymentCondition { get; set; } = PaymentCondition.CONTADO;
    public ReceiptStatus Status { get; set; } = ReceiptStatus.EMITIDO;
    public Guid? ReferenceReceiptId { get; set; }
    public string? CreditNoteReasonCode { get; set; }
    public string? CreditNoteReasonDescription { get; set; }
    public string? VoidReason { get; set; }
    public DateTime? VoidedAtUtc { get; set; }
    public Guid? VoidedByUserId { get; set; }
    public TaxStatus TaxStatus { get; set; } = TaxStatus.EMITIDO_INTERNO;
    public string? IdempotencyKey { get; set; }
    public SunatEnvironment SunatEnvironment { get; set; } = SunatEnvironment.BETA;
    public string? SunatResponseCode { get; set; }
    public string? SunatHumanMessage { get; set; }
    public DateTime? NextRetryAtUtc { get; set; }
    public int RetryCount { get; set; }
    public string? CreditInstallmentsJson { get; set; }
    public string? DetractionCode { get; set; }
    public int? DetractionRateBps { get; set; }
    public long? DetractionAmountMinor { get; set; }
    public string? CustomFieldsJson { get; set; }
    public string? ExternalTaxId { get; set; }
    public string? HashCode { get; set; }
    public string? QrPayload { get; set; }
    public string? XmlUrl { get; set; }
    public string? CdrUrl { get; set; }
    public string? SnapshotJson { get; set; }
    public Guid IssuedByUserId { get; set; }
    public bool IsDemo { get; set; }

    public ICollection<ReceiptItem> Items { get; set; } = new List<ReceiptItem>();
    public ICollection<ReceiptPayment> Payments { get; set; } = new List<ReceiptPayment>();
    public ICollection<ReceiptTaxLog> TaxLogs { get; set; } = new List<ReceiptTaxLog>();
}

public class ReceiptItem : EntityBase
{
    public Guid ReceiptId { get; set; }
    public Guid? ProductId { get; set; }
    public Guid? QuoteItemId { get; set; }
    public int LineOrder { get; set; }
    public string Description { get; set; } = string.Empty;
    public string Unit { get; set; } = "und";
    public decimal Quantity { get; set; }
    public long UnitPriceMinor { get; set; }
    public long DiscountMinor { get; set; }
    public TaxAffectation TaxAffectation { get; set; } = TaxAffectation.GRAVADO;
    public string UnitSunatCode { get; set; } = "NIU";
    public string TaxAffectationSunatCode { get; set; } = "10";
    public long TaxAmountMinor { get; set; }
    public long LineTotalMinor { get; set; }
}

public class ReceiptPayment : EntityBase
{
    public Guid ReceiptId { get; set; }
    public Guid FinancialAccountId { get; set; }
    public Guid? CashMovementId { get; set; }
    public PaymentMethod PaymentMethod { get; set; } = PaymentMethod.EFECTIVO;
    public long AmountMinor { get; set; }
    public long TenderedAmountMinor { get; set; }
    public long ChangeAmountMinor { get; set; }
    public string? ReferenceNumber { get; set; }
    public DateTime PaidAtUtc { get; set; }
}

public class ReceiptTaxLog : EntityBase
{
    public Guid ReceiptId { get; set; }
    public string ProviderCode { get; set; } = "INTERNAL";
    public string Action { get; set; } = string.Empty;
    public string RequestPayloadJson { get; set; } = "{}";
    public string ResponsePayloadJson { get; set; } = "{}";
    public bool IsSuccess { get; set; }
}
