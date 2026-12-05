using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Quotes.Application.Common;
using Quotes.Application.Features.Auth;
using Quotes.Application.Features.Clients;
using Quotes.Application.Features.Onboarding;
using Quotes.Domain.Enums;

namespace Quotes.Tests.Integration;

[Collection(SqlServerIntegrationCollection.Name)]
public sealed class Stage7ContractsTests
{
    private readonly ApiTestFactory _factory;

    public Stage7ContractsTests(ApiTestFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task CompanyUsers_AdminCreatesUpdatesAndIsolatesMembershipsByCompany()
    {
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        var (adminBeta, _) = await _factory.CreateAuthenticatedClientAsync("admin@beta.pe");
        var email = $"operator-{Guid.NewGuid():N}@alfa.pe";
        var createResponse = await admin.PostAsJsonAsync(
            "/api/v1/company-users",
            new CreateCompanyUserRequest(email, "Operador Alfa", ApiTestFactory.TestPassword, UserRole.Cotizador),
            JsonDefaults.Options);

        createResponse.StatusCode.Should().Be(HttpStatusCode.Created);
        createResponse.Headers.Location.Should().NotBeNull();
        var created = (await createResponse.Content.ReadFromJsonAsync<CompanyUserDto>(JsonDefaults.Options))!;
        created.Role.Should().Be(UserRole.Cotizador);
        created.IsActive.Should().BeTrue();

        var updateResponse = await admin.PutAsJsonAsync(
            $"/api/v1/company-users/{created.UserId}",
            new UpdateCompanyUserRequest(UserRole.Cajero, true),
            JsonDefaults.Options);
        updateResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var updated = (await updateResponse.Content.ReadFromJsonAsync<CompanyUserDto>(JsonDefaults.Options))!;
        updated.Role.Should().Be(UserRole.Cajero);

        (await adminBeta.GetAsync($"/api/v1/company-users/{created.UserId}"))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);

        var (operatorClient, operatorAuth) = await _factory.CreateAuthenticatedClientAsync(email);
        operatorAuth.User.Role.Should().Be(UserRole.Cajero);
        operatorClient.Dispose();
        admin.Dispose();
        adminBeta.Dispose();
    }

    [Fact]
    public async Task CompanyUsers_NonAdminCannotManageAndAdminCannotRemoveOwnAccess()
    {
        var (reader, _) = await _factory.CreateAuthenticatedClientAsync("lectura@alfa.pe");
        (await reader.GetAsync("/api/v1/company-users")).StatusCode.Should().Be(HttpStatusCode.Forbidden);

        var (admin, session) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        var updateResponse = await admin.PutAsJsonAsync(
            $"/api/v1/company-users/{session.User.Id}",
            new UpdateCompanyUserRequest(UserRole.Cotizador, false),
            JsonDefaults.Options);
        updateResponse.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        reader.Dispose();
        admin.Dispose();
    }

