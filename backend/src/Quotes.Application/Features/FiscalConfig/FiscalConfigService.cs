using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Entities.Settings;
using Quotes.Domain.Enums;

namespace Quotes.Application.Features.FiscalConfig;

/// <summary>Credenciales SOL y preferencias fiscales de una empresa.</summary>
public sealed record UpdateFiscalConfigRequest(
    string SolUser,
    string SolPassword,
    SunatEnvironment Environment,
    string ProviderType,
    string? Ubigeo);

/// <summary>Configuración fiscal sin valores secretos.</summary>
public sealed record FiscalConfigResponse(
    string Ruc,
    SunatEnvironment Environment,
    string ProviderType,
    string? Ubigeo,
    bool HasSolUser,
    bool HasSolPassword,
    bool HasCertificate,
    string? CertificateSubject,
    DateTimeOffset? CertificateExpiresAtUtc,
    DateTimeOffset? LastConnectionTestAtUtc,
    bool? LastConnectionOk);

public sealed record FiscalConnectionTestResponse(
    bool IsSuccess,
    string? ResponseCode,
    string HumanMessage,
    DateTimeOffset TestedAtUtc);

public sealed class FiscalConfigService
{
    public const int MaxCertificateSizeBytes = 5 * 1024 * 1024;

    private readonly IAppDbContext _db;
    private readonly ICurrentUser _currentUser;
    private readonly ISecretProtector _secretProtector;
    private readonly IDateTimeProvider _clock;
    private readonly ISunatSoapClient _sunatClient;

    public FiscalConfigService(
        IAppDbContext db,
        ICurrentUser currentUser,
        ISecretProtector secretProtector,
        IDateTimeProvider clock,
        ISunatSoapClient sunatClient)
    {
        _db = db;
        _currentUser = currentUser;
        _secretProtector = secretProtector;
        _clock = clock;
        _sunatClient = sunatClient;
    }

    public async Task<FiscalConfigResponse> GetAsync(CancellationToken ct)
    {
        var profile = await FindProfileAsync(ct);
        var config = await _db.CompanyFiscalConfigs.FirstOrDefaultAsync(ct);
        return ToResponse(profile, config);
    }

    public async Task<FiscalConfigResponse> UpdateAsync(UpdateFiscalConfigRequest request, CancellationToken ct)
    {
        var companyId = GetCompanyId();
        var profile = await FindProfileAsync(ct);
        var config = await _db.CompanyFiscalConfigs.FirstOrDefaultAsync(ct);
        var providerType = NormalizeProviderType(request.ProviderType);
        var solUser = request.SolUser?.Trim();

        if (string.IsNullOrWhiteSpace(solUser) || solUser.Length > 100)
        {
            throw AppException.BadRequest("INVALID_SOL_USER", "El usuario SOL debe tener entre 1 y 100 caracteres.");
        }

        if (string.IsNullOrWhiteSpace(request.SolPassword) || request.SolPassword.Length > 200)
        {
            throw AppException.BadRequest("INVALID_SOL_PASSWORD", "La clave SOL debe tener entre 1 y 200 caracteres.");
        }

        if (!Enum.IsDefined(request.Environment))
        {
            throw AppException.BadRequest("INVALID_SUNAT_ENVIRONMENT", "El entorno SUNAT seleccionado no es valido.");
        }

        var ubigeo = NormalizeUbigeo(request.Ubigeo);

        if (config is null)
        {
            config = new CompanyFiscalConfig { CompanyId = companyId };
            _db.CompanyFiscalConfigs.Add(config);
        }

        config.Ruc = profile.TaxIdNumber;
        config.SolUserEncrypted = _secretProtector.Protect("sol-user", solUser);
        config.SolPasswordEncrypted = _secretProtector.Protect("sol-password", request.SolPassword);
        config.Environment = request.Environment;
        config.ProviderType = providerType;
        profile.Ubigeo = ubigeo;

        await _db.SaveChangesAsync(ct);
        return ToResponse(profile, config);
    }

