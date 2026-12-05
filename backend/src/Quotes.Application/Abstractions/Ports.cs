using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Quotes.Domain.Entities.Auth;
using Quotes.Domain.Entities.CashFlow;
using Quotes.Domain.Entities.Catalog;
using Quotes.Domain.Entities.Clients;
using Quotes.Domain.Entities.Quotes;
using Quotes.Domain.Entities.Settings;
using Quotes.Domain.Entities.Sync;
using Quotes.Domain.Entities.Templates;
using Quotes.Domain.Entities.Integrations;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Enums;

namespace Quotes.Application.Abstractions;

/// <summary>
/// Puerto de persistencia. Los filtros globales aplican CompanyId del JWT y DeletedAtUtc == null.
/// </summary>
public interface IAppDbContext
{
    DbSet<Company> Companies { get; }
    DbSet<CompanyMembership> CompanyMemberships { get; }
    DbSet<User> Users { get; }
    DbSet<RefreshToken> RefreshTokens { get; }
    DbSet<BusinessProfile> BusinessProfiles { get; }
    DbSet<IndustryProfile> IndustryProfiles { get; }
    DbSet<CompanyModule> CompanyModules { get; }
    DbSet<SystemAlert> SystemAlerts { get; }
    DbSet<CommercialCondition> CommercialConditions { get; }
    DbSet<Category> Categories { get; }
    DbSet<Product> Products { get; }
    DbSet<Client> Clients { get; }
    DbSet<DocumentSeries> DocumentSeries { get; }
    DbSet<QuoteNumberSeries> QuoteNumberSeries { get; }
    DbSet<SyncProcessedKey> SyncProcessedKeys { get; }

    DbSet<ServiceTemplate> ServiceTemplates { get; }
    DbSet<TemplateVariable> TemplateVariables { get; }
    DbSet<TemplateItem> TemplateItems { get; }
    DbSet<TemplateItemDependency> TemplateItemDependencies { get; }
    DbSet<TemplateCondition> TemplateConditions { get; }
    DbSet<Quote> Quotes { get; }
    DbSet<QuoteDimension> QuoteDimensions { get; }
    DbSet<QuoteItem> QuoteItems { get; }
    DbSet<QuoteDiscount> QuoteDiscounts { get; }
    DbSet<QuoteCondition> QuoteConditions { get; }
    DbSet<QuotePaymentSchedule> QuotePaymentSchedules { get; }

    DbSet<FinancialAccount> FinancialAccounts { get; }
    DbSet<CashCategory> CashCategories { get; }
    DbSet<CashSession> CashSessions { get; }
    DbSet<CashMovement> CashMovements { get; }
    DbSet<Receipt> Receipts { get; }
    DbSet<ReceiptItem> ReceiptItems { get; }
    DbSet<ReceiptPayment> ReceiptPayments { get; }
    DbSet<ReceiptTaxLog> ReceiptTaxLogs { get; }
    DbSet<PaymentLink> PaymentLinks { get; }
    DbSet<CompanyFiscalConfig> CompanyFiscalConfigs { get; }
    DbSet<FiscalOutboxMessage> FiscalOutboxMessages { get; }
    DbSet<SunatDailySummary> SunatDailySummaries { get; }
    DbSet<CompanyApiKey> CompanyApiKeys { get; }
    DbSet<WebhookEndpoint> WebhookEndpoints { get; }
    DbSet<WebhookDelivery> WebhookDeliveries { get; }

    DatabaseFacade Database { get; }
    Microsoft.EntityFrameworkCore.ChangeTracking.ChangeTracker ChangeTracker { get; }

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}

public interface ISqlQuoteNumberGenerator
{
    Task<string> NextQuoteNumberAsync(Guid companyId, int year, string prefix, CancellationToken cancellationToken);
}

public sealed record NextDocumentCorrelativeResult(Guid DocumentSeriesId, string SeriesCode, long Correlative, string FullNumber);

