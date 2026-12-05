using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Application.Features.Receipts;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Enums;
using Quotes.Domain.Services.Financial;
using Quotes.Domain.Services.Validation;

namespace Quotes.Application.Features.Payments;

/// <summary>Una línea fiscal incluida en la solicitud de creación del link de cobro.</summary>
public sealed record PaymentLinkItemRequest(
    string Description,
    string UnitCode,
    decimal Quantity,
    decimal UnitPrice,
    string TaxAffectation);

/// <summary>Datos necesarios para crear un link de cobro asociado a un cliente y una cuenta.</summary>
public sealed record CreatePaymentLinkRequest(
    Guid ClientId,
    Guid FinancialAccountId,
    string DocumentType,
    string? Series,
    string? CurrencyIso,
    string Provider,
    string? CheckoutUrl,
    DateTimeOffset ExpiresAtUtc,
    IReadOnlyList<PaymentLinkItemRequest> Items);

/// <summary>Datos de seguimiento de un link de cobro de la empresa autenticada.</summary>
public sealed record PaymentLinkResponse(
    Guid Id,
    string Code,
    string ClientName,
    string DocumentType,
    long AmountMinor,
    string CurrencyIso,
    string Provider,
    string Status,
    DateTimeOffset ExpiresAtUtc,
    Guid? EmittedReceiptId,
    string PublicPath,
    DateTimeOffset CreatedAtUtc);

/// <summary>Información pública mínima para que el cliente complete o consulte un cobro.</summary>
public sealed record PublicPaymentLinkResponse(
    string CompanyName,
    string DocumentType,
    long AmountMinor,
    string CurrencyIso,
    string Provider,
    string Status,
    DateTimeOffset ExpiresAtUtc,
    string? CheckoutUrl,
    string? AccountName,
    string? AccountProvider,
    string? AccountAlias);

/// <summary>Solicitud autenticada para confirmar manualmente un pago por Yape o Plin.</summary>
public sealed record ConfirmManualPaymentRequest(string ExternalPaymentId);

/// <summary>Evento recibido en un webhook firmado de una pasarela de pago.</summary>
public sealed record PaymentWebhookRequest(
    string Code,
    string ExternalPaymentId,
    long AmountMinor,
    string CurrencyIso);

/// <summary>Resultado interno del registro idempotente de un pago y su comprobante.</summary>
public sealed record PaymentApplicationResult(
    Guid PaymentLinkId,
    Guid CompanyId,
    Guid ReceiptId,
    string? ReceiptNumber,
    string? DeliveryChannel,
    bool WasAlreadyPaid);

/// <summary>Resultado de la confirmación, incluyendo el enlace de entrega generado para el cliente.</summary>
public sealed record PaymentConfirmationResponse(
    Guid PaymentLinkId,
    string Status,
    Guid ReceiptId,
    string? ReceiptNumber,
    string? ShareUrl,
    string? WhatsAppUrl);

/// <summary>Operaciones multiempresa para crear, consultar y confirmar links de cobro.</summary>
public interface IPaymentLinksService
{
    Task<PaymentLinkResponse> CreateAsync(CreatePaymentLinkRequest request, CancellationToken ct);
    Task<PagedResult<PaymentLinkResponse>> ListAsync(int page, int pageSize, CancellationToken ct);
    Task<PublicPaymentLinkResponse> GetPublicAsync(string code, CancellationToken ct);
    Task<PaymentApplicationResult> ConfirmManualAsync(Guid id, string externalPaymentId, CancellationToken ct);
    Task<PaymentApplicationResult> ProcessWebhookAsync(
        string provider,
        PaymentWebhookRequest request,
        CancellationToken ct);
}

public sealed class PaymentLinksService : IPaymentLinksService
{
    private const string DraftPurpose = "payment-link-draft";
    private const int MaximumItems = 100;
    private static readonly string[] GatewayProviders = ["CULQI", "IZIPAY", "NIUBIZ"];

    private readonly IAppDbContext _db;
    private readonly ICurrentUser _currentUser;
    private readonly IDateTimeProvider _clock;
    private readonly ISecretProtector _secretProtector;
    private readonly ReceiptsService _receipts;

