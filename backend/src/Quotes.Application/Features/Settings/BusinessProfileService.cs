using System.Text.Json;
using System.Text.RegularExpressions;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Domain.Entities.Settings;
using Quotes.Domain.Enums;
using Quotes.Domain.Services.Validation;

namespace Quotes.Application.Features.Settings;

public sealed record BusinessProfileUpdateRequest(
    string TradeName,
    string LegalName,
    string TaxIdLabel,
    string TaxIdNumber,
    string? LogoUrl,
    string? SignatureUrl,
    string? Phone,
    string? WhatsApp,
    string? Email,
    string? Address,
    string? Website,
    string? ManagerName,
    string? ManagerTitle,
    string? BankInfoJson,
    string BrandPrimaryHex,
    string CountryCode,
    string CurrencyIso,
    TaxMode TaxMode,
    int TaxRateBps,
    long BoletaIdThresholdMinor,
    string? PdfPreferencesJson,
    int TicketWidthMm);

public sealed record BusinessProfileDto(
    Guid Id,
    string TradeName,
    string LegalName,
    string TaxIdLabel,
    string TaxIdNumber,
    string? LogoUrl,
    string? SignatureUrl,
    string? Phone,
    string? WhatsApp,
    string? Email,
    string? Address,
    string? Website,
    string? ManagerName,
    string? ManagerTitle,
    string? BankInfoJson,
    string BrandPrimaryHex,
    string CountryCode,
    string CurrencyIso,
    int CurrencyDecimals,
    TaxMode TaxMode,
    int TaxRateBps,
    long BoletaIdThresholdMinor,
    string? PdfPreferencesJson,
    int TicketWidthMm,
    int Version,
    DateTime UpdatedAtUtc,
    DateTime? DeletedAtUtc)
{
    public static BusinessProfileDto From(BusinessProfile p) => new(p.Id, p.TradeName, p.LegalName, p.TaxIdLabel,
        p.TaxIdNumber, p.LogoUrl, p.SignatureUrl, p.Phone, p.WhatsApp, p.Email, p.Address, p.Website, p.ManagerName,
        p.ManagerTitle, p.BankInfoJson, p.BrandPrimaryHex, p.CountryCode, p.CurrencyIso, p.CurrencyDecimals, p.TaxMode,
        p.TaxRateBps, p.BoletaIdThresholdMinor, p.PdfPreferencesJson, p.TicketWidthMm, p.Version, p.UpdatedAtUtc,
        p.DeletedAtUtc);
}

public sealed partial class BusinessProfileUpdateRequestValidator : AbstractValidator<BusinessProfileUpdateRequest>
{
    public BusinessProfileUpdateRequestValidator()
    {
        RuleFor(x => x.TradeName).NotEmpty().MaximumLength(200).WithName("Nombre comercial");
        RuleFor(x => x.LegalName).NotEmpty().MaximumLength(200).WithName("Razon social");
        RuleFor(x => x.TaxIdLabel).NotEmpty().MaximumLength(20).WithName("Etiqueta de identificacion fiscal");
        RuleFor(x => x.TaxIdNumber).NotEmpty().MaximumLength(20).WithName("Identificacion fiscal");
        RuleFor(x => x.TaxIdNumber)
            .Must(PeruDocumentValidator.IsValidRuc)
            .When(x => x.CountryCode == "PE")
            .WithMessage("El RUC del negocio no es valido.");
        RuleFor(x => x.Email).EmailAddress().When(x => !string.IsNullOrWhiteSpace(x.Email)).WithName("Correo");
        RuleFor(x => x.Phone).MaximumLength(30).WithName("Telefono");
        RuleFor(x => x.WhatsApp).MaximumLength(30).WithName("WhatsApp");
        RuleFor(x => x.Address).MaximumLength(300).WithName("Direccion");
        RuleFor(x => x.Website).MaximumLength(200).WithName("Sitio web");
        RuleFor(x => x.LogoUrl).MaximumLength(500).WithName("Logotipo");
        RuleFor(x => x.SignatureUrl).MaximumLength(500).WithName("Firma");
        RuleFor(x => x.BrandPrimaryHex).Matches(ColorHex()).WithMessage("El color de marca debe tener formato #RRGGBB.");
        RuleFor(x => x.CountryCode).Matches(CodigoPais()).WithMessage("El codigo de pais debe tener 2 letras mayusculas.");
        RuleFor(x => x.CurrencyIso).Must(CurrencyCatalog.IsSupported).WithMessage("La moneda seleccionada no esta soportada.");
        RuleFor(x => x.TaxMode).IsInEnum().WithName("Tratamiento fiscal");
        RuleFor(x => x.TaxRateBps).InclusiveBetween(0, 10000).WithMessage("La tasa de impuesto debe estar entre 0 y 100 por ciento.");
        RuleFor(x => x.BoletaIdThresholdMinor).GreaterThanOrEqualTo(0).WithName("Umbral de identificacion en boleta");
        RuleFor(x => x.TicketWidthMm).Must(w => w is 58 or 80).WithMessage("El ancho de ticket debe ser 58 u 80 mm.");
        RuleFor(x => x.BankInfoJson).Must(EsJsonValido).WithMessage("La informacion bancaria no tiene un formato valido.");
        RuleFor(x => x.PdfPreferencesJson).Must(EsJsonValido).WithMessage("Las preferencias de PDF no tienen un formato valido.");
    }