    public async Task<FiscalConfigResponse> UploadCertificateAsync(
        string fileName,
        Stream content,
        long contentLength,
        string password,
        CancellationToken ct)
    {
        var companyId = GetCompanyId();
        var profile = await FindProfileAsync(ct);

        if (!string.Equals(Path.GetExtension(fileName), ".pfx", StringComparison.OrdinalIgnoreCase))
        {
            throw AppException.BadRequest("INVALID_CERTIFICATE_EXTENSION", "El certificado debe tener extension .pfx.");
        }

        if (contentLength is <= 0 or > MaxCertificateSizeBytes)
        {
            throw AppException.BadRequest("INVALID_CERTIFICATE_SIZE", "El certificado debe pesar entre 1 byte y 5 MB.");
        }

        if (string.IsNullOrWhiteSpace(password) || password.Length > 200)
        {
            throw AppException.BadRequest("INVALID_CERTIFICATE_PASSWORD", "La clave del certificado no es valida.");
        }

        await using var memory = new MemoryStream((int)contentLength);
        await content.CopyToAsync(memory, ct);
        if (memory.Length is <= 0 or > MaxCertificateSizeBytes)
        {
            throw AppException.BadRequest("INVALID_CERTIFICATE_SIZE", "El certificado debe pesar entre 1 byte y 5 MB.");
        }

        var pfxBytes = memory.ToArray();
        X509Certificate2 certificate;
        try
        {
            certificate = X509CertificateLoader.LoadPkcs12(
                pfxBytes,
                password,
                X509KeyStorageFlags.EphemeralKeySet);
        }
        catch (CryptographicException)
        {
            throw AppException.BadRequest("INVALID_CERTIFICATE", "No se pudo validar el certificado o su clave.");
        }

        using (certificate)
        {
            if (!certificate.HasPrivateKey)
            {
                throw AppException.BadRequest("CERTIFICATE_PRIVATE_KEY_REQUIRED", "El certificado debe incluir su clave privada.");
            }

            var now = _clock.UtcNow;
            var validFromUtc = certificate.NotBefore.ToUniversalTime();
            var expiresAtUtc = certificate.NotAfter.ToUniversalTime();
            if (validFromUtc > now)
            {
                throw AppException.BadRequest("CERTIFICATE_NOT_YET_VALID", "El certificado aun no esta vigente.");
            }

            if (expiresAtUtc <= now)
            {
                throw AppException.BadRequest("CERTIFICATE_EXPIRED", "El certificado esta vencido.");
            }

            var config = await _db.CompanyFiscalConfigs.FirstOrDefaultAsync(ct);
            if (config is null)
            {
                config = new CompanyFiscalConfig { CompanyId = companyId, Ruc = profile.TaxIdNumber };
                _db.CompanyFiscalConfigs.Add(config);
            }

            config.Ruc = profile.TaxIdNumber;
            config.PfxBlobEncrypted = _secretProtector.Protect("pfx-blob", Convert.ToBase64String(pfxBytes));
            config.PfxPasswordEncrypted = _secretProtector.Protect("pfx-password", password);
            config.CertificateSubject = certificate.Subject;
            config.CertificateExpiresAtUtc = expiresAtUtc;

            await _db.SaveChangesAsync(ct);
            return ToResponse(profile, config);
        }
    }

    public async Task<FiscalConnectionTestResponse> TestConnectionAsync(CancellationToken ct)
    {
        var companyId = GetCompanyId();
        var config = await _db.CompanyFiscalConfigs.FirstOrDefaultAsync(ct)
                     ?? throw AppException.BadRequest("FISCAL_CONFIG_REQUIRED", "Configura las credenciales SOL antes de probar la conexion.");
        var result = await _sunatClient.TestConnectionAsync(config, companyId, ct);
        var testedAt = _clock.UtcNow;
        config.LastConnectionTestAtUtc = testedAt;
        config.LastConnectionOk = result.IsSuccess;
        await _db.SaveChangesAsync(ct);

        return new FiscalConnectionTestResponse(
            result.IsSuccess,
            result.ResponseCode,
            result.HumanMessage ?? "SUNAT no devolvio un mensaje.",
            new DateTimeOffset(DateTime.SpecifyKind(testedAt, DateTimeKind.Utc)));
    }

    private async Task<BusinessProfile> FindProfileAsync(CancellationToken ct) =>
        await _db.BusinessProfiles.FirstOrDefaultAsync(ct)
        ?? throw AppException.NotFound("La empresa aun no tiene un perfil de negocio configurado.");

    private Guid GetCompanyId() =>
        _currentUser.CompanyId
        ?? throw AppException.Unauthorized("COMPANY_REQUIRED", "No se pudo identificar la empresa activa.");

    private static string NormalizeProviderType(string? providerType)
    {
        var normalized = providerType?.Trim().ToUpperInvariant();
        if (normalized is not ("SUNAT_DIRECT" or "OSE_NUBEFACT" or "OSE_CUSTOM"))
        {
            throw AppException.BadRequest("INVALID_FISCAL_PROVIDER", "El proveedor fiscal seleccionado no es valido.");
        }

        return normalized;
    }

    private static string? NormalizeUbigeo(string? ubigeo)
    {
        if (string.IsNullOrWhiteSpace(ubigeo))
        {
            return null;
        }

        var normalized = ubigeo.Trim();
        if (normalized.Length != 6 || normalized.Any(character => !char.IsAsciiDigit(character)))
        {
            throw AppException.BadRequest("INVALID_UBIGEO", "El ubigeo debe contener exactamente 6 digitos.");
        }

        return normalized;
    }

    private static FiscalConfigResponse ToResponse(BusinessProfile profile, CompanyFiscalConfig? config) =>
        new(
            profile.TaxIdNumber,
            config?.Environment ?? SunatEnvironment.BETA,
            config?.ProviderType ?? "SUNAT_DIRECT",
            profile.Ubigeo,
            !string.IsNullOrWhiteSpace(config?.SolUserEncrypted),
            !string.IsNullOrWhiteSpace(config?.SolPasswordEncrypted),
            !string.IsNullOrWhiteSpace(config?.PfxBlobEncrypted),
            config?.CertificateSubject,
            ToDateTimeOffset(config?.CertificateExpiresAtUtc),
            ToDateTimeOffset(config?.LastConnectionTestAtUtc),
            config?.LastConnectionOk);

    private static DateTimeOffset? ToDateTimeOffset(DateTime? value) =>
        value.HasValue
            ? new DateTimeOffset(DateTime.SpecifyKind(value.Value, DateTimeKind.Utc))
            : null;
}
