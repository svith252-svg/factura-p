using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Enums;

namespace Quotes.Api.Services;

/// <summary>Coordina la entrega de comprobantes y el acceso temporal a sus archivos.</summary>
public interface IReceiptDeliveryService
{
    Task<ReceiptDeliveryResponse> DeliverAsync(Guid receiptId, string channel, CancellationToken cancellationToken);
    Task<ReceiptDeliveryResponse> DeliverForCompanyAsync(
        Guid companyId,
        Guid receiptId,
        string channel,
        CancellationToken cancellationToken);
    Task<ReceiptShareDocument> GetSharedReceiptAsync(string token, CancellationToken cancellationToken);
    Task<(Stream Content, string FileName)> OpenSharedXmlAsync(string token, CancellationToken cancellationToken);
}

/// <summary>Resultado de solicitar la entrega de un comprobante.</summary>
public sealed record ReceiptDeliveryResponse(
    string Channel,
    string ShareUrl,
    string? WhatsAppUrl,
    DateTimeOffset ExpiresAtUtc);

/// <summary>Datos limitados del comprobante que se presentan en la vista pública temporal.</summary>
public sealed record ReceiptShareDocument(
    string IssuerName,
    string IssuerTaxId,
    string? IssuerAddress,
    string? IssuerPhone,
    string? IssuerEmail,
    int TicketWidthMm,
    string DocumentType,
    string DocumentNumber,
    string ClientName,
    string? ClientDocumentNumber,
    string? ClientAddress,
    DateTime IssuedAtUtc,
    string CurrencyIso,
    int CurrencyDecimals,
    long TaxableAmountMinor,
    long ExemptAmountMinor,
    long UnaffectedAmountMinor,
    long DiscountTotalMinor,
    long TaxAmountMinor,
    long TotalAmountMinor,
    string AmountInWords,
    string? QrPayload,
    string? XmlUrl,
    IReadOnlyList<ReceiptShareItem> Items);

/// <summary>Línea de detalle presentada en la vista pública del comprobante.</summary>
public sealed record ReceiptShareItem(
    string Description,
    string Unit,
    decimal Quantity,
    long UnitPriceMinor,
    long DiscountMinor,
    long TaxAmountMinor,
    long LineTotalMinor);

public sealed class ReceiptDeliveryService : IReceiptDeliveryService
{
    private static readonly TimeSpan ShareLifetime = TimeSpan.FromDays(7);
    private const string SharePurpose = "QuotesSystem.ReceiptShare.v1";

    private readonly IAppDbContext _db;
    private readonly ICurrentUser _currentUser;
    private readonly IFileStorageService _fileStorage;
    private readonly IEmailSender _emailSender;
    private readonly ITimeLimitedDataProtector _shareProtector;
    private readonly IConfiguration _configuration;

    public ReceiptDeliveryService(
        IAppDbContext db,
        ICurrentUser currentUser,
        IFileStorageService fileStorage,
        IEmailSender emailSender,
        IDataProtectionProvider dataProtectionProvider,
        IConfiguration configuration)
    {
        _db = db;
        _currentUser = currentUser;
        _fileStorage = fileStorage;
        _emailSender = emailSender;
        _shareProtector = dataProtectionProvider.CreateProtector(SharePurpose).ToTimeLimitedDataProtector();
        _configuration = configuration;
    }

    public async Task<ReceiptDeliveryResponse> DeliverAsync(
        Guid receiptId,
        string channel,
        CancellationToken cancellationToken)
    {
        var companyId = _currentUser.CompanyId
            ?? throw AppException.Unauthorized("TENANT_REQUIRED", "No se pudo identificar la empresa.");
        return await DeliverForCompanyAsync(companyId, receiptId, channel, cancellationToken);
    }

    public async Task<ReceiptDeliveryResponse> DeliverForCompanyAsync(
        Guid companyId,
        Guid receiptId,
        string channel,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(channel))
        {
            throw AppException.BadRequest("INVALID_DELIVERY_CHANNEL", "El canal debe ser EMAIL o WHATSAPP.");
        }

        var normalizedChannel = channel.Trim().ToUpperInvariant();
        if (normalizedChannel is not ("EMAIL" or "WHATSAPP"))
        {
            throw AppException.BadRequest("INVALID_DELIVERY_CHANNEL", "El canal debe ser EMAIL o WHATSAPP.");
        }

        var receipt = await _db.Receipts.IgnoreQueryFilters().AsNoTracking()
            .Include(item => item.Items)
            .FirstOrDefaultAsync(
                item => item.Id == receiptId && item.CompanyId == companyId && item.DeletedAtUtc == null,
                cancellationToken)
            ?? throw AppException.NotFound("No se encontró el comprobante solicitado.");
        var client = receipt.ClientId.HasValue
            ? await _db.Clients.IgnoreQueryFilters().AsNoTracking()
                .FirstOrDefaultAsync(
                    item => item.Id == receipt.ClientId.Value &&
                            item.CompanyId == companyId &&
                            item.DeletedAtUtc == null,
                    cancellationToken)
            : null;

