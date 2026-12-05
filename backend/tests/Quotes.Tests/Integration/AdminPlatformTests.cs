using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Quotes.Application.Common;
using Quotes.Application.Features.Auth;
using Quotes.Application.Features.AdminPlatform;
using Quotes.Domain.Enums;

namespace Quotes.Tests.Integration;

[Collection(SqlServerIntegrationCollection.Name)]
public sealed class AdminPlatformTests
{
    private readonly ApiTestFactory _factory;

    public AdminPlatformTests(ApiTestFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task AdminPlatform_LoginDevuelveRolDePlataformaSeparadoDelRolDeEmpresa()
    {
        var client = _factory.CreateClient();
        var response = await client.PostAsJsonAsync(
            "/api/v1/auth/login",
            new LoginRequest("platform@alfa.pe", ApiTestFactory.TestPassword, null, Guid.NewGuid()),
            JsonDefaults.Options);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var auth = (await response.Content.ReadFromJsonAsync<AuthResponse>(JsonDefaults.Options))!;
        auth.User.Role.Should().Be(UserRole.Admin);
        auth.User.PlatformRole.Should().Be(nameof(PlatformRole.PlatformAdmin));
        auth.User.IsSuperAdmin.Should().BeTrue();
    }

    [Fact]
    public async Task AdminPlatform_SuperAdminGestionaEmpresasYModulos_YUsuarioNormalNoPuede()
    {
        var (businessAdmin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        (await businessAdmin.GetAsync("/api/v1/admin/companies")).StatusCode.Should().Be(HttpStatusCode.Forbidden);

        var (superAdmin, _) = await _factory.CreateAuthenticatedClientAsync("platform@alfa.pe");
        var listResponse = await superAdmin.GetAsync("/api/v1/admin/companies?page=1&pageSize=1");
        listResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var page = (await listResponse.Content.ReadFromJsonAsync<AdminCompanyPage>(JsonDefaults.Options))!;
        page.Items.Should().ContainSingle();
        page.TotalCount.Should().BeGreaterThanOrEqualTo(2);
        page.TotalPages.Should().Be(page.TotalCount);

        var createResponse = await superAdmin.PostAsJsonAsync(
            "/api/v1/admin/companies",
            new CreatePlatformCompanyRequest("Empresa Plataforma", IndustryCode.SALUD, "growth"),
            JsonDefaults.Options);
        createResponse.StatusCode.Should().Be(HttpStatusCode.Created);
        var created = (await createResponse.Content.ReadFromJsonAsync<AdminCompanyDto>(JsonDefaults.Options))!;
        created.PlanCode.Should().Be("GROWTH");
        created.IndustryCode.Should().Be(IndustryCode.SALUD);

        var updateResponse = await superAdmin.PatchAsJsonAsync(
            $"/api/v1/admin/companies/{created.Id:D}",
            new UpdatePlatformCompanyRequest(false, IndustryCode.EDUCACION, "enterprise"),
            JsonDefaults.Options);
        updateResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var updated = (await updateResponse.Content.ReadFromJsonAsync<AdminCompanyDto>(JsonDefaults.Options))!;
        updated.Status.Should().Be(CompanyStatus.SUSPENDIDA);
        updated.PlanCode.Should().Be("ENTERPRISE");
        updated.IndustryCode.Should().Be(IndustryCode.EDUCACION);

        var modulesResponse = await superAdmin.PutAsJsonAsync(
            $"/api/v1/admin/companies/{created.Id:D}/modules",
            new UpdateCompanyModulesRequest(
            [
                new CompanyModuleToggle("quotes", true),
                new CompanyModuleToggle("reports", false)
            ]),
            JsonDefaults.Options);
        modulesResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var modules = await modulesResponse.Content.ReadFromJsonAsync<List<CompanyModuleAdminDto>>(JsonDefaults.Options);
        modules.Should().Contain(module => module.ModuleCode == "quotes" && module.IsEnabled);
        modules.Should().Contain(module => module.ModuleCode == "reports" && !module.IsEnabled);
    }
}
