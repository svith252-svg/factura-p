using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Quotes.Application.Common;
using Quotes.Application.Features.Auth;
using Quotes.Application.Features.Catalog;
using Quotes.Application.Features.Clients;
using Quotes.Application.Features.Onboarding;
using Quotes.Application.Features.Settings;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Auth;
using Quotes.Domain.Enums;

namespace Quotes.Tests.Integration;

[Collection(SqlServerIntegrationCollection.Name)]
public sealed class AuthAndRbacTests
{
    private readonly ApiTestFactory _factory;

    public AuthAndRbacTests(ApiTestFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task Auth_LoginRefreshYDeteccionDeReutilizacion_DebeFuncionar()
    {
        var client = _factory.CreateClient();
        var deviceId = Guid.NewGuid();

        // Login correcto
        var loginResp = await client.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("admin@alfa.pe", ApiTestFactory.TestPassword, null, deviceId), JsonDefaults.Options);
        loginResp.StatusCode.Should().Be(HttpStatusCode.OK);
        var auth1 = (await loginResp.Content.ReadFromJsonAsync<AuthResponse>(JsonDefaults.Options))!;
        auth1.AccessToken.Should().NotBeNullOrWhiteSpace();
        auth1.RefreshToken.Should().NotBeNullOrWhiteSpace();
        auth1.User.Role.Should().Be(UserRole.Admin);
        auth1.User.PlatformRole.Should().Be(nameof(PlatformRole.None));
        auth1.User.IsSuperAdmin.Should().BeFalse();
        auth1.User.Companies.Should().ContainSingle();
        auth1.User.Companies[0].CompanyId.Should().Be(ApiTestFactory.CompanyAId);
        auth1.User.Companies[0].Slug.Should().Be("empresa-alfa");
        auth1.User.Companies[0].Ruc.Should().Be("20100070970");
        auth1.User.Companies[0].IndustryCode.Should().Be(nameof(IndustryCode.CONSTRUCCION));

        // Refresh rotatorio valido
        var refreshResp = await client.PostAsJsonAsync("/api/v1/auth/refresh",
            new RefreshRequest(auth1.RefreshToken, deviceId), JsonDefaults.Options);
        refreshResp.StatusCode.Should().Be(HttpStatusCode.OK);
        var auth2 = (await refreshResp.Content.ReadFromJsonAsync<AuthResponse>(JsonDefaults.Options))!;
        auth2.RefreshToken.Should().NotBe(auth1.RefreshToken);

        // Reutilizacion del token ya rotado: debe rechazar y revocar sesiones activas
        var reuseResp = await client.PostAsJsonAsync("/api/v1/auth/refresh",
            new RefreshRequest(auth1.RefreshToken, deviceId), JsonDefaults.Options);
        reuseResp.StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        // El segundo refresh token tambien quedo revocado por seguridad
        var afterReuseResp = await client.PostAsJsonAsync("/api/v1/auth/refresh",
            new RefreshRequest(auth2.RefreshToken, deviceId), JsonDefaults.Options);
        afterReuseResp.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Auth_LoginConVariasMembresiasSinPredeterminada_EligePrimeraYDevuelveTodas()
    {
        await using (var scope = _factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<Quotes.Infrastructure.Persistence.AppDbContext>();
            var admin = await db.Users.IgnoreQueryFilters().SingleAsync(u => u.Email == "admin@alfa.pe");
            var userId = EntityBase.NewId();
            db.Users.Add(new User
            {
                Id = userId,
                CompanyId = ApiTestFactory.CompanyBId,
                DefaultCompanyId = null,
                Email = "sin-default@alfa.pe",
                PasswordHash = admin.PasswordHash,
                FullName = "Usuario sin empresa predeterminada",
                Role = UserRole.Admin,
                IsActive = true
            });
            db.CompanyMemberships.AddRange(
                new CompanyMembership
                {
                    Id = EntityBase.NewId(),
                    UserId = userId,
                    CompanyId = ApiTestFactory.CompanyAId,
                    Role = UserRole.Admin,
                    IsDefault = false,
                    IsActive = true
                },
                new CompanyMembership
                {
                    Id = EntityBase.NewId(),
                    UserId = userId,
                    CompanyId = ApiTestFactory.CompanyBId,
                    Role = UserRole.Cajero,
                    IsDefault = false,
                    IsActive = true
                });
            await db.SaveChangesAsync();
        }

        var client = _factory.CreateClient();
        var response = await client.PostAsJsonAsync(
            "/api/v1/auth/login",
            new LoginRequest("sin-default@alfa.pe", ApiTestFactory.TestPassword, null, Guid.NewGuid()),
            JsonDefaults.Options);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var auth = (await response.Content.ReadFromJsonAsync<AuthResponse>(JsonDefaults.Options))!;
        auth.User.CompanyId.Should().Be(ApiTestFactory.CompanyAId);
        auth.User.Companies.Should().HaveCount(2);
        auth.User.Companies.Should().Contain(m => m.CompanyId == ApiTestFactory.CompanyAId && m.IsDefault);
        auth.User.Companies.Should().Contain(m => m.CompanyId == ApiTestFactory.CompanyBId && !m.IsDefault);
    }

    [Fact]
    public async Task Auth_LoginConUsuariosDuplicadosLegacy_EligeElDefaultDeterminista()
    {
        await using (var scope = _factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<Quotes.Infrastructure.Persistence.AppDbContext>();
            var admin = await db.Users.IgnoreQueryFilters().SingleAsync(u => u.Email == "admin@alfa.pe");
            var legacyCompanyAUserId = Guid.Parse("01941111-0000-7000-8000-000000000101");
            var legacyCompanyBUserId = Guid.Parse("01942222-0000-7000-8000-000000000102");
            var legacyUsers = new[]
            {
                new User
                {
                    Id = legacyCompanyAUserId,
                    CompanyId = ApiTestFactory.CompanyAId,
                    DefaultCompanyId = ApiTestFactory.CompanyAId,
                    Email = "legacy-duplicate@alfa.pe",
                    PasswordHash = admin.PasswordHash,
                    FullName = "Cuenta antigua Alfa",
                    Role = UserRole.Admin,
                    IsActive = true
                },
                new User
                {
                    Id = legacyCompanyBUserId,
                    CompanyId = ApiTestFactory.CompanyBId,
                    DefaultCompanyId = ApiTestFactory.CompanyBId,
                    Email = "legacy-duplicate@alfa.pe",
                    PasswordHash = admin.PasswordHash,
                    FullName = "Cuenta antigua Beta",
                    Role = UserRole.Admin,
                    IsActive = true
                }
            };
            db.Users.AddRange(legacyUsers);
            db.CompanyMemberships.AddRange(legacyUsers.Select(user => new CompanyMembership
            {
                Id = EntityBase.NewId(),
                UserId = user.Id,
                CompanyId = user.CompanyId,
                Role = user.Role,
                IsDefault = true,
                IsActive = true
            }));
            await db.SaveChangesAsync();
        }

        var client = _factory.CreateClient();
        var response = await client.PostAsJsonAsync(
            "/api/v1/auth/login",
            new LoginRequest("legacy-duplicate@alfa.pe", ApiTestFactory.TestPassword, null, Guid.NewGuid()),
            JsonDefaults.Options);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var auth = (await response.Content.ReadFromJsonAsync<AuthResponse>(JsonDefaults.Options))!;
        auth.User.CompanyId.Should().Be(ApiTestFactory.CompanyAId);
        auth.User.Companies.Should().ContainSingle();
    }

    [Fact]
    public async Task Auth_LogoutRevocaRefreshTokenEnBackend()
    {
        var client = _factory.CreateClient();
        var login = await client.PostAsJsonAsync(
            "/api/v1/auth/login",
            new LoginRequest("admin@alfa.pe", ApiTestFactory.TestPassword, null, Guid.NewGuid()),
            JsonDefaults.Options);
        login.EnsureSuccessStatusCode();
        var auth = (await login.Content.ReadFromJsonAsync<AuthResponse>(JsonDefaults.Options))!;
        client.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue(
            "Bearer", auth.AccessToken);

        var logout = await client.PostAsJsonAsync(
            "/api/v1/auth/logout",
            new LogoutRequest(auth.RefreshToken),
            JsonDefaults.Options);
        logout.StatusCode.Should().Be(HttpStatusCode.NoContent);

        var refresh = await client.PostAsJsonAsync(
            "/api/v1/auth/refresh",
            new RefreshRequest(auth.RefreshToken, null),
            JsonDefaults.Options);
        refresh.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Rbac_YMuntitenant_DebeAplicarPermisosYAislamientoPorEmpresa()
    {
        var (cotizador, _) = await _factory.CreateAuthenticatedClientAsync("cotizador@alfa.pe");
        var (lectura, _) = await _factory.CreateAuthenticatedClientAsync("lectura@alfa.pe");
        var (adminBeta, _) = await _factory.CreateAuthenticatedClientAsync("admin@beta.pe");

        // Cotizador puede crear cliente
        var clientReq = new ClientUpsertRequest(ClientDocumentType.DNI, "45678912", "Cliente Alfa Prueba", "987654321", null, null, null);
        var createClientResp = await cotizador.PostAsJsonAsync("/api/v1/clients", clientReq, JsonDefaults.Options);
        createClientResp.StatusCode.Should().Be(HttpStatusCode.Created);
        var createdClient = (await createClientResp.Content.ReadFromJsonAsync<ClientDto>(JsonDefaults.Options))!;

        // Cotizador NO puede modificar perfil de negocio ni crear productos
        var prodReq = new ProductUpsertRequest(null, "P-01", "Cemento", null, "bls", 2500, 3200, TaxAffectation.GRAVADO, 0, null, null, true);
        (await cotizador.PostAsJsonAsync("/api/v1/products", prodReq, JsonDefaults.Options)).StatusCode.Should().Be(HttpStatusCode.Forbidden);

        var bpReq = new BusinessProfileUpdateRequest("X", "X S.A.C.", "RUC", "20100070970", null, null, null, null, null, null, null, null, null, null, "#1F4E79", "PE", "PEN", TaxMode.IMPUESTO_ANADIDO, 1800, 70000, null, 80);
        (await cotizador.PutAsJsonAsync("/api/v1/settings/business-profile", bpReq, JsonDefaults.Options)).StatusCode.Should().Be(HttpStatusCode.Forbidden);

        // Lectura NO puede crear cliente
        (await lectura.PostAsJsonAsync("/api/v1/clients", clientReq with { DocumentNumber = "45678913" }, JsonDefaults.Options))
            .StatusCode.Should().Be(HttpStatusCode.Forbidden);

        // Empresa Beta NO ve el cliente de Empresa Alfa
        (await adminBeta.GetAsync($"/api/v1/clients/{createdClient.Id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Onboarding_RegisterCompany_CreaEmpresaYDatosInicialesEnUnaTransaccion()
    {
        var client = _factory.CreateClient();
        var request = new RegisterCompanyRequest
        {
            CompanyName = "Empresa de prueba S.A.C.",
            TradeName = "Prueba",
            LegalName = "Empresa de prueba S.A.C.",
            Ruc = "20100070970",
            IndustryCode = IndustryCode.CONSTRUCCION,
            Email = "owner@onboarding.pe",
            Password = ApiTestFactory.TestPassword,
            FullName = "Admin de prueba",
            Phone = "999111222",
            Address = "Lima"
        };

        var response = await client.PostAsJsonAsync(
            "/api/v1/onboarding/register-company", request, JsonDefaults.Options);
        response.StatusCode.Should().Be(HttpStatusCode.Created);
        response.Headers.Location.Should().NotBeNull();
        var created = (await response.Content.ReadFromJsonAsync<RegisterCompanyResponse>(JsonDefaults.Options))!;

        await using var scope = _factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<Quotes.Infrastructure.Persistence.AppDbContext>();
        var company = await db.Companies.SingleAsync(c => c.Id == created.CompanyId);
        var profile = await db.BusinessProfiles.IgnoreQueryFilters()
            .SingleAsync(p => p.CompanyId == created.CompanyId);
        var membership = await db.CompanyMemberships.SingleAsync(
            m => m.UserId == created.UserId && m.CompanyId == created.CompanyId);
        var series = await db.DocumentSeries.IgnoreQueryFilters()
            .Where(s => s.CompanyId == created.CompanyId)
            .Select(s => s.SeriesCode)
            .ToListAsync();
        var accounts = await db.FinancialAccounts.IgnoreQueryFilters()
            .Where(a => a.CompanyId == created.CompanyId)
            .ToListAsync();
        var modules = await db.CompanyModules.IgnoreQueryFilters()
            .Where(m => m.CompanyId == created.CompanyId)
            .ToListAsync();

        company.OnboardingCompleted.Should().BeTrue();
        company.Slug.Should().NotBeNullOrWhiteSpace();
        company.IndustryCode.Should().Be(IndustryCode.CONSTRUCCION);
        profile.DefaultTaxAffectation.Should().Be(TaxAffectation.GRAVADO);
        membership.Role.Should().Be(UserRole.Admin);
        membership.IsDefault.Should().BeTrue();
        series.Should().BeEquivalentTo(new[] { "F001", "B001", "FC01", "BC01" });
        accounts.Select(a => a.Name).Should().BeEquivalentTo(new[] { "Efectivo", "Yape/Plin", "Banco" });
        modules.Select(module => module.ModuleCode).Should().BeEquivalentTo("CONSTRUCTION_QUOTES");

        (await client.PostAsJsonAsync(
            "/api/v1/onboarding/register-company",
            request with { CompanyName = "Registro no autenticado", Email = "owner@onboarding.pe" },
            JsonDefaults.Options)).StatusCode.Should().Be(HttpStatusCode.Conflict);

        var (authenticated, auth) = await _factory.CreateAuthenticatedClientAsync("owner@onboarding.pe");
        auth.User.CompanyId.Should().Be(created.CompanyId);
        auth.User.Role.Should().Be(UserRole.Admin);
        var secondCompanyResponse = await authenticated.PostAsJsonAsync(
            "/api/v1/onboarding/register-company",
            request with
            {
                CompanyName = "Segunda empresa de prueba",
                Email = "owner@onboarding.pe",
                Password = null,
                FullName = null
            },
            JsonDefaults.Options);
        secondCompanyResponse.StatusCode.Should().Be(HttpStatusCode.Created);
        var secondCompany = (await secondCompanyResponse.Content.ReadFromJsonAsync<RegisterCompanyResponse>(JsonDefaults.Options))!;
        await using var verifyScope = _factory.Services.CreateAsyncScope();
        var verifyDb = verifyScope.ServiceProvider.GetRequiredService<Quotes.Infrastructure.Persistence.AppDbContext>();
        var memberships = await verifyDb.CompanyMemberships
            .Where(m => m.UserId == created.UserId)
            .ToListAsync();
        memberships.Should().HaveCount(2);
        memberships.Single(m => m.CompanyId == created.CompanyId).IsDefault.Should().BeTrue();
        memberships.Single(m => m.CompanyId == secondCompany.CompanyId).IsDefault.Should().BeFalse();
        authenticated.Dispose();
    }

    [Fact]
    public async Task Auth_SwitchCompany_UsaMembershipYPersisteLaEmpresaPredeterminada()
    {
        await using (var scope = _factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<Quotes.Infrastructure.Persistence.AppDbContext>();
            var admin = await db.Users.IgnoreQueryFilters().SingleAsync(u => u.Email == "admin@alfa.pe");
            var switchUserId = EntityBase.NewId();
            db.Users.Add(new User
            {
                Id = switchUserId,
                CompanyId = ApiTestFactory.CompanyAId,
                DefaultCompanyId = ApiTestFactory.CompanyAId,
                Email = "switch@alfa.pe",
                PasswordHash = admin.PasswordHash,
                FullName = "Usuario de cambio",
                Role = UserRole.Admin,
                IsActive = true
            });
            db.CompanyMemberships.Add(new CompanyMembership
            {
                Id = EntityBase.NewId(),
                UserId = switchUserId,
                CompanyId = ApiTestFactory.CompanyAId,
                Role = UserRole.Admin,
                IsDefault = true,
                IsActive = true
            });
            db.CompanyMemberships.Add(new CompanyMembership
            {
                Id = EntityBase.NewId(),
                UserId = switchUserId,
                CompanyId = ApiTestFactory.CompanyBId,
                Role = UserRole.Cajero,
                IsDefault = false,
                IsActive = true
            });
            await db.SaveChangesAsync();
        }
        var (client, _) = await _factory.CreateAuthenticatedClientAsync("switch@alfa.pe");

        (await client.PostAsJsonAsync(
            "/api/v1/auth/switch-company",
            new SwitchCompanyRequest(Guid.NewGuid()),
            JsonDefaults.Options)).StatusCode.Should().Be(HttpStatusCode.Forbidden);

        var response = await client.PostAsJsonAsync(
            "/api/v1/auth/switch-company",
            new SwitchCompanyRequest(ApiTestFactory.CompanyBId),
            JsonDefaults.Options);
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var switched = (await response.Content.ReadFromJsonAsync<AuthResponse>(JsonDefaults.Options))!;
        switched.User.CompanyId.Should().Be(ApiTestFactory.CompanyBId);
        switched.User.CompanyName.Should().Be("Empresa Beta S.A.C.");
        switched.User.Role.Should().Be(UserRole.Cajero);
        switched.User.Companies.Should().HaveCount(2);
        switched.User.Companies.Single(m => m.CompanyId == ApiTestFactory.CompanyBId).IsDefault.Should().BeTrue();

        var refreshedResponse = await client.PostAsJsonAsync(
            "/api/v1/auth/refresh",
            new RefreshRequest(switched.RefreshToken, null),
            JsonDefaults.Options);
        refreshedResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var refreshed = (await refreshedResponse.Content.ReadFromJsonAsync<AuthResponse>(JsonDefaults.Options))!;
        refreshed.User.CompanyId.Should().Be(ApiTestFactory.CompanyBId);
        refreshed.User.Role.Should().Be(UserRole.Cajero);
    }

    [Fact]
    public async Task TenantBootstrap_DevuelveContextoFiscalModulosYRutasDeAlertasDeLaEmpresaActiva()
    {
        var (client, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");

        var response = await client.GetAsync("/api/v1/tenant/bootstrap");
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var bootstrap = (await response.Content.ReadFromJsonAsync<TenantBootstrapResponse>(JsonDefaults.Options))!;

        bootstrap.Company.CompanyId.Should().Be(ApiTestFactory.CompanyAId);
        bootstrap.Company.Id.Should().Be(ApiTestFactory.CompanyAId);
        bootstrap.Company.Slug.Should().Be("empresa-alfa");
        bootstrap.Company.Ruc.Should().Be("20100070970");
        bootstrap.Company.BrandPrimaryHex.Should().Be("#1F4E79");
        bootstrap.Company.LogoUrl.Should().Be("https://cdn.example.test/alfa.svg");
        bootstrap.Company.SunatEnvironment.Should().Be(nameof(SunatEnvironment.BETA));
        bootstrap.Company.IndustryCode.Should().Be(nameof(IndustryCode.CONSTRUCCION));
        bootstrap.Role.Should().Be(nameof(UserRole.Admin));
        bootstrap.PlatformRole.Should().Be(nameof(PlatformRole.None));
        bootstrap.IsSuperAdmin.Should().BeFalse();
        bootstrap.AvailableCompaniesCount.Should().Be(1);
        bootstrap.EnabledModules.Should().BeEquivalentTo(new[] { "quotes" });
        bootstrap.Labels.GetProperty("project").GetString().Should().Be("obra");
        bootstrap.Labels.GetProperty("clientSingular").GetString().Should().Be("Cliente");
        bootstrap.Labels.GetProperty("clientPlural").GetString().Should().Be("Clientes");
        bootstrap.Labels.GetProperty("itemSingular").GetString().Should().Be("Servicio o material");
        bootstrap.Labels.GetProperty("primaryAction").GetString().Should().Be("Emitir y cobrar");
        bootstrap.Labels.GetProperty("verticalMenuTitle").GetString().Should().Be("Herramientas de obra");
        bootstrap.Defaults.BoletaSeries.Should().Be("B001");
        bootstrap.Defaults.FacturaSeries.Should().Be("F001");
        bootstrap.Defaults.SunatEnvironment.Should().Be(nameof(SunatEnvironment.BETA));
        bootstrap.Alerts.Should().ContainSingle(a => a.Title == "Alerta de prueba");
    }
}
