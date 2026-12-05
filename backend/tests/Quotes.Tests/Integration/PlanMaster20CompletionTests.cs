using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Quotes.Application.Common;
using Quotes.Application.Features.Auth;
using Quotes.Application.Features.Clients;
using Quotes.Application.Features.Media;
using Quotes.Application.Features.Onboarding;
using Quotes.Application.Features.Receipts;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Settings;
using Quotes.Domain.Enums;
using Quotes.Infrastructure.Persistence;

namespace Quotes.Tests.Integration;

[Collection(SqlServerIntegrationCollection.Name)]
public sealed class PlanMaster20CompletionTests
{
    private readonly ApiTestFactory _factory;

    private static readonly IndustryFixture[] NewIndustries =
    [
        new("COMERCIO", "Comercio", "Cliente", "Clientes", "Producto", "Herramientas de comercio", "RETAIL_POS"),
        new("ALIMENTOS", "Alimentos", "Comensal", "Comensales", "Producto", "Herramientas de alimentos", "FOOD_ORDERS"),
        new("DEPORTE", "Deporte", "Socio", "Socios", "Reserva o membresía", "Herramientas de deporte", "SPORTS_BOOKINGS"),
        new("SEGURIDAD", "Seguridad", "Cliente / Contrato", "Clientes", "Servicio de seguridad", "Herramientas de seguridad", "SECURITY_CONTRACTS"),
        new("TRANSPORTE", "Transporte", "Remitente", "Remitentes", "Flete o servicio", "Herramientas de transporte", "TRANSPORT_DISPATCH")
    ];