    public PaymentLinksService(
        IAppDbContext db,
        ICurrentUser currentUser,
        IDateTimeProvider clock,
        ISecretProtector secretProtector,
        ReceiptsService receipts)
    {
        _db = db;
        _currentUser = currentUser;
        _clock = clock;
        _secretProtector = secretProtector;
        _receipts = receipts;
    }

    public async Task<PaymentLinkResponse> CreateAsync(CreatePaymentLinkRequest request, CancellationToken ct)
    {
        var companyId = _currentUser.CompanyId
                        ?? throw AppException.Unauthorized("TENANT_REQUIRED", "No se pudo identificar la empresa.");
        var userId = _currentUser.UserId
                     ?? throw AppException.Unauthorized("USER_REQUIRED", "No se pudo identificar al usuario.");
        var provider = NormalizeProvider(request.Provider);
        var documentType = ParseEnum<DocumentType>(request.DocumentType, "INVALID_DOCUMENT_TYPE");
        if (documentType is not (DocumentType.BOLETA or DocumentType.FACTURA))
        {
            throw AppException.BadRequest("INVALID_DOCUMENT_TYPE", "El link de cobro admite boletas o facturas.");
        }

        if (request.Items is null || request.Items.Count is < 1 or > MaximumItems)
        {
            throw AppException.BadRequest("PAYMENT_LINK_ITEMS_INVALID", $"El link debe incluir entre 1 y {MaximumItems} líneas.");
        }

        var expiresAtUtc = request.ExpiresAtUtc.UtcDateTime;
        if (expiresAtUtc <= _clock.UtcNow)
        {
            throw AppException.BadRequest("PAYMENT_LINK_EXPIRY_INVALID", "La fecha de expiración debe ser futura.");
        }

        var profile = await _db.BusinessProfiles.AsNoTracking().FirstOrDefaultAsync(ct)
                      ?? throw AppException.BadRequest("BUSINESS_PROFILE_REQUIRED", "Configura el perfil de negocio antes de crear links de cobro.");
        var client = await _db.Clients.AsNoTracking().FirstOrDefaultAsync(item => item.Id == request.ClientId, ct)
                     ?? throw AppException.NotFound("No se encontró el cliente del link de cobro.");
        if (documentType == DocumentType.FACTURA && client.DocumentType != ClientDocumentType.RUC)
        {
            throw AppException.BadRequest("INVOICE_REQUIRES_RUC", "Para emitir una factura, el cliente debe tener RUC.");
        }

        if (string.IsNullOrWhiteSpace(client.Email) && string.IsNullOrWhiteSpace(client.Phone))
        {
            throw AppException.BadRequest(
                "PAYMENT_LINK_CONTACT_REQUIRED",
                "El cliente debe tener un correo o teléfono para recibir el comprobante.");
        }

        var currencyIso = string.IsNullOrWhiteSpace(request.CurrencyIso)
            ? profile.CurrencyIso
            : request.CurrencyIso.Trim().ToUpperInvariant();
        if (!CurrencyCatalog.IsSupported(currencyIso))
        {
            throw AppException.BadRequest("CURRENCY_UNSUPPORTED", "La moneda indicada no está soportada.");
        }

        var account = await _db.FinancialAccounts.AsNoTracking()
                          .FirstOrDefaultAsync(
                              item => item.Id == request.FinancialAccountId && item.IsActive,
                              ct)
                      ?? throw AppException.NotFound("No se encontró la cuenta financiera activa.");
        if (account.CurrencyIso != currencyIso)
        {
            throw AppException.BadRequest(
                "PAYMENT_CURRENCY_MISMATCH",
                $"La cuenta '{account.Name}' opera en {account.CurrencyIso}, no en {currencyIso}.");
        }

        var checkoutUrl = ValidateCheckoutUrl(provider, request.CheckoutUrl);
        var documentSeriesId = await ResolveSeriesIdAsync(companyId, documentType, request.Series, ct);
        var itemInputs = request.Items.Select(item => CreateReceiptItemInput(item, currencyIso)).ToArray();
        var amountMinor = CalculateTotal(itemInputs, currencyIso, profile.TaxMode, profile.TaxRateBps);
        if (amountMinor <= 0)
        {
            throw AppException.BadRequest("INVALID_RECEIPT_TOTAL", "El total del link de cobro debe ser mayor a cero.");
        }

        var draft = new PaymentLinkDraft(
            documentSeriesId,
            documentType,
            currencyIso,
            itemInputs,
            account.Id,
            ResolvePaymentMethod(provider),
            checkoutUrl,
            account.Name,
            account.BankOrProviderName,
            account.AccountNumberOrAlias);
        var link = new PaymentLink
        {
            Id = EntityBase.NewId(),
            CompanyId = companyId,
            Code = Convert.ToHexString(RandomNumberGenerator.GetBytes(8)),
            ClientId = client.Id,
            CreatedByUserId = userId,
            DocumentType = documentType,
            DraftPayloadJson = _secretProtector.Protect(
                DraftPurpose,
                JsonSerializer.Serialize(draft, JsonDefaults.Options)),
            AmountMinor = amountMinor,
            CurrencyIso = currencyIso,
            Provider = provider,
            Status = PaymentLinkStatus.PENDIENTE,
            ExpiresAtUtc = expiresAtUtc
        };
        _db.PaymentLinks.Add(link);
        await _db.SaveChangesAsync(ct);

        return ToResponse(link, client.Name, link.Status);
    }

