using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Quotes.Application.Common;
using Quotes.Application.Features.Auth;
using Quotes.Application.Features.Catalog;
using Quotes.Application.Features.Clients;
using Quotes.Application.Features.Settings;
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
}