    public PlanMaster20CompletionTests(ApiTestFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task OnboardingAndBootstrap_ReturnDynamicDataForNewIndustries()
    {
        foreach (var industry in NewIndustries)
        {
            await EnsureIndustryProfileAsync(industry);
            var email = $"plan-master-{industry.Code}-{Guid.NewGuid():N}@example.pe";
            using var anonymous = _factory.CreateClient();
            var registration = new RegisterCompanyRequest
            {
                CompanyName = $"Empresa {industry.Code} {Guid.NewGuid():N}",
                TradeName = $"Negocio {industry.Code}",
                LegalName = $"Empresa {industry.Code} S.A.C.",
                Ruc = "20100070970",
                IndustryCode = Enum.Parse<IndustryCode>(industry.Code),
                Email = email,
                Password = ApiTestFactory.TestPassword,
                FullName = "Administración de prueba"
            };

            var registrationResponse = await anonymous.PostAsJsonAsync(
                "/api/v1/onboarding/register-company", registration, JsonDefaults.Options);
            registrationResponse.StatusCode.Should().Be(HttpStatusCode.Created);

            var (tenant, auth) = await _factory.CreateAuthenticatedClientAsync(email);
            using (tenant)
            {
                auth.User.CompanyId.Should().NotBeEmpty();
                var response = await tenant.GetAsync("/api/v1/tenant/bootstrap");
                response.StatusCode.Should().Be(HttpStatusCode.OK);
                var bootstrap = (await response.Content.ReadFromJsonAsync<TenantBootstrapResponse>(JsonDefaults.Options))!;

                bootstrap.Company.Slug.Should().NotBeNullOrWhiteSpace();
                bootstrap.Company.Ruc.Should().Be(registration.Ruc);
                bootstrap.Company.BrandPrimaryHex.Should().Be("#1F4E79");
                bootstrap.Company.IndustryCode.Should().Be(industry.Code);
                bootstrap.Labels.GetProperty("clientSingular").GetString().Should().Be(industry.ClientSingular);
                bootstrap.Labels.GetProperty("clientPlural").GetString().Should().Be(industry.ClientPlural);
                bootstrap.Labels.GetProperty("itemSingular").GetString().Should().Be(industry.ItemSingular);
                bootstrap.Labels.GetProperty("primaryAction").GetString().Should().NotBeNullOrWhiteSpace();
                bootstrap.Labels.GetProperty("verticalMenuTitle").GetString().Should().Be(industry.VerticalMenuTitle);
                bootstrap.EnabledModules.Should().Contain(industry.ModuleCode);
            }
        }
    }

    [Fact]
    public async Task HealthAndSportsTenants_CannotAccessEachOthersClientsReceiptsOrFiles()
    {
        var healthIndustry = new IndustryFixture(
            "SALUD", "Salud", "Paciente", "Pacientes", "Atención", "Herramientas de salud", "HEALTH_PATIENTS");
        var sportsIndustry = NewIndustries.Single(industry => industry.Code == "DEPORTE");
        await EnsureIndustryProfileAsync(healthIndustry);
        await EnsureIndustryProfileAsync(sportsIndustry);

        var health = await RegisterTenantAsync(healthIndustry);
        var sports = await RegisterTenantAsync(sportsIndustry);
        using (health.Client)
        using (sports.Client)
        {
            var healthClient = await CreateClientAsync(health.Client, "Paciente Salud");
            var sportsClient = await CreateClientAsync(sports.Client, "Socio Deporte");
            var healthReceipt = await EmitReceiptAsync(health.Client, health.CompanyId, healthClient);
            var sportsReceipt = await EmitReceiptAsync(sports.Client, sports.CompanyId, sportsClient);
            var healthFile = await UploadImageAsync(health.Client);
            var sportsFile = await UploadImageAsync(sports.Client);

            (await health.Client.GetAsync($"/api/v1/clients/{healthClient.Id}")).StatusCode.Should().Be(HttpStatusCode.OK);
            (await sports.Client.GetAsync($"/api/v1/clients/{sportsClient.Id}")).StatusCode.Should().Be(HttpStatusCode.OK);
            (await health.Client.GetAsync($"/api/v1/clients/{sportsClient.Id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
            (await sports.Client.GetAsync($"/api/v1/clients/{healthClient.Id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);

            (await health.Client.GetAsync($"/api/v1/receipts/{healthReceipt.Id}")).StatusCode.Should().Be(HttpStatusCode.OK);
            (await sports.Client.GetAsync($"/api/v1/receipts/{sportsReceipt.Id}")).StatusCode.Should().Be(HttpStatusCode.OK);
            (await health.Client.GetAsync($"/api/v1/receipts/{sportsReceipt.Id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
            (await sports.Client.GetAsync($"/api/v1/receipts/{healthReceipt.Id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);

            (await health.Client.GetAsync(healthFile)).StatusCode.Should().Be(HttpStatusCode.OK);
            (await sports.Client.GetAsync(sportsFile)).StatusCode.Should().Be(HttpStatusCode.OK);
            (await health.Client.GetAsync(sportsFile)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await sports.Client.GetAsync(healthFile)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }
    }

    private async Task EnsureIndustryProfileAsync(IndustryFixture industry)
    {
        await using var scope = _factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var profile = await db.IndustryProfiles.FirstOrDefaultAsync(item => item.Code == industry.Code);
        if (profile is null)
        {
            profile = new IndustryProfile { Code = industry.Code };
            db.IndustryProfiles.Add(profile);
        }

        profile.DisplayName = industry.Name;
        profile.Description = $"Perfil de prueba para {industry.Name}.";
        profile.DefaultModulesJson = System.Text.Json.JsonSerializer.Serialize(new[] { industry.ModuleCode });
        profile.LabelsJson = System.Text.Json.JsonSerializer.Serialize(new Dictionary<string, string>
        {
            ["clientSingular"] = industry.ClientSingular,
            ["clientPlural"] = industry.ClientPlural,
            ["itemSingular"] = industry.ItemSingular,
            ["primaryAction"] = "Emitir y cobrar",
            ["verticalMenuTitle"] = industry.VerticalMenuTitle
        });
        profile.DefaultTaxAffectation = TaxAffectation.GRAVADO.ToString();
        profile.DefaultSeriesJson = "[\"B001\",\"F001\"]";
        profile.CustomFieldsSchemaJson = "{\"codigo\":\"Código de prueba\"}";
        await db.SaveChangesAsync();
    }

    private async Task<(HttpClient Client, Guid CompanyId)> RegisterTenantAsync(IndustryFixture industry)
    {
        var email = $"tenant-{industry.Code}-{Guid.NewGuid():N}@example.pe";
        using var anonymous = _factory.CreateClient();
        var registration = new RegisterCompanyRequest
        {
            CompanyName = $"Empresa aislamiento {industry.Code} {Guid.NewGuid():N}",
            TradeName = $"Negocio aislamiento {industry.Code}",
            LegalName = $"Empresa aislamiento {industry.Code} S.A.C.",
            Ruc = "20100070970",
            IndustryCode = Enum.Parse<IndustryCode>(industry.Code),
            Email = email,
            Password = ApiTestFactory.TestPassword,
            FullName = "Administración de aislamiento"
        };
        var response = await anonymous.PostAsJsonAsync(
            "/api/v1/onboarding/register-company", registration, JsonDefaults.Options);
        response.StatusCode.Should().Be(HttpStatusCode.Created);

        var (client, auth) = await _factory.CreateAuthenticatedClientAsync(email);
        return (client, auth.User.CompanyId);
    }

    private static async Task<ClientDto> CreateClientAsync(HttpClient client, string name)
    {
        var response = await client.PostAsJsonAsync(
            "/api/v1/clients",
            new ClientUpsertRequest(ClientDocumentType.SIN_DOCUMENTO, null, name, null, null, null, null),
            JsonDefaults.Options);
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<ClientDto>(JsonDefaults.Options))!;
    }

    private async Task<ReceiptDto> EmitReceiptAsync(HttpClient client, Guid companyId, ClientDto customer)
    {
        Guid accountId;
        await using (var scope = _factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            accountId = await db.FinancialAccounts.IgnoreQueryFilters()
                .Where(account => account.CompanyId == companyId && account.Name == "Banco")
                .Select(account => account.Id)
                .SingleAsync();
        }

        var request = new EmitReceiptRequest(
            null,
            DocumentType.BOLETA,
            null,
            null,
            customer.Id,
            ClientDocumentType.SIN_DOCUMENTO,
            null,
            customer.Name,
            null,
            null,
            null,
            "PEN",
            TaxMode.IMPUESTO_ANADIDO,
            1800,
            PaymentCondition.CONTADO,
            false,
            null,
            false,
            [new ReceiptItemInput(null, null, "Servicio sectorial", "NIU", 1m, 10000, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO)],
            [new ReceiptPaymentInput(accountId, null, PaymentMethod.TRANSFERENCIA, 11800, 11800, null)]);
        var response = await client.PostAsJsonAsync("/api/v1/receipts/emit", request, JsonDefaults.Options);
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<ReceiptDto>(JsonDefaults.Options))!;
    }

    private static async Task<string> UploadImageAsync(HttpClient client)
    {
        byte[] png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D];
        using var form = new MultipartFormDataContent();
        var image = new ByteArrayContent(png);
        image.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        form.Add(image, "file", "sector-test.png");
        form.Add(new StringContent("vouchers"), "folder");
        var response = await client.PostAsync("/api/v1/media/upload", form);
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var result = (await response.Content.ReadFromJsonAsync<MediaUploadResponse>(JsonDefaults.Options))!;
        return result.Url;
    }

    private sealed record IndustryFixture(
        string Code,
        string Name,
        string ClientSingular,
        string ClientPlural,
        string ItemSingular,
        string VerticalMenuTitle,
        string ModuleCode);
}