    public async Task<PagedResult<PaymentLinkResponse>> ListAsync(int page, int pageSize, CancellationToken ct)
    {
        page = Math.Max(page, 1);
        pageSize = Math.Clamp(pageSize, 1, 100);
        var query =
            from link in _db.PaymentLinks.AsNoTracking()
            join client in _db.Clients.AsNoTracking() on link.ClientId equals client.Id
            select new { Link = link, ClientName = client.Name };

        var total = await query.CountAsync(ct);
        var rows = await query
            .OrderByDescending(item => item.Link.CreatedAtUtc)
            .ThenBy(item => item.Link.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(ct);
        var now = _clock.UtcNow;
        return new PagedResult<PaymentLinkResponse>(
            rows.Select(item => ToResponse(
                    item.Link,
                    item.ClientName,
                    item.Link.Status == PaymentLinkStatus.PENDIENTE && item.Link.ExpiresAtUtc <= now
                        ? PaymentLinkStatus.EXPIRADO
                        : item.Link.Status))
                .ToList(),
            page,
            pageSize,
            total);
    }

    public async Task<PublicPaymentLinkResponse> GetPublicAsync(string code, CancellationToken ct)
    {
        var normalizedCode = NormalizeCode(code);
        var link = await _db.PaymentLinks.IgnoreQueryFilters()
                        .FirstOrDefaultAsync(
                            item => item.Code == normalizedCode && item.DeletedAtUtc == null,
                            ct)
                    ?? throw AppException.NotFound("El link de cobro no existe.");
        var company = await _db.Companies.AsNoTracking()
                          .FirstOrDefaultAsync(item => item.Id == link.CompanyId && item.IsActive, ct)
                      ?? throw AppException.NotFound("El link de cobro no está disponible.");
        var profile = await _db.BusinessProfiles.IgnoreQueryFilters().AsNoTracking()
            .FirstOrDefaultAsync(item => item.CompanyId == link.CompanyId && item.DeletedAtUtc == null, ct);

        var status = link.Status;
        PaymentLinkDraft? draft = null;
        if (status == PaymentLinkStatus.PENDIENTE && link.ExpiresAtUtc <= _clock.UtcNow)
        {
            link.Status = PaymentLinkStatus.EXPIRADO;
            link.DraftPayloadJson = string.Empty;
            await _db.SaveChangesAsync(ct);
            status = PaymentLinkStatus.EXPIRADO;
        }
        else if (status == PaymentLinkStatus.PENDIENTE)
        {
            draft = DeserializeDraft(link.DraftPayloadJson);
        }

        return new PublicPaymentLinkResponse(
            profile?.TradeName ?? profile?.LegalName ?? company.Name,
            link.DocumentType.ToString(),
            link.AmountMinor,
            link.CurrencyIso,
            link.Provider,
            status.ToString(),
            new DateTimeOffset(link.ExpiresAtUtc, TimeSpan.Zero),
            draft?.CheckoutUrl,
            draft?.AccountName,
            draft?.AccountProvider,
            link.Provider == "MANUAL_YAPE" ? draft?.AccountAlias : null);
    }

    public async Task<PaymentApplicationResult> ConfirmManualAsync(
        Guid id,
        string externalPaymentId,
        CancellationToken ct)
    {
        var companyId = _currentUser.CompanyId
                        ?? throw AppException.Unauthorized("TENANT_REQUIRED", "No se pudo identificar la empresa.");
        var userId = _currentUser.UserId
                     ?? throw AppException.Unauthorized("USER_REQUIRED", "No se pudo identificar al usuario.");
        var link = await _db.PaymentLinks.FirstOrDefaultAsync(item => item.Id == id && item.CompanyId == companyId, ct)
                   ?? throw AppException.NotFound("No se encontró el link de cobro.");
        if (link.Provider != "MANUAL_YAPE")
        {
            throw AppException.BadRequest("MANUAL_CONFIRMATION_NOT_SUPPORTED", "Solo los links MANUAL_YAPE se confirman desde el panel.");
        }

        var normalizedExternalId = NormalizeExternalPaymentId(externalPaymentId);
        return await ApplyPaymentAsync(
            link,
            normalizedExternalId,
            link.AmountMinor,
            link.CurrencyIso,
            userId,
            ct);
    }

    public async Task<PaymentApplicationResult> ProcessWebhookAsync(
        string provider,
        PaymentWebhookRequest request,
        CancellationToken ct)
    {
        var normalizedProvider = NormalizeProvider(provider);
        if (normalizedProvider == "MANUAL_YAPE")
        {
            throw AppException.BadRequest("PAYMENT_WEBHOOK_PROVIDER_UNSUPPORTED", "MANUAL_YAPE requiere confirmación autenticada desde el panel.");
        }

        var code = NormalizeCode(request.Code);
        var externalPaymentId = NormalizeExternalPaymentId(request.ExternalPaymentId);
        if (request.AmountMinor <= 0)
        {
            throw AppException.BadRequest("PAYMENT_AMOUNT_INVALID", "El importe confirmado debe ser mayor a cero.");
        }

        if (string.IsNullOrWhiteSpace(request.CurrencyIso))
        {
            throw AppException.BadRequest("CURRENCY_UNSUPPORTED", "La moneda confirmada no está soportada.");
        }

        var currencyIso = request.CurrencyIso.Trim().ToUpperInvariant();
        if (!CurrencyCatalog.IsSupported(currencyIso))
        {
            throw AppException.BadRequest("CURRENCY_UNSUPPORTED", "La moneda confirmada no está soportada.");
        }

        var link = await _db.PaymentLinks.IgnoreQueryFilters()
                        .FirstOrDefaultAsync(
                            item => item.Code == code &&
                                    item.Provider == normalizedProvider &&
                                    item.DeletedAtUtc == null,
                            ct)
                    ?? throw AppException.NotFound("El link de cobro no existe para esta pasarela.");
        var company = await _db.Companies.AsNoTracking()
                          .FirstOrDefaultAsync(item => item.Id == link.CompanyId && item.IsActive, ct)
                      ?? throw AppException.NotFound("La empresa del link no está disponible.");
        if (company.Status == CompanyStatus.SUSPENDIDA)
        {
            throw AppException.Conflict("COMPANY_SUSPENDED", "La empresa no puede recibir pagos mientras esté suspendida.");
        }

        return await ApplyPaymentAsync(
            link,
            externalPaymentId,
            request.AmountMinor,
            currencyIso,
            link.CreatedByUserId,
            ct);
    }

    private async Task<PaymentApplicationResult> ApplyPaymentAsync(
        PaymentLink link,
        string externalPaymentId,
        long amountMinor,
        string currencyIso,
        Guid userId,
        CancellationToken ct)
    {
        if (amountMinor != link.AmountMinor || !string.Equals(currencyIso, link.CurrencyIso, StringComparison.Ordinal))
        {
            throw AppException.BadRequest("PAYMENT_LINK_AMOUNT_MISMATCH", "El importe o moneda del pago no coincide con el link.");
        }

        await using var transaction = await _db.Database.BeginTransactionAsync(ct);
        if (link.Status == PaymentLinkStatus.PAGADO)
        {
            if (!string.Equals(link.ExternalPaymentId, externalPaymentId, StringComparison.Ordinal))
            {
                throw AppException.Conflict("PAYMENT_LINK_ALREADY_PAID", "El link ya fue pagado con otra transacción.");
            }

            var existingReceipt = link.EmittedReceiptId.HasValue
                ? await _db.Receipts.IgnoreQueryFilters().AsNoTracking()
                    .FirstOrDefaultAsync(
                        item => item.CompanyId == link.CompanyId && item.Id == link.EmittedReceiptId.Value,
                        ct)
                : null;
            if (existingReceipt is null)
            {
                throw AppException.Conflict("PAYMENT_RECEIPT_MISSING", "El link figura pagado, pero no se encontró el comprobante emitido.");
            }

            await transaction.CommitAsync(ct);
            return new PaymentApplicationResult(
                link.Id,
                link.CompanyId,
                existingReceipt.Id,
                existingReceipt.FullNumber ?? existingReceipt.LocalReceiptCode,
                null,
                true);
        }

        if (link.Status != PaymentLinkStatus.PENDIENTE)
        {
            throw AppException.Conflict("PAYMENT_LINK_NOT_PAYABLE", "El link ya no admite pagos.");
        }

        if (link.ExpiresAtUtc <= _clock.UtcNow)
        {
            link.Status = PaymentLinkStatus.EXPIRADO;
            link.DraftPayloadJson = string.Empty;
            await _db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            throw AppException.Conflict("PAYMENT_LINK_EXPIRED", "El link de cobro ha expirado.");
        }

        var externalPaymentExists = await _db.PaymentLinks.IgnoreQueryFilters().AnyAsync(
            item => item.Provider == link.Provider &&
                    item.ExternalPaymentId == externalPaymentId &&
                    item.Id != link.Id,
            ct);
        if (externalPaymentExists)
        {
            throw AppException.Conflict("PAYMENT_EVENT_ALREADY_PROCESSED", "La transacción de pago ya fue procesada.");
        }

        var draft = DeserializeDraft(link.DraftPayloadJson);
        var client = await _db.Clients.IgnoreQueryFilters().AsNoTracking()
                         .FirstOrDefaultAsync(
                             item => item.Id == link.ClientId &&
                                     item.CompanyId == link.CompanyId &&
                                     item.DeletedAtUtc == null,
                             ct)
                     ?? throw AppException.NotFound("El cliente del link ya no está disponible.");
        var account = await _db.FinancialAccounts.IgnoreQueryFilters().AsNoTracking()
                          .FirstOrDefaultAsync(
                              item => item.Id == draft.FinancialAccountId &&
                                      item.CompanyId == link.CompanyId &&
                                      item.IsActive &&
                                      item.CurrencyIso == link.CurrencyIso,
                              ct)
                      ?? throw AppException.Conflict("PAYMENT_ACCOUNT_UNAVAILABLE", "La cuenta de cobro ya no está disponible.");

        Guid? cashSessionId = null;
        if (account.RequiresCashSession)
        {
            cashSessionId = await _db.CashSessions.IgnoreQueryFilters().AsNoTracking()
                .Where(session => session.CompanyId == link.CompanyId &&
                                  session.FinancialAccountId == account.Id &&
                                  (session.Status == CashSessionStatus.ABIERTA ||
                                   session.Status == CashSessionStatus.EN_ARQUEO))
                .OrderByDescending(session => session.OpenedAtUtc)
                .Select(session => (Guid?)session.Id)
                .FirstOrDefaultAsync(ct)
                ?? throw AppException.Conflict("CASH_SESSION_REQUIRED", "Abre una sesión de caja antes de recibir pagos para esta empresa.");
        }

        var receiptRequest = new EmitReceiptRequest(
            draft.DocumentSeriesId,
            draft.DocumentType,
            null,
            null,
            link.ClientId,
            client.DocumentType,
            client.DocumentNumber,
            client.Name,
            client.Address,
            _clock.UtcNow,
            null,
            link.CurrencyIso,
            null,
            null,
            PaymentCondition.CONTADO,
            false,
            null,
            false,
            draft.Items,
            [new ReceiptPaymentInput(
                account.Id,
                cashSessionId,
                draft.PaymentMethod,
                link.AmountMinor,
                link.AmountMinor,
                externalPaymentId)]);
        var receipt = await _receipts.EmitAsync(
            null,
            receiptRequest,
            ct,
            $"payment-link-{link.Id:N}",
            link.CompanyId,
            userId);

        link.Status = PaymentLinkStatus.PAGADO;
        link.ExternalPaymentId = externalPaymentId;
        link.EmittedReceiptId = receipt.Id;
        link.DraftPayloadJson = string.Empty;
        await _db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);

        return new PaymentApplicationResult(
            link.Id,
            link.CompanyId,
            receipt.Id,
            receipt.FullNumber ?? receipt.LocalReceiptCode,
            string.IsNullOrWhiteSpace(client.Email) ? "WHATSAPP" : "EMAIL",
            false);
    }

