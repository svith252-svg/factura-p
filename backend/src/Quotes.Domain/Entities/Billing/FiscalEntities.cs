using Quotes.Domain.Common;
using Quotes.Domain.Enums;

namespace Quotes.Domain.Entities.Billing;

public class CompanyFiscalConfig : EntityBase
{
    public Guid CompanyId { get; set; }
    public string Ruc { get; set; } = string.Empty;
    public string? SolUserEncrypted { get; set; }
    public string? SolPasswordEncrypted { get; set; }
    public string? PfxBlobEncrypted { get; set; }
    public string? PfxPasswordEncrypted { get; set; }
    public string? CertificateSubject { get; set; }
    public DateTime? CertificateExpiresAtUtc { get; set; }
    public SunatEnvironment Environment { get; set; } = SunatEnvironment.BETA;
    public string ProviderType { get; set; } = "SUNAT_DIRECT";
    public DateTime? LastConnectionTestAtUtc { get; set; }
    public bool? LastConnectionOk { get; set; }
}

public class FiscalOutboxMessage : EntityBase
{
    public Guid CompanyId { get; set; }
    public string AggregateType { get; set; } = string.Empty;
    public Guid AggregateId { get; set; }
    public string Action { get; set; } = string.Empty;
    public OutboxStatus Status { get; set; } = OutboxStatus.PENDIENTE;
    public int Attempts { get; set; }
    public int MaxAttempts { get; set; }
    public DateTime? NextAttemptAtUtc { get; set; }
    public string? LastErrorCode { get; set; }
    public string? LastErrorMessage { get; set; }
    public DateTime? ProcessedAtUtc { get; set; }
}

public class SunatDailySummary : SyncEntityBase
{
    public string SummaryType { get; set; } = string.Empty;
    public DateTime ReferenceDate { get; set; }
    public int Correlative { get; set; }
    public string Identifier { get; set; } = string.Empty;
    public string? TicketNumber { get; set; }
    public TaxStatus TaxStatus { get; set; } = TaxStatus.PENDIENTE_ENVIO;
    public string? XmlUrl { get; set; }
    public string? CdrUrl { get; set; }
    public string IncludedReceiptIdsJson { get; set; } = "[]";
}