    [Fact]
    public async Task ClientCustomFields_AreReturnedAndInvalidJsonIsRejected()
    {
        var (client, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        var dni = Random.Shared.Next(10_000_000, 99_999_999).ToString();
        var request = new ClientUpsertRequest(
            ClientDocumentType.DNI,
            dni,
            "Cliente con campos",
            null,
            null,
            null,
            null,
            """{"schoolGrade":"5"}""");

        var createResponse = await client.PostAsJsonAsync("/api/v1/clients", request, JsonDefaults.Options);
        createResponse.StatusCode.Should().Be(HttpStatusCode.Created);
        var created = (await createResponse.Content.ReadFromJsonAsync<ClientDto>(JsonDefaults.Options))!;
        created.CustomFieldsJson.Should().Be(request.CustomFieldsJson);

        var invalidResponse = await client.PostAsJsonAsync(
            "/api/v1/clients",
            request with { DocumentNumber = Random.Shared.Next(10_000_000, 99_999_999).ToString(), CustomFieldsJson = "{invalid" },
            JsonDefaults.Options);
        invalidResponse.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var bootstrapResponse = await client.GetAsync("/api/v1/tenant/bootstrap");
        var bootstrap = (await bootstrapResponse.Content.ReadFromJsonAsync<TenantBootstrapResponse>(JsonDefaults.Options))!;
        bootstrap.CustomFieldsSchema.ValueKind.Should().Be(System.Text.Json.JsonValueKind.Object);
        client.Dispose();
    }

    [Fact]
    public async Task DniLookup_UsesConfiguredGenericHttpRequestAndValidatesDocument()
    {
        var (client, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        var response = await client.PostAsync("/api/v1/onboarding/lookup-dni/12345678", content: null);
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var lookup = (await response.Content.ReadFromJsonAsync<DniLookupResponse>(JsonDefaults.Options))!;
        lookup.Dni.Should().Be("12345678");
        lookup.Name.Should().Be("Nombre de prueba");

        (await client.PostAsync("/api/v1/onboarding/lookup-dni/123", content: null))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);
        client.Dispose();
    }

    [Fact]
    public async Task Onboarding_IndustryCatalogIsPublicAndCiiuFieldsArePersisted()
    {
        await using (var scope = _factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<Quotes.Infrastructure.Persistence.AppDbContext>();
            var profile = await db.IndustryProfiles.FirstOrDefaultAsync(
                item => item.Code == IndustryCode.ALIMENTOS.ToString());
            if (profile is null)
            {
                profile = new Quotes.Domain.Entities.Settings.IndustryProfile
                {
                    Code = IndustryCode.ALIMENTOS.ToString()
                };
                db.IndustryProfiles.Add(profile);
            }

            profile.DisplayName = "Alimentos, Restaurantes y Cafés";
            profile.Description = "Restaurantes y cafeterías.";
            profile.DefaultModulesJson = "[\"FOOD_ORDERS\"]";
            profile.LabelsJson = "{\"clientSingular\":\"Comensal\",\"clientPlural\":\"Comensales\"}";
            profile.DefaultTaxAffectation = "GRAVADO";
            profile.DefaultSeriesJson = "[\"B001\",\"F001\"]";
            profile.CustomFieldsSchemaJson = "{}";
            await db.SaveChangesAsync();
        }

        var client = _factory.CreateClient();
        var catalogResponse = await client.GetAsync("/api/v1/onboarding/industries");
        catalogResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var catalog = (await catalogResponse.Content.ReadFromJsonAsync<List<IndustryCatalogResponse>>(JsonDefaults.Options))!;
        var foodProfile = catalog.Should().ContainSingle(item => item.Code == "ALIMENTOS").Subject;
        foodProfile.Name.Should().Be("Alimentos, Restaurantes y Cafés");
        foodProfile.Modules.Should().Contain("FOOD_ORDERS");
        Enum.GetNames<IndustryCode>().Should().BeEquivalentTo(
            "CONSTRUCCION", "SALUD", "EDUCACION", "COMERCIO", "SERVICIOS",
            "ALIMENTOS", "DEPORTE", "SEGURIDAD", "TRANSPORTE", "MANUFACTURA");

        var registration = new RegisterCompanyRequest
        {
            CompanyName = "Restaurante de prueba S.A.C.",
            TradeName = "Restaurante de prueba",
            LegalName = "Restaurante de prueba S.A.C.",
            Ruc = "20100070970",
            IndustryCode = IndustryCode.ALIMENTOS,
            CiiuCode = "5610",
            CiiuDescription = "Actividades de restaurantes",
            Email = $"industry-{Guid.NewGuid():N}@onboarding.pe",
            Password = ApiTestFactory.TestPassword,
            FullName = "Administradora de prueba"
        };
        var registrationResponse = await client.PostAsJsonAsync(
            "/api/v1/onboarding/register-company", registration, JsonDefaults.Options);
        registrationResponse.StatusCode.Should().Be(HttpStatusCode.Created);
        var created = (await registrationResponse.Content.ReadFromJsonAsync<RegisterCompanyResponse>(JsonDefaults.Options))!;

        await using var verifyScope = _factory.Services.CreateAsyncScope();
        var verifyDb = verifyScope.ServiceProvider.GetRequiredService<Quotes.Infrastructure.Persistence.AppDbContext>();
        var company = await verifyDb.Companies.SingleAsync(item => item.Id == created.CompanyId);
        company.IndustryCode.Should().Be(IndustryCode.ALIMENTOS);
        company.CiiuCode.Should().Be("5610");
        company.CiiuDescription.Should().Be("Actividades de restaurantes");
        client.Dispose();
    }
}
