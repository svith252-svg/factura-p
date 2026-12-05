using System.ComponentModel.DataAnnotations;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Mail;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Auth;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Entities.CashFlow;
using Quotes.Domain.Entities.Settings;
using Quotes.Domain.Enums;
using Quotes.Domain.Services.Validation;

namespace Quotes.Application.Features.Onboarding;

/// <summary>Datos SUNAT de una empresa consultada por RUC.</summary>
public sealed record RucLookupResponse(
    string Ruc,
    string LegalName,
    string? Address,
    string? Ubigeo,
    string? Department,
    string? Province,
    string? District);

/// <summary>Nombre devuelto por la consulta opcional de DNI.</summary>
public sealed record DniLookupResponse(string Dni, string Name);

/// <summary>Datos para registrar una empresa y su cuenta administradora inicial.</summary>
public sealed record RegisterCompanyRequest
{
    [Required, StringLength(200)]
    public required string CompanyName { get; init; }

    [Required, StringLength(200)]
    public required string TradeName { get; init; }

    [Required, StringLength(200)]
    public required string LegalName { get; init; }

    [Required, RegularExpression("^[0-9]{11}$")]
    public required string Ruc { get; init; }

    [Required]
    public required IndustryCode? IndustryCode { get; init; }

    [StringLength(10)]
    public string? CiiuCode { get; init; }

    [StringLength(200)]
    public string? CiiuDescription { get; init; }

    [EmailAddress, StringLength(150)]
    public string? Email { get; init; }

    [StringLength(200)]
    public string? Password { get; init; }

    [StringLength(150)]
    public string? FullName { get; init; }

    [StringLength(30)]
    public string? Phone { get; init; }

    [StringLength(300)]
    public string? Address { get; init; }
}

/// <summary>Empresa creada durante el registro inicial.</summary>
public sealed record RegisterCompanyResponse(Guid CompanyId, string CompanyName, Guid UserId);

/// <summary>Perfil disponible para el flujo público de registro de empresas.</summary>
public sealed record IndustryCatalogResponse(
    string Code,
    string Name,
    string Description,
    JsonElement Labels,
    string DefaultTaxAffectation,
    IReadOnlyList<string> Modules);

/// <summary>Empresa que el usuario puede seleccionar.</summary>
public sealed record TenantCompanyResponse(
    Guid CompanyId,
    Guid Id,
    string Name,
    string Slug,
    string Ruc,
    string BrandPrimaryHex,
    string? LogoUrl,
    string SunatEnvironment,
    string IndustryCode,
    string Status);

/// <summary>Valores fiscales y comerciales aplicables a la empresa activa.</summary>
public sealed record TenantFiscalDefaultsResponse(
    string CurrencyIso,
    string DefaultTaxAffectation,
    string TaxMode,
    int TaxRateBps,
    string BoletaSeries,
    string FacturaSeries,
    string SunatEnvironment);

/// <summary>Alerta no leída de la empresa activa.</summary>
public sealed record TenantAlertResponse(
    Guid Id,
    string AlertType,
    string Severity,
    string Title,
    string Message,
    string? ActionUrl,
    DateTimeOffset CreatedAtUtc);

/// <summary>Datos requeridos por los clientes para iniciar la aplicación por empresa.</summary>
public sealed record TenantBootstrapResponse(
    TenantCompanyResponse Company,
    Guid UserId,
    string Email,
    string FullName,
    string Role,
    string PlatformRole,
    bool IsSuperAdmin,
    int AvailableCompaniesCount,
    IReadOnlyList<string> EnabledModules,
    JsonElement Labels,
    JsonElement CustomFieldsSchema,
    TenantFiscalDefaultsResponse Defaults,
    IReadOnlyList<TenantAlertResponse> Alerts);

public interface IOnboardingService
{
    Task<RucLookupResponse> LookupRucAsync(string ruc, CancellationToken ct);
    Task<DniLookupResponse> LookupDniAsync(string dni, CancellationToken ct);
    Task<IReadOnlyList<IndustryCatalogResponse>> GetIndustriesAsync(CancellationToken ct);
    Task<RegisterCompanyResponse> RegisterCompanyAsync(RegisterCompanyRequest request, CancellationToken ct);
    Task<TenantBootstrapResponse> GetBootstrapAsync(CancellationToken ct);
}

public sealed class OnboardingService : IOnboardingService
{
    private const int MaxProviderResponseBytes = 65536;
    private const string DevelopmentTestRuc = "20999999990";
    private readonly HttpClient _httpClient;
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _currentUser;
    private readonly IPasswordHasher _passwordHasher;
    private readonly IConfiguration _configuration;

