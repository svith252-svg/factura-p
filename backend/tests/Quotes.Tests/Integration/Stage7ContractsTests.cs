using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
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
}