        var (shareUrl, expiresAtUtc) = CreateShareUrl(companyId, receipt.Id);
        if (normalizedChannel == "WHATSAPP")
        {
            var phone = NormalizeWhatsAppPhone(client?.Phone);
            var message = $"Comprobante {GetDocumentNumber(receipt)} por {FormatAmount(receipt.TotalAmountMinor, receipt.CurrencyIso, receipt.CurrencyDecimals)}. " +
                          $"Consulta y descarga aquí: {shareUrl}";
            var whatsappUrl = $"https://wa.me/{phone}?text={Uri.EscapeDataString(message)}";
            return new ReceiptDeliveryResponse(normalizedChannel, shareUrl, whatsappUrl, expiresAtUtc);
        }

        if (string.IsNullOrWhiteSpace(client?.Email))
        {
            throw AppException.BadRequest("CLIENT_EMAIL_REQUIRED", "El cliente no tiene un correo electrónico registrado.");
        }

        var attachments = new List<EmailAttachment>();
        if (!string.IsNullOrWhiteSpace(receipt.XmlUrl))
        {
            var xml = await _fileStorage.OpenPrivateReadAsync(companyId, "fiscal", receipt.XmlUrl, cancellationToken)
                ?? throw AppException.NotFound("El XML fiscal registrado no existe en el almacenamiento privado.");
            await using (xml)
            await using (var buffer = new MemoryStream())
            {
                await xml.CopyToAsync(buffer, cancellationToken);
                attachments.Add(new EmailAttachment(receipt.XmlUrl, "application/xml", buffer.ToArray()));
            }
        }

