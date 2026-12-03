using Quotes.Domain.Common;
using Quotes.Domain.Enums;

namespace Quotes.Domain.Entities.CashFlow;

public class FinancialAccount : SyncEntityBase
{
    public string Name { get; set; } = string.Empty;
    public FinancialAccountType AccountType { get; set; } = FinancialAccountType.EFECTIVO;
    public string? BankOrProviderName { get; set; }
    public string? AccountNumberOrAlias { get; set; }
    public string CurrencyIso { get; set; } = "PEN";
    public long InitialBalanceMinor { get; set; }
    public bool RequiresCashSession { get; set; } = true;
    public bool AllowOverdraft { get; set; }
    public bool IsActive { get; set; } = true;
    public int DisplayOrder { get; set; }
    public bool IsDemo { get; set; }
}

public class CashCategory : SyncEntityBase
{
    public string Name { get; set; } = string.Empty;
    public CashMovementType MovementType { get; set; } = CashMovementType.INGRESO;
    public bool IsProjectCost { get; set; }
    public bool IsSystem { get; set; }
    public bool IsActive { get; set; } = true;
}

public class CashSession : SyncEntityBase
{
    public Guid FinancialAccountId { get; set; }
    public Guid OpenedByUserId { get; set; }
    public Guid? ClosedByUserId { get; set; }
    public DateTime OpenedAtUtc { get; set; }
    public DateTime? ClosedAtUtc { get; set; }
    public long OpeningAmountMinor { get; set; }
    public long OpeningVarianceMinor { get; set; }
    public string? OpeningDenominationsJson { get; set; }
    public long ExpectedClosingAmountMinor { get; set; }
    public long? DeclaredClosingAmountMinor { get; set; }
    public long? DiscrepancyMinor { get; set; }
    public string? ClosingDenominationsJson { get; set; }
    public CashSessionStatus Status { get; set; } = CashSessionStatus.ABIERTA;
    public string? OpeningNotes { get; set; }
    public string? ClosingNotes { get; set; }
}

/// <summary>
/// Libro mayor append-only. Prohibido editar montos o eliminar fisicamente un movimiento confirmado.
/// </summary>
public class CashMovement : SyncEntityBase
{
    public Guid FinancialAccountId { get; set; }
    public Guid? CashSessionId { get; set; }
    public Guid CategoryId { get; set; }
    public CashMovementType MovementType { get; set; }
    public PaymentMethod PaymentMethod { get; set; } = PaymentMethod.EFECTIVO;
    public long AmountMinor { get; set; }
    public string CurrencyIso { get; set; } = "PEN";
    public decimal? ExchangeRate { get; set; }
    public long? AppliedQuoteAmountMinor { get; set; }
    public DateTime OccurredAtUtc { get; set; }
    public string Description { get; set; } = string.Empty;
    public string? ReferenceNumber { get; set; }
    public Guid? QuoteId { get; set; }
    public Guid? QuotePaymentScheduleId { get; set; }
    public Guid? ReceiptId { get; set; }
    public Guid? ClientId { get; set; }
    public string? SupplierName { get; set; }
    public Guid? TransferGroupId { get; set; }
    public Guid? ReversalOfMovementId { get; set; }
    public string? ReversalReason { get; set; }
    public CashMovementStatus Status { get; set; } = CashMovementStatus.CONFIRMADO;
    public string? AttachmentUrl { get; set; }
    public Guid CreatedByUserId { get; set; }
    public bool IsDemo { get; set; }
}