    private async Task<Guid> ResolveSeriesIdAsync(
        Guid companyId,
        DocumentType documentType,
        string? seriesCode,
        CancellationToken ct)
    {
        var normalizedSeriesCode = string.IsNullOrWhiteSpace(seriesCode)
            ? null
            : seriesCode.Trim().ToUpperInvariant();
        return await _db.DocumentSeries.AsNoTracking()
                   .Where(series => series.CompanyId == companyId &&
                                    series.DocumentType == documentType &&
                                    series.IsActive &&
                                    (normalizedSeriesCode == null
                                        ? series.IsDefault
                                        : series.SeriesCode == normalizedSeriesCode))
                   .Select(series => (Guid?)series.Id)
                   .FirstOrDefaultAsync(ct)
               ?? throw AppException.BadRequest(
                   "DOCUMENT_SERIES_NOT_FOUND",
                   "No hay una serie activa para el tipo de comprobante seleccionado.");
    }

    private static ReceiptItemInput CreateReceiptItemInput(PaymentLinkItemRequest? item, string currencyIso)
    {
        if (item is null ||
            string.IsNullOrWhiteSpace(item.Description) ||
            item.Description.Length > 500 ||
            string.IsNullOrWhiteSpace(item.UnitCode) ||
            item.UnitCode.Length > 8 ||
            item.Quantity <= 0 ||
            item.UnitPrice <= 0)
        {
            throw AppException.BadRequest(
                "INVALID_RECEIPT_ITEM",
                "Cada detalle requiere descripción, unidad, cantidad y precio válidos.");
        }

        return new ReceiptItemInput(
            null,
            null,
            item.Description.Trim(),
            item.UnitCode.Trim(),
            item.Quantity,
            ToMinor(item.UnitPrice, currencyIso),
            DiscountType.NONE,
            0,
            0,
            ParseEnum<TaxAffectation>(item.TaxAffectation, "INVALID_TAX_AFFECTATION"));
    }