        var subject = $"Comprobante {GetDocumentNumber(receipt)}";
        var body = $"Adjuntamos el comprobante {GetDocumentNumber(receipt)}.\r\n" +
                   $"Total: {FormatAmount(receipt.TotalAmountMinor, receipt.CurrencyIso, receipt.CurrencyDecimals)}\r\n\r\n" +
                   $"Consulta e imprime tu comprobante desde este enlace temporal (válido por 7 días):\r\n{shareUrl}";
        await _emailSender.SendAsync(new EmailMessage(client.Email, subject, body, attachments), cancellationToken);
        return new ReceiptDeliveryResponse(normalizedChannel, shareUrl, null, expiresAtUtc);
    }

    public async Task<ReceiptShareDocument> GetSharedReceiptAsync(string token, CancellationToken cancellationToken)
    {
        var payload = UnprotectToken(token);
        var receipt = await FindSharedReceiptAsync(payload, includeItems: true, cancellationToken);
        var company = await _db.Companies.AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == payload.CompanyId && item.IsActive, cancellationToken)
            ?? throw AppException.NotFound("El comprobante compartido no está disponible.");
        var profile = await _db.BusinessProfiles.IgnoreQueryFilters().AsNoTracking()
            .FirstOrDefaultAsync(item => item.CompanyId == payload.CompanyId && item.DeletedAtUtc == null, cancellationToken);

        return new ReceiptShareDocument(
            profile?.TradeName ?? profile?.LegalName ?? company.Name,
            profile?.TaxIdNumber ?? string.Empty,
            profile?.Address,
            profile?.Phone,
            profile?.Email,
            profile?.TicketWidthMm ?? 80,
            receipt.DocumentType.ToString(),
            GetDocumentNumber(receipt),
            receipt.ClientName,
            receipt.ClientDocumentNumber,
            receipt.ClientAddress,
            receipt.IssuedAtUtc,
            receipt.CurrencyIso,
            receipt.CurrencyDecimals,
            receipt.TaxableAmountMinor,
            receipt.ExemptAmountMinor,
            receipt.UnaffectedAmountMinor,
            receipt.DiscountTotalMinor,
            receipt.TaxAmountMinor,
            receipt.TotalAmountMinor,
            receipt.AmountInWords,
            receipt.QrPayload,
            receipt.XmlUrl,
            receipt.Items.OrderBy(item => item.LineOrder)
                .Select(item => new ReceiptShareItem(
                    item.Description,
                    item.Unit,
                    item.Quantity,
                    item.UnitPriceMinor,
                    item.DiscountMinor,
                    item.TaxAmountMinor,
                    item.LineTotalMinor))
                .ToList());
    }

    public async Task<(Stream Content, string FileName)> OpenSharedXmlAsync(
        string token,
        CancellationToken cancellationToken)
    {
        var payload = UnprotectToken(token);
        var receipt = await FindSharedReceiptAsync(payload, includeItems: false, cancellationToken);
        if (string.IsNullOrWhiteSpace(receipt.XmlUrl))
        {
            throw AppException.NotFound("El XML fiscal todavía no está disponible.");
        }

        var content = await _fileStorage.OpenPrivateReadAsync(
                          payload.CompanyId,
                          "fiscal",
                          receipt.XmlUrl,
                          cancellationToken)
                      ?? throw AppException.NotFound("El XML fiscal no existe en el almacenamiento privado.");
        return (content, receipt.XmlUrl);
    }

    private (string Url, DateTimeOffset ExpiresAtUtc) CreateShareUrl(Guid companyId, Guid receiptId)
    {
        var baseUrlValue = _configuration["PUBLIC_BASE_URL"];
        if (!Uri.TryCreate(baseUrlValue, UriKind.Absolute, out var baseUri)
            || (baseUri.Scheme != Uri.UriSchemeHttps && !baseUri.IsLoopback)
            || !string.IsNullOrEmpty(baseUri.UserInfo)
            || !string.IsNullOrEmpty(baseUri.Query)
            || !string.IsNullOrEmpty(baseUri.Fragment)
            || !string.IsNullOrEmpty(baseUri.PathAndQuery.TrimEnd('/')))
        {
            throw new AppException(
                StatusCodes.Status503ServiceUnavailable,
                "PUBLIC_BASE_URL_NOT_CONFIGURED",
                "Configura PUBLIC_BASE_URL con la URL HTTPS pública de la API.");
        }

        var expiresAtUtc = DateTimeOffset.UtcNow.Add(ShareLifetime);
        var tokenPayload = JsonSerializer.Serialize(new ShareTokenPayload(companyId, receiptId));
        var token = _shareProtector.Protect(tokenPayload, expiresAtUtc);
        var path = $"/api/v1/public/receipts/share/{Uri.EscapeDataString(token)}";
        return (new Uri(baseUri, path).AbsoluteUri, expiresAtUtc);
    }

    private ShareTokenPayload UnprotectToken(string token)
    {
        if (string.IsNullOrWhiteSpace(token) || token.Length > 4096)
        {
            throw InvalidShareToken();
        }

        try
        {
            var data = _shareProtector.Unprotect(token, out _);
            var payload = JsonSerializer.Deserialize<ShareTokenPayload>(data);
            if (payload is null || payload.CompanyId == Guid.Empty || payload.ReceiptId == Guid.Empty)
            {
                throw InvalidShareToken();
            }

            return payload;
        }
        catch (CryptographicException)
        {
            throw InvalidShareToken();
        }
        catch (JsonException)
        {
            throw InvalidShareToken();
        }
        catch (FormatException)
        {
            throw InvalidShareToken();
        }
    }

    private async Task<Receipt> FindSharedReceiptAsync(
        ShareTokenPayload payload,
        bool includeItems,
        CancellationToken cancellationToken)
    {
        var companyIsActive = await _db.Companies.AsNoTracking()
            .AnyAsync(item => item.Id == payload.CompanyId && item.IsActive, cancellationToken);
        if (!companyIsActive)
        {
            throw AppException.NotFound("El comprobante compartido no está disponible.");
        }

        IQueryable<Receipt> query = _db.Receipts.IgnoreQueryFilters().AsNoTracking()
            .Where(item => item.Id == payload.ReceiptId
                           && item.CompanyId == payload.CompanyId
                           && item.DeletedAtUtc == null);
        if (includeItems)
        {
            query = query.Include(item => item.Items);
        }

        return await query.FirstOrDefaultAsync(cancellationToken)
            ?? throw AppException.NotFound("El comprobante compartido no está disponible.");
    }

    private static string NormalizeWhatsAppPhone(string? phone)
    {
        if (string.IsNullOrWhiteSpace(phone))
        {
            throw AppException.BadRequest("CLIENT_PHONE_REQUIRED", "El cliente no tiene un teléfono registrado.");
        }

        var digits = new string(phone.Where(char.IsDigit).ToArray());
        if (digits.Length is < 8 or > 15)
        {
            throw AppException.BadRequest("CLIENT_PHONE_INVALID", "El teléfono del cliente no tiene un formato internacional válido.");
        }

        return digits;
    }

    private static string GetDocumentNumber(Receipt receipt) =>
        string.IsNullOrWhiteSpace(receipt.FullNumber) ? receipt.LocalReceiptCode : receipt.FullNumber;

    private static string FormatAmount(long amountMinor, string currencyIso, int currencyDecimals)
    {
        var decimals = Math.Clamp(currencyDecimals, 0, 4);
        var divisor = (decimal)Math.Pow(10, decimals);
        var amount = amountMinor / divisor;
        return $"{currencyIso} {amount.ToString($"N{decimals}", CultureInfo.GetCultureInfo("es-PE"))}";
    }

    private static AppException InvalidShareToken() =>
        AppException.NotFound("El enlace de comprobante no es válido o ha expirado.");

    private sealed record ShareTokenPayload(Guid CompanyId, Guid ReceiptId);
}
