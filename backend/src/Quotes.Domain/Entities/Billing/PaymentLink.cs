using Quotes.Domain.Common;
using Quotes.Domain.Enums;

namespace Quotes.Domain.Entities.Billing;

public sealed class PaymentLink : SyncEntityBase
{
    public string Code { get; set; } = string.Empty;
    public Guid ClientId { get; set; }
    public Guid CreatedByUserId { get; set; }
    public DocumentType DocumentType { get; set; }
    public string DraftPayloadJson { get; set; } = string.Empty;
    public long AmountMinor { get; set; }
    public string CurrencyIso { get; set; } = "PEN";
    public string Provider { get; set; } = string.Empty;
    public string? ExternalPaymentId { get; set; }
    public PaymentLinkStatus Status { get; set; } = PaymentLinkStatus.PENDIENTE;
    public DateTime ExpiresAtUtc { get; set; }
    public Guid? EmittedReceiptId { get; set; }
}