    private static long CalculateTotal(
        IReadOnlyList<ReceiptItemInput> items,
        string currencyIso,
        TaxMode taxMode,
        int taxRateBps)
    {
        var lines = items.Select(item => new LineCalculationInput(
            EntityBase.NewId(),
            item.Quantity,
            false,
            0,
            RoundingMode.NONE,
            null,
            null,
            item.UnitPriceMinor,
            item.DiscountType,
            item.DiscountBps,
            item.DiscountFixedMinor,
            item.TaxAffectation,
            true,
            true)).ToArray();
        _ = CurrencyCatalog.GetDecimals(currencyIso);
        return FinancialCalculator.Calculate(
            new QuoteCalculationInput(lines, DiscountType.NONE, 0, 0, taxMode, taxRateBps)).TotalFinalMinor;
    }

    private static long ToMinor(decimal amount, string currencyIso)
    {
        var factor = (decimal)Math.Pow(10, CurrencyCatalog.GetDecimals(currencyIso));
        try
        {
            return checked((long)Math.Round(amount * factor, 0, MidpointRounding.AwayFromZero));
        }
        catch (OverflowException)
        {
            throw AppException.BadRequest("AMOUNT_OUT_OF_RANGE", "El importe supera el límite permitido.");
        }
    }

    private static string ValidateCheckoutUrl(string provider, string? checkoutUrl)
    {
        if (provider == "MANUAL_YAPE")
        {
            if (!string.IsNullOrWhiteSpace(checkoutUrl))
            {
                throw AppException.BadRequest("CHECKOUT_URL_NOT_ALLOWED", "MANUAL_YAPE usa los datos de la cuenta y no admite URL de pasarela.");
            }

            return string.Empty;
        }

        if (!Uri.TryCreate(checkoutUrl, UriKind.Absolute, out var uri) ||
            uri.Scheme != Uri.UriSchemeHttps ||
            !string.IsNullOrEmpty(uri.UserInfo) ||
            uri.IsLoopback ||
            uri.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase) ||
            uri.Host.EndsWith(".localhost", StringComparison.OrdinalIgnoreCase) ||
            uri.Host.EndsWith(".local", StringComparison.OrdinalIgnoreCase))
        {
            throw AppException.BadRequest(
                "PAYMENT_CHECKOUT_URL_INVALID",
                "La pasarela requiere una URL de checkout externa con HTTPS y sin credenciales embebidas.");
        }