public interface ISqlSeriesGenerator
{
    Task<NextDocumentCorrelativeResult> NextCorrelativeAsync(Guid companyId, DocumentType documentType, Guid? documentSeriesId, CancellationToken cancellationToken);
}

public sealed record ElectronicBillingResult(
    bool IsSuccess,
    TaxStatus TaxStatus,
    string HashCode,
    string QrPayload,
    string? ExternalTaxId,
    string? XmlUrl,
    string? CdrUrl,
    string RequestPayloadJson,
    string ResponsePayloadJson);

public sealed record ElectronicBillingStatusResult(TaxStatus TaxStatus, string? Message);

public sealed record SunatSubmissionResult(
    bool IsSuccess,
    TaxStatus TaxStatus,
    string? ResponseCode,
    string? HumanMessage,
    string? ExternalId,
    string? CdrFileName,
    string RequestPayloadJson,
    string ResponsePayloadJson);

public interface ISunatSoapClient
{
    Task<SunatSubmissionResult> SendBillAsync(
        CompanyFiscalConfig config,
        Guid companyId,
        string fileName,
        byte[] signedXml,
        CancellationToken ct);
    Task<SunatSubmissionResult> SendSummaryAsync(
        CompanyFiscalConfig config,
        Guid companyId,
        string fileName,
        byte[] signedXml,
        CancellationToken ct);
    Task<SunatSubmissionResult> GetStatusAsync(
        CompanyFiscalConfig config,
        Guid companyId,
        string ticket,
        CancellationToken ct);
    Task<SunatSubmissionResult> TestConnectionAsync(
        CompanyFiscalConfig config,
        Guid companyId,
        CancellationToken ct);
}

public interface IElectronicBillingProvider
{
    string ProviderCode { get; }
    Task<ElectronicBillingResult> SubmitAsync(Receipt receipt, BusinessProfile issuer, CancellationToken ct);
    Task<ElectronicBillingResult> SubmitCreditNoteAsync(Receipt creditNote, Receipt referenceReceipt, BusinessProfile issuer, CancellationToken ct);
    Task<ElectronicBillingStatusResult> QueryStatusAsync(Guid receiptId, CancellationToken ct);
}

public interface ICurrentUser
{
    Guid? UserId { get; }
    Guid? CompanyId { get; }
    UserRole? Role { get; }
    bool IsAuthenticated { get; }
    bool IsSuperAdmin { get; }
    bool IsApiKeyAuth { get; }
}

public interface IDateTimeProvider
{
    DateTime UtcNow { get; }
}

public interface IPasswordHasher
{
    string Hash(string password);
    bool Verify(string password, string passwordHash);
}

public interface ISecretProtector
{
    string Protect(string purpose, string value);
    string Unprotect(string purpose, string protectedValue);
}

public sealed record AccessTokenResult(string Token, DateTime ExpiresAtUtc);

public interface ITokenService
{
    AccessTokenResult CreateAccessToken(User user, Guid companyId, UserRole role);
    string CreateRefreshToken();
    string HashToken(string rawToken);
    int RefreshTokenDays { get; }
}

/// <summary>
/// Puerto de almacenamiento privado de archivos; las implementaciones pueden usar disco local o almacenamiento de objetos.
/// </summary>
public interface IFileStorageService
{
    Task<string> SavePrivateAsync(Stream content, Guid companyId, string folder, string extension, CancellationToken cancellationToken);
    Task<Stream?> OpenPrivateReadAsync(Guid companyId, string folder, string fileName, CancellationToken cancellationToken);
}

public sealed record EmailAttachment(string FileName, string ContentType, byte[] Content);

public sealed record EmailMessage(
    string Recipient,
    string Subject,
    string Body,
    IReadOnlyList<EmailAttachment> Attachments);

public interface IEmailSender
{
    Task SendAsync(EmailMessage message, CancellationToken cancellationToken);
}