    public OnboardingService(
        HttpClient httpClient,
        IAppDbContext db,
        ICurrentUser currentUser,
        IPasswordHasher passwordHasher,
        IConfiguration configuration)
    {
        _httpClient = httpClient;
        _db = db;
        _currentUser = currentUser;
        _passwordHasher = passwordHasher;
        _configuration = configuration;
    }

    public async Task<RucLookupResponse> LookupRucAsync(string ruc, CancellationToken ct)
    {
        var normalizedRuc = ruc?.Trim();
        if (!PeruDocumentValidator.IsValidRuc(normalizedRuc))
        {
            throw AppException.BadRequest("INVALID_RUC", "El RUC debe ser valido y contener 11 digitos.");
        }

        if (string.Equals(normalizedRuc, DevelopmentTestRuc, StringComparison.Ordinal)
            && IsDevelopmentEnvironment())
        {
            return new RucLookupResponse(
                DevelopmentTestRuc,
                "EMPRESA DE PRUEBA DE DESARROLLO",
                "Direccion de prueba, Lima",
                "150101",
                "Lima",
                "Lima",
                "Lima");
        }

        var provider = GetConfiguredProvider();
        var uri = provider.Name switch
        {
            "FACTILIZA" => $"https://api.factiliza.com/v1/ruc/info/{Uri.EscapeDataString(normalizedRuc!)}",
            _ => $"https://api.decolecta.com/v1/sunat/ruc/full?numero={Uri.EscapeDataString(normalizedRuc!)}"
        };
        using var request = new HttpRequestMessage(HttpMethod.Get, uri);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", provider.Token);
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));

        HttpResponseMessage response;
        try
        {
            response = await _httpClient.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
        }
        catch (HttpRequestException)
        {
            throw new AppException(502, "RUC_PROVIDER_UNAVAILABLE", "El servicio de consulta RUC no esta disponible.");
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new AppException(504, "RUC_PROVIDER_TIMEOUT", "La consulta RUC excedio el tiempo de espera.");
        }

        using (response)
        {
            if (!response.IsSuccessStatusCode)
            {
                if (response.StatusCode == HttpStatusCode.NotFound)
                {
                    throw AppException.NotFound("No se encontraron datos para el RUC consultado.");
                }

                throw new AppException(502, "RUC_PROVIDER_ERROR", "El servicio de consulta RUC devolvio un error.");
            }

            var body = await ReadLimitedResponseAsync(response, ct);
            try
            {
                using var document = JsonDocument.Parse(body, new JsonDocumentOptions { MaxDepth = 8 });
                var data = document.RootElement;
                if (data.ValueKind != JsonValueKind.Object)
                {
                    throw new AppException(502, "RUC_PROVIDER_INVALID_RESPONSE", "El servicio de consulta RUC devolvio una respuesta invalida.");
                }

                if (data.TryGetProperty("data", out var wrappedData) && wrappedData.ValueKind == JsonValueKind.Object)
                {
                    data = wrappedData;
                }

                var responseRuc = ReadString(data, "numero_documento") ?? ReadString(data, "numero");
                var legalName = ReadString(data, "razon_social") ?? ReadString(data, "nombre_o_razon_social");
                if (responseRuc != normalizedRuc || string.IsNullOrWhiteSpace(legalName))
                {
                    throw new AppException(502, "RUC_PROVIDER_INVALID_RESPONSE", "El servicio de consulta RUC devolvio datos incompletos.");
                }

                return new RucLookupResponse(
                    normalizedRuc!,
                    legalName.Trim(),
                    ReadString(data, "direccion") ?? ReadString(data, "direccion_completa"),
                    ReadString(data, "ubigeo_sunat") ?? ReadString(data, "ubigeo"),
                    ReadString(data, "departamento"),
                    ReadString(data, "provincia"),
                    ReadString(data, "distrito"));
            }
            catch (JsonException)
            {
                throw new AppException(502, "RUC_PROVIDER_INVALID_RESPONSE", "El servicio de consulta RUC devolvio una respuesta invalida.");
            }
        }
    }

    public async Task<DniLookupResponse> LookupDniAsync(string dni, CancellationToken ct)
    {
        var normalizedDni = dni?.Trim();
        if (!PeruDocumentValidator.IsValidDni(normalizedDni))
        {
            throw AppException.BadRequest("INVALID_DNI", "El DNI debe contener 8 digitos.");
        }

        var urlTemplate = _configuration["DNI_LOOKUP_URL_TEMPLATE"];
        var token = _configuration["DNI_LOOKUP_TOKEN"];
        if (string.IsNullOrWhiteSpace(urlTemplate) || string.IsNullOrWhiteSpace(token))
        {
            throw new AppException(
                503,
                "DNI_LOOKUP_NOT_CONFIGURED",
                "La consulta DNI no esta configurada. Ingresa el nombre del cliente manualmente.");
        }

        if (!urlTemplate.Contains("{dni}", StringComparison.OrdinalIgnoreCase))
        {
            throw new AppException(
                503,
                "DNI_LOOKUP_CONFIGURATION_INVALID",
                "La URL de consulta DNI debe incluir el marcador {dni}.");
        }

        var requestUri = urlTemplate.Replace(
            "{dni}",
            Uri.EscapeDataString(normalizedDni!),
            StringComparison.OrdinalIgnoreCase);
        if (!Uri.TryCreate(requestUri, UriKind.Absolute, out var uri) ||
            uri.Scheme != Uri.UriSchemeHttps ||
            !string.IsNullOrEmpty(uri.UserInfo))
        {
            throw new AppException(
                503,
                "DNI_LOOKUP_CONFIGURATION_INVALID",
                "La URL de consulta DNI debe ser una URL HTTPS valida.");
        }

        var authHeader = _configuration["DNI_LOOKUP_AUTH_HEADER"];
        var authScheme = _configuration["DNI_LOOKUP_AUTH_SCHEME"] ?? "Bearer";
        var headerName = string.IsNullOrWhiteSpace(authHeader) ? "Authorization" : authHeader.Trim();
        var headerValue = string.IsNullOrWhiteSpace(authScheme)
            ? token.Trim()
            : $"{authScheme.Trim()} {token.Trim()}";

        using var request = new HttpRequestMessage(HttpMethod.Get, uri);
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        if (!request.Headers.TryAddWithoutValidation(headerName, headerValue))
        {
            throw new AppException(
                503,
                "DNI_LOOKUP_CONFIGURATION_INVALID",
                "El encabezado de autenticacion de consulta DNI no es valido.");
        }

        HttpResponseMessage response;
        try
        {
            response = await _httpClient.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
        }
        catch (HttpRequestException)
        {
            throw new AppException(502, "DNI_PROVIDER_UNAVAILABLE", "El servicio de consulta DNI no esta disponible.");
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new AppException(504, "DNI_PROVIDER_TIMEOUT", "La consulta DNI excedio el tiempo de espera.");
        }

        using (response)
        {
            if (!response.IsSuccessStatusCode)
            {
                if (response.StatusCode == HttpStatusCode.NotFound)
                {
                    throw AppException.NotFound("No se encontraron datos para el DNI consultado.");
                }

                throw new AppException(502, "DNI_PROVIDER_ERROR", "El servicio de consulta DNI devolvio un error.");
            }

            var body = await ReadLimitedResponseAsync(response, ct, "DNI_PROVIDER_INVALID_RESPONSE");
            try
            {
                using var document = JsonDocument.Parse(body, new JsonDocumentOptions { MaxDepth = 8 });
                var data = document.RootElement;
                if (data.ValueKind != JsonValueKind.Object)
                {
                    throw new AppException(
                        502,
                        "DNI_PROVIDER_INVALID_RESPONSE",
                        "El servicio de consulta DNI devolvio una respuesta invalida.");
                }

                if (data.TryGetProperty("data", out var wrappedData) && wrappedData.ValueKind == JsonValueKind.Object)
                {
                    data = wrappedData;
                }

                var responseDni = ReadString(data, "documentNumber")
                                  ?? ReadString(data, "dni")
                                  ?? ReadString(data, "numero_documento");
                var name = ReadString(data, "name")
                           ?? ReadString(data, "nombre_completo")
                           ?? ReadString(data, "nombre")
                           ?? ComposeDniName(data);
                if (string.IsNullOrWhiteSpace(name) || (responseDni is not null && responseDni != normalizedDni))
                {
                    throw new AppException(
                        502,
                        "DNI_PROVIDER_INVALID_RESPONSE",
                        "El servicio de consulta DNI devolvio datos incompletos o inconsistentes.");
                }

                return new DniLookupResponse(normalizedDni!, name.Trim());
            }
            catch (JsonException)
            {
                throw new AppException(
                    502,
                    "DNI_PROVIDER_INVALID_RESPONSE",
                    "El servicio de consulta DNI devolvio una respuesta invalida.");
            }
        }
    }

    public async Task<RegisterCompanyResponse> RegisterCompanyAsync(RegisterCompanyRequest request, CancellationToken ct)
    {
        ValidateRegistration(request);
        var industryCode = request.IndustryCode!.Value.ToString();
        var industryProfile = await _db.IndustryProfiles.FirstOrDefaultAsync(p => p.Code == industryCode, ct)
                             ?? throw AppException.BadRequest("INDUSTRY_PROFILE_NOT_FOUND", "El rubro seleccionado no esta disponible.");
        var defaultTaxAffectation = ParseTaxAffectation(industryProfile.DefaultTaxAffectation);
        var moduleCodes = ParseModuleCodes(industryProfile.DefaultModulesJson);

        await using var transaction = await _db.Database.BeginTransactionAsync(ct);
        var registrationUser = await ResolveRegistrationUserAsync(request, ct);
        var user = registrationUser.User;
        var company = new Company
        {
            Id = EntityBase.NewId(),
            Name = request.CompanyName.Trim(),
            IndustryCode = request.IndustryCode.Value,
            CiiuCode = Clean(request.CiiuCode),
            CiiuDescription = Clean(request.CiiuDescription),
            OnboardingCompleted = true,
            IsActive = true,
            Status = CompanyStatus.ACTIVA
        };
        company.Slug = CompanySlugResolver.Resolve(company);
        _db.Companies.Add(company);

        var hasDefaultMembership = await _db.CompanyMemberships.AnyAsync(
            m => m.UserId == user.Id && m.IsActive && m.IsDefault, ct);
        var membership = new CompanyMembership
        {
            Id = EntityBase.NewId(),
            UserId = user.Id,
            CompanyId = company.Id,
            Role = UserRole.Admin,
            IsDefault = !hasDefaultMembership,
            IsActive = true
        };
        _db.CompanyMemberships.Add(membership);

        if (registrationUser.IsNew || !hasDefaultMembership)
        {
            user.CompanyId = company.Id;
            user.DefaultCompanyId = company.Id;
            user.Role = UserRole.Admin;
        }

        if (registrationUser.IsNew)
        {
            _db.Users.Add(user);
        }

        _db.BusinessProfiles.Add(new BusinessProfile
        {
            Id = EntityBase.NewId(),
            CompanyId = company.Id,
            TradeName = request.TradeName.Trim(),
            LegalName = request.LegalName.Trim(),
            TaxIdLabel = "RUC",
            TaxIdNumber = request.Ruc.Trim(),
            Phone = Clean(request.Phone),
            Address = Clean(request.Address),
            CountryCode = "PE",
            CurrencyIso = "PEN",
            DefaultTaxAffectation = defaultTaxAffectation
        });

        AddInitialSeries(company.Id);
        AddInitialAccounts(company.Id);
        AddInitialCashCategories(company.Id);
        foreach (var moduleCode in moduleCodes)
        {
            _db.CompanyModules.Add(new CompanyModule
            {
                Id = EntityBase.NewId(),
                CompanyId = company.Id,
                ModuleCode = moduleCode,
                IsEnabled = true,
                ConfigJson = "{}"
            });
        }

        await _db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);

        return new RegisterCompanyResponse(company.Id, company.Name, user.Id);
    }

    public async Task<IReadOnlyList<IndustryCatalogResponse>> GetIndustriesAsync(CancellationToken ct)
    {
        var profiles = await _db.IndustryProfiles
            .OrderBy(profile => profile.DisplayName)
            .ToListAsync(ct);

        return profiles.Select(profile =>
        {
            using var labelsDocument = JsonDocument.Parse(profile.LabelsJson);
            if (labelsDocument.RootElement.ValueKind != JsonValueKind.Object)
            {
                throw new InvalidOperationException("IndustryProfile.LabelsJson debe contener un objeto JSON.");
            }

            return new IndustryCatalogResponse(
                profile.Code,
                profile.DisplayName,
                profile.Description,
                labelsDocument.RootElement.Clone(),
                profile.DefaultTaxAffectation,
                ParseModuleCodes(profile.DefaultModulesJson));
        }).ToArray();
    }

    public async Task<TenantBootstrapResponse> GetBootstrapAsync(CancellationToken ct)
    {
        var userId = _currentUser.UserId
                     ?? throw AppException.Unauthorized("INVALID_TOKEN", "No se pudo identificar al usuario.");
        var companyId = _currentUser.CompanyId
                        ?? throw AppException.Unauthorized("INVALID_TOKEN", "No se pudo identificar la empresa activa.");

        var user = await _db.Users.IgnoreQueryFilters()
            .FirstOrDefaultAsync(u => u.Id == userId && u.IsActive && u.DeletedAtUtc == null, ct)
                   ?? throw AppException.Unauthorized("USER_INACTIVE", "El usuario se encuentra inactivo.");
        var membership = await _db.CompanyMemberships.FirstOrDefaultAsync(
            m => m.UserId == userId && m.CompanyId == companyId && m.IsActive, ct)
                         ?? throw AppException.Forbidden("La membresia de la empresa activa ya no esta vigente.");
        var company = await _db.Companies.FirstOrDefaultAsync(
            c => c.Id == companyId && c.IsActive && c.Status != CompanyStatus.SUSPENDIDA, ct)
                      ?? throw AppException.Forbidden("La empresa activa ya no esta disponible.");
        var businessProfile = await _db.BusinessProfiles.FirstOrDefaultAsync(
            p => p.CompanyId == companyId, ct)
                              ?? throw AppException.Conflict("BOOTSTRAP_INCOMPLETE", "La empresa no tiene un perfil de negocio configurado.");
        var industryProfile = await _db.IndustryProfiles.FirstOrDefaultAsync(
            p => p.Code == company.IndustryCode.ToString(), ct)
                              ?? throw AppException.Conflict("BOOTSTRAP_INCOMPLETE", "No se encontro el perfil del rubro de la empresa.");

        var series = await _db.DocumentSeries
            .Where(s => s.CompanyId == companyId && s.IsActive && s.IsDefault)
            .ToListAsync(ct);
        var boletaSeries = series.FirstOrDefault(s => s.DocumentType == DocumentType.BOLETA)
                           ?? throw AppException.Conflict("BOOTSTRAP_INCOMPLETE", "No se encontro una serie predeterminada de boleta.");
        var facturaSeries = series.FirstOrDefault(s => s.DocumentType == DocumentType.FACTURA)
                            ?? throw AppException.Conflict("BOOTSTRAP_INCOMPLETE", "No se encontro una serie predeterminada de factura.");
        var fiscalConfig = await _db.CompanyFiscalConfigs.FirstOrDefaultAsync(
            config => config.CompanyId == companyId, ct);
        var sunatEnvironment = (fiscalConfig?.Environment ?? facturaSeries.Environment).ToString();

        var availableCompaniesCount = await (
            from companyMembership in _db.CompanyMemberships
            join memberCompany in _db.Companies on companyMembership.CompanyId equals memberCompany.Id
            where companyMembership.UserId == userId
                  && companyMembership.IsActive
                  && memberCompany.IsActive
                  && memberCompany.Status != CompanyStatus.SUSPENDIDA
            select companyMembership.CompanyId
        ).CountAsync(ct);
        var enabledModules = await _db.CompanyModules
            .Where(m => m.CompanyId == companyId && m.IsEnabled)
            .OrderBy(m => m.ModuleCode)
            .Select(m => m.ModuleCode)
            .ToListAsync(ct);
        var alertRows = await _db.SystemAlerts
            .Where(a => a.CompanyId == companyId && !a.IsRead)
            .OrderByDescending(a => a.CreatedAtUtc)
            .Select(a => new
            {
                a.Id,
                a.AlertType,
                a.Severity,
                a.Title,
                a.Message,
                a.ActionUrl,
                a.CreatedAtUtc
            })
            .ToListAsync(ct);
        var alerts = alertRows.Select(a => new TenantAlertResponse(
            a.Id,
            a.AlertType,
            a.Severity,
            a.Title,
            a.Message,
            a.ActionUrl,
            new DateTimeOffset(DateTime.SpecifyKind(a.CreatedAtUtc, DateTimeKind.Utc)))).ToArray();

        using var labelsDocument = JsonDocument.Parse(industryProfile.LabelsJson);
        using var customFieldsSchemaDocument = JsonDocument.Parse(industryProfile.CustomFieldsSchemaJson);
        if (labelsDocument.RootElement.ValueKind != JsonValueKind.Object ||
            customFieldsSchemaDocument.RootElement.ValueKind != JsonValueKind.Object)
        {
            throw new InvalidOperationException(
                "IndustryProfile.LabelsJson y CustomFieldsSchemaJson deben contener objetos JSON.");
        }

        return new TenantBootstrapResponse(
            new TenantCompanyResponse(
                company.Id,
                company.Id,
                company.Name,
                CompanySlugResolver.Resolve(company),
                businessProfile.TaxIdNumber,
                businessProfile.BrandPrimaryHex,
                businessProfile.LogoUrl,
                sunatEnvironment,
                company.IndustryCode.ToString(),
                company.Status.ToString()),
            user.Id,
            user.Email,
            user.FullName,
            membership.Role.ToString(),
            user.PlatformRole.ToString(),
            user.IsSuperAdmin,
            availableCompaniesCount,
            enabledModules,
            CompleteLabels(labelsDocument.RootElement, company.IndustryCode),
            customFieldsSchemaDocument.RootElement.Clone(),
            new TenantFiscalDefaultsResponse(
                businessProfile.CurrencyIso,
                businessProfile.DefaultTaxAffectation.ToString(),
                businessProfile.TaxMode.ToString(),
                businessProfile.TaxRateBps,
                boletaSeries.SeriesCode,
                facturaSeries.SeriesCode,
                sunatEnvironment),
            alerts);
    }

    private static JsonElement CompleteLabels(JsonElement labels, IndustryCode industryCode)
    {
        var values = new Dictionary<string, JsonElement>(StringComparer.Ordinal);
        foreach (var property in labels.EnumerateObject())
        {
            values[property.Name] = property.Value.Clone();
        }

        var defaults = industryCode switch
        {
            IndustryCode.CONSTRUCCION => new Dictionary<string, string>
            {
                ["project"] = "obra",
                ["clientSingular"] = "Cliente",
                ["clientPlural"] = "Clientes",
                ["itemSingular"] = "Servicio o material",
                ["primaryAction"] = "Emitir y cobrar",
                ["verticalMenuTitle"] = "Herramientas de obra"
            },
            IndustryCode.SALUD => new Dictionary<string, string>
            {
                ["clientSingular"] = "Paciente",
                ["clientPlural"] = "Pacientes",
                ["itemSingular"] = "Atención o servicio",
                ["primaryAction"] = "Emitir y cobrar",
                ["verticalMenuTitle"] = "Herramientas de salud"
            },
            IndustryCode.EDUCACION => new Dictionary<string, string>
            {
                ["clientSingular"] = "Alumno",
                ["clientPlural"] = "Alumnos",
                ["itemSingular"] = "Producto o servicio",
                ["primaryAction"] = "Emitir y cobrar",
                ["verticalMenuTitle"] = "Herramientas de educación"
            },
            IndustryCode.COMERCIO => new Dictionary<string, string>
            {
                ["clientSingular"] = "Cliente",
                ["clientPlural"] = "Clientes",
                ["itemSingular"] = "Producto",
                ["primaryAction"] = "Emitir y cobrar",
                ["verticalMenuTitle"] = "Herramientas de comercio"
            },
            _ => new Dictionary<string, string>
            {
                ["clientSingular"] = "Cliente",
                ["clientPlural"] = "Clientes",
                ["itemSingular"] = "Servicio",
                ["primaryAction"] = "Emitir y cobrar",
                ["verticalMenuTitle"] = "Herramientas de servicios"
            }
        };

        foreach (var (key, value) in defaults)
        {
            if (!values.TryGetValue(key, out var existing) ||
                existing.ValueKind != JsonValueKind.String ||
                string.IsNullOrWhiteSpace(existing.GetString()))
            {
                values[key] = JsonSerializer.SerializeToElement(value);
            }
        }

        return JsonSerializer.SerializeToElement(values);
    }

    private async Task<RegistrationUser> ResolveRegistrationUserAsync(RegisterCompanyRequest request, CancellationToken ct)
    {
        if (_currentUser.IsAuthenticated)
        {
            var currentUserId = _currentUser.UserId
                                ?? throw AppException.Unauthorized("INVALID_TOKEN", "No se pudo identificar al usuario.");
            var existingUser = await _db.Users.IgnoreQueryFilters()
                .FirstOrDefaultAsync(u => u.Id == currentUserId && u.IsActive && u.DeletedAtUtc == null, ct)
                               ?? throw AppException.Unauthorized("USER_INACTIVE", "El usuario se encuentra inactivo.");
            if (!string.IsNullOrWhiteSpace(request.Email) &&
                !string.Equals(request.Email.Trim(), existingUser.Email, StringComparison.OrdinalIgnoreCase))
            {
                throw AppException.BadRequest("REGISTRATION_EMAIL_MISMATCH", "El correo debe coincidir con la cuenta autenticada.");
            }

            var hasCurrentMembership = await _db.CompanyMemberships.AnyAsync(
                m => m.UserId == currentUserId && m.CompanyId == _currentUser.CompanyId && m.IsActive, ct);
            if (!hasCurrentMembership)
            {
                throw AppException.Forbidden("La membresia de la empresa activa ya no esta vigente.");
            }

            return new RegistrationUser(existingUser, false);
        }

        var email = request.Email!.Trim().ToLowerInvariant();
        var userExists = await _db.Users.IgnoreQueryFilters()
            .AnyAsync(u => u.Email == email && u.DeletedAtUtc == null, ct);
        if (userExists)
        {
            throw AppException.Conflict("AUTHENTICATION_REQUIRED", "Inicia sesion con la cuenta existente para agregar otra empresa.");
        }

        return new RegistrationUser(new User
        {
            Id = EntityBase.NewId(),
            Email = email,
            PasswordHash = _passwordHasher.Hash(request.Password!),
            FullName = request.FullName!.Trim(),
            Role = UserRole.Admin,
            IsActive = true
        }, true);
    }

    private void ValidateRegistration(RegisterCompanyRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.CompanyName) ||
            string.IsNullOrWhiteSpace(request.TradeName) ||
            string.IsNullOrWhiteSpace(request.LegalName))
        {
            throw AppException.BadRequest("INVALID_COMPANY_DETAILS", "Completa los nombres legal y comercial de la empresa.");
        }

        if (!PeruDocumentValidator.IsValidRuc(request.Ruc))
        {
            throw AppException.BadRequest("INVALID_RUC", "El RUC debe ser valido y contener 11 digitos.");
        }

        if (!request.IndustryCode.HasValue || !Enum.IsDefined(typeof(IndustryCode), request.IndustryCode.Value))
        {
            throw AppException.BadRequest("INVALID_INDUSTRY", "El rubro seleccionado no es valido.");
        }

        if (request.CiiuCode?.Length > 10 || request.CiiuDescription?.Length > 200)
        {
            throw AppException.BadRequest("INVALID_CIIU", "El código CIIU admite hasta 10 caracteres y su descripción hasta 200.");
        }

        if (_currentUser.IsAuthenticated)
        {
            return;
        }

        if (string.IsNullOrWhiteSpace(request.Email) ||
            !MailAddress.TryCreate(request.Email.Trim(), out _) ||
            string.IsNullOrWhiteSpace(request.FullName) ||
            string.IsNullOrWhiteSpace(request.Password) ||
            request.Password.Length < 12)
        {
            throw AppException.BadRequest(
                "INVALID_ADMIN_ACCOUNT",
                "Para crear una cuenta nueva indica nombre, correo valido y una contrasena de al menos 12 caracteres.");
        }
    }

    private bool IsDevelopmentEnvironment()
    {
        var environment = _configuration["ASPNETCORE_ENVIRONMENT"] ?? _configuration["DOTNET_ENVIRONMENT"];
        return string.Equals(environment, "Development", StringComparison.OrdinalIgnoreCase);
    }

    private RucProvider GetConfiguredProvider()
    {
        var providers = new List<RucProvider>();
        AddProvider(providers, "APIS_NET_PE", _configuration["APIS_NET_PE"]);
        AddProvider(providers, "DECOLECTA", _configuration["DECOLECTA"]);
        AddProvider(providers, "FACTILIZA", _configuration["FACTILIZA"]);

        if (providers.Count == 0)
        {
            throw new AppException(
                503,
                "RUC_PROVIDER_NOT_CONFIGURED",
                "Configura APIS_NET_PE, DECOLECTA o FACTILIZA en las variables de entorno antes de usar la consulta RUC.");
        }

        if (providers.Count > 1)
        {
            throw AppException.Conflict(
                "RUC_PROVIDER_AMBIGUOUS",
                "Configura solo una credencial entre APIS_NET_PE, DECOLECTA y FACTILIZA.");
        }

        return providers[0];
    }

    private static void AddProvider(ICollection<RucProvider> providers, string name, string? token)
    {
        if (!string.IsNullOrWhiteSpace(token))
        {
            providers.Add(new RucProvider(name, token.Trim()));
        }
    }

    private static async Task<string> ReadLimitedResponseAsync(
        HttpResponseMessage response,
        CancellationToken ct,
        string errorCode = "RUC_PROVIDER_INVALID_RESPONSE")
    {
        if (response.Content.Headers.ContentLength is > MaxProviderResponseBytes)
        {
            throw new AppException(502, errorCode, "La respuesta del servicio de consulta es demasiado grande.");
        }

        await using var stream = await response.Content.ReadAsStreamAsync(ct);
        using var buffer = new MemoryStream();
        var chunk = new byte[4096];
        int read;
        while ((read = await stream.ReadAsync(chunk, ct)) > 0)
        {
            if (buffer.Length + read > MaxProviderResponseBytes)
            {
                throw new AppException(502, errorCode, "La respuesta del servicio de consulta es demasiado grande.");
            }

            await buffer.WriteAsync(chunk.AsMemory(0, read), ct);
        }

        return System.Text.Encoding.UTF8.GetString(buffer.ToArray());
    }

    private static string? ReadString(JsonElement element, string propertyName)
    {
        if (!element.TryGetProperty(propertyName, out var value))
        {
            return null;
        }

        return value.ValueKind == JsonValueKind.String ? value.GetString() : null;
    }

    private static string? ComposeDniName(JsonElement element)
    {
        var parts = new[]
        {
            ReadString(element, "nombres"),
            ReadString(element, "apellido_paterno"),
            ReadString(element, "apellido_materno")
        }.Where(value => !string.IsNullOrWhiteSpace(value));
        var name = string.Join(" ", parts);
        return string.IsNullOrWhiteSpace(name) ? null : name;
    }

    private static TaxAffectation ParseTaxAffectation(string value) =>
        Enum.TryParse<TaxAffectation>(value, ignoreCase: false, out var affectation) &&
        Enum.IsDefined(typeof(TaxAffectation), affectation)
            ? affectation
            : throw new InvalidOperationException("IndustryProfile.DefaultTaxAffectation no contiene un valor valido.");

    private static IReadOnlyList<string> ParseModuleCodes(string json)
    {
        var codes = JsonSerializer.Deserialize<string[]>(json)
                    ?? throw new InvalidOperationException("IndustryProfile.DefaultModulesJson debe ser un arreglo JSON.");
        if (codes.Any(string.IsNullOrWhiteSpace))
        {
            throw new InvalidOperationException("IndustryProfile.DefaultModulesJson contiene un codigo vacio.");
        }

        return codes.Select(code => code.Trim()).Distinct(StringComparer.Ordinal).ToArray();
    }

    private void AddInitialSeries(Guid companyId)
    {
        var initialSeries = new[]
        {
            (DocumentType.FACTURA, "F001", true),
            (DocumentType.BOLETA, "B001", true),
            (DocumentType.NOTA_CREDITO, "FC01", false),
            (DocumentType.NOTA_CREDITO, "BC01", true)
        };

        foreach (var (documentType, seriesCode, isDefault) in initialSeries)
        {
            _db.DocumentSeries.Add(new DocumentSeries
            {
                Id = EntityBase.NewId(),
                CompanyId = companyId,
                DocumentType = documentType,
                SeriesCode = seriesCode,
                Environment = SunatEnvironment.BETA,
                LastCorrelative = 0,
                IsDefault = isDefault,
                IsElectronic = true,
                IsActive = true
            });
        }
    }

    private void AddInitialAccounts(Guid companyId)
    {
        _db.FinancialAccounts.AddRange(
            new FinancialAccount
            {
                Id = EntityBase.NewId(),
                CompanyId = companyId,
                Name = "Efectivo",
                AccountType = FinancialAccountType.EFECTIVO,
                CurrencyIso = "PEN",
                InitialBalanceMinor = 0,
                RequiresCashSession = true,
                IsActive = true,
                DisplayOrder = 1
            },
            new FinancialAccount
            {
                Id = EntityBase.NewId(),
                CompanyId = companyId,
                Name = "Yape/Plin",
                AccountType = FinancialAccountType.BILLETERA_DIGITAL,
                BankOrProviderName = "Yape / Plin",
                CurrencyIso = "PEN",
                InitialBalanceMinor = 0,
                RequiresCashSession = false,
                IsActive = true,
                DisplayOrder = 2
            },
            new FinancialAccount
            {
                Id = EntityBase.NewId(),
                CompanyId = companyId,
                Name = "Banco",
                AccountType = FinancialAccountType.BANCO,
                CurrencyIso = "PEN",
                InitialBalanceMinor = 0,
                RequiresCashSession = false,
                IsActive = true,
                DisplayOrder = 3
            });
    }

    private void AddInitialCashCategories(Guid companyId)
    {
        _db.CashCategories.AddRange(
            new CashCategory
            {
                Id = EntityBase.NewId(),
                CompanyId = companyId,
                Name = "Ventas y cobros",
                MovementType = CashMovementType.INGRESO,
                IsProjectCost = false,
                IsSystem = true,
                IsActive = true
            },
            new CashCategory
            {
                Id = EntityBase.NewId(),
                CompanyId = companyId,
                Name = "Gastos operativos",
                MovementType = CashMovementType.EGRESO,
                IsProjectCost = false,
                IsSystem = true,
                IsActive = true
            });
    }

    private static string? Clean(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private sealed record RucProvider(string Name, string Token);
    private sealed record RegistrationUser(User User, bool IsNew);
}