    private static bool EsJsonValido(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return true;
        try
        {
            using var _ = JsonDocument.Parse(value);
            return true;
        }
        catch (JsonException)
        {
            return false;
        }
    }

    [GeneratedRegex("^#[0-9A-Fa-f]{6}$")]
    private static partial Regex ColorHex();

    [GeneratedRegex("^[A-Z]{2}$")]
    private static partial Regex CodigoPais();
}

public sealed class BusinessProfileService
{
    private readonly IAppDbContext _db;
    private readonly IValidator<BusinessProfileUpdateRequest> _validator;

    public BusinessProfileService(IAppDbContext db, IValidator<BusinessProfileUpdateRequest> validator)
    {
        _db = db;
        _validator = validator;
    }

    public async Task<BusinessProfileDto> GetAsync(CancellationToken ct) =>
        BusinessProfileDto.From(await FindAsync(ct));

    public async Task<BusinessProfileDto> UpdateAsync(BusinessProfileUpdateRequest r, int? expectedVersion, CancellationToken ct)
    {
        await _validator.ValidateAndThrowAsync(r, ct);
        var profile = await FindAsync(ct);

        if (expectedVersion.HasValue && expectedVersion.Value != profile.Version)
        {
            throw AppException.VersionConflict(profile.Version);
        }

        profile.TradeName = r.TradeName.Trim();
        profile.LegalName = r.LegalName.Trim();
        profile.TaxIdLabel = r.TaxIdLabel.Trim();
        profile.TaxIdNumber = r.TaxIdNumber.Trim();
        profile.LogoUrl = Clean(r.LogoUrl);
        profile.SignatureUrl = Clean(r.SignatureUrl);
        profile.Phone = Clean(r.Phone);
        profile.WhatsApp = Clean(r.WhatsApp);
        profile.Email = Clean(r.Email)?.ToLowerInvariant();
        profile.Address = Clean(r.Address);
        profile.Website = Clean(r.Website);
        profile.ManagerName = Clean(r.ManagerName);
        profile.ManagerTitle = Clean(r.ManagerTitle);
        profile.BankInfoJson = Clean(r.BankInfoJson);
        profile.BrandPrimaryHex = r.BrandPrimaryHex.ToUpperInvariant();
        profile.CountryCode = r.CountryCode;
        profile.CurrencyIso = r.CurrencyIso;
        // Los decimales se derivan de la moneda para que el movil no pueda enviar una escala incoherente.
        profile.CurrencyDecimals = CurrencyCatalog.GetDecimals(r.CurrencyIso);
        profile.TaxMode = r.TaxMode;
        profile.TaxRateBps = r.TaxRateBps;
        profile.BoletaIdThresholdMinor = r.BoletaIdThresholdMinor;
        profile.PdfPreferencesJson = Clean(r.PdfPreferencesJson);
        profile.TicketWidthMm = r.TicketWidthMm;

        await _db.SaveChangesAsync(ct);
        return BusinessProfileDto.From(profile);
    }

    /// <summary>
    /// Variante usada por la sincronizacion: el Id enviado debe ser el del perfil de la empresa.
    /// </summary>
    public async Task<BusinessProfileDto> UpdateFromSyncAsync(Guid id, BusinessProfileUpdateRequest r, int? baseVersion, CancellationToken ct)
    {
        var profile = await FindAsync(ct);
        if (profile.Id != id)
        {
            throw AppException.BadRequest("BUSINESS_PROFILE_MISMATCH", "El perfil enviado no corresponde al perfil del negocio.");
        }

        return await UpdateAsync(r, baseVersion, ct);
    }

    private async Task<BusinessProfile> FindAsync(CancellationToken ct) =>
        await _db.BusinessProfiles.FirstOrDefaultAsync(ct)
        ?? throw AppException.NotFound("La empresa aun no tiene un perfil de negocio configurado.");

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