        return uri.AbsoluteUri;
    }

    private static string NormalizeProvider(string? provider)
    {
        if (string.IsNullOrWhiteSpace(provider))
        {
            throw AppException.BadRequest("PAYMENT_PROVIDER_UNSUPPORTED", "El proveedor de pago no está soportado.");
        }

        var normalized = provider.Trim().ToUpperInvariant();
        return normalized == "MANUAL_YAPE" || GatewayProviders.Contains(normalized, StringComparer.Ordinal)
            ? normalized
            : throw AppException.BadRequest("PAYMENT_PROVIDER_UNSUPPORTED", "El proveedor de pago no está soportado.");
    }

    private static PaymentMethod ResolvePaymentMethod(string provider) =>
        provider == "MANUAL_YAPE" ? PaymentMethod.YAPE_PLIN : PaymentMethod.TARJETA;

    private static string NormalizeExternalPaymentId(string? externalPaymentId)
    {
        var normalized = externalPaymentId?.Trim();
        if (string.IsNullOrWhiteSpace(normalized) || normalized.Length > 120)
        {
            throw AppException.BadRequest("PAYMENT_REFERENCE_INVALID", "La referencia de pago es obligatoria y no debe exceder 120 caracteres.");
        }

        return normalized;
    }

    private static string NormalizeCode(string? code)
    {
        var normalized = code?.Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(normalized) || normalized.Length != 16 || normalized.Any(character => !Uri.IsHexDigit(character)))
        {
            throw AppException.BadRequest("PAYMENT_LINK_CODE_INVALID", "El código del link de cobro no es válido.");
        }

        return normalized;
    }

    private PaymentLinkDraft DeserializeDraft(string encryptedDraft)
    {
        try
        {
            var json = _secretProtector.Unprotect(DraftPurpose, encryptedDraft);
            return JsonSerializer.Deserialize<PaymentLinkDraft>(json, JsonDefaults.Options)
                   ?? throw AppException.Conflict("PAYMENT_LINK_DRAFT_INVALID", "El contenido del link de cobro no está disponible.");
        }
        catch (System.Security.Cryptography.CryptographicException)
        {
            throw AppException.Conflict("PAYMENT_LINK_DRAFT_INVALID", "El contenido del link de cobro no está disponible.");
        }
        catch (JsonException)
        {
            throw AppException.Conflict("PAYMENT_LINK_DRAFT_INVALID", "El contenido del link de cobro no está disponible.");
        }
    }

    private static PaymentLinkResponse ToResponse(PaymentLink link, string clientName, PaymentLinkStatus status) =>
        new(
            link.Id,
            link.Code,
            clientName,
            link.DocumentType.ToString(),
            link.AmountMinor,
            link.CurrencyIso,
            link.Provider,
            status.ToString(),
            new DateTimeOffset(link.ExpiresAtUtc, TimeSpan.Zero),
            link.EmittedReceiptId,
            $"/pago/{link.Code}",
            new DateTimeOffset(link.CreatedAtUtc, TimeSpan.Zero));

    private static TEnum ParseEnum<TEnum>(string? value, string errorCode)
        where TEnum : struct, Enum =>
        Enum.TryParse<TEnum>(value, true, out var parsed) && Enum.IsDefined(parsed)
            ? parsed
            : throw AppException.BadRequest(errorCode, $"El valor '{value}' no es válido.");

    private sealed record PaymentLinkDraft(
        Guid DocumentSeriesId,
        DocumentType DocumentType,
        string CurrencyIso,
        IReadOnlyList<ReceiptItemInput> Items,
        Guid FinancialAccountId,
        PaymentMethod PaymentMethod,
        string? CheckoutUrl,
        string AccountName,
        string? AccountProvider,
        string? AccountAlias);
}
