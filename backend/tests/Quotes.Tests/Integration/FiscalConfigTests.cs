using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Application.Features.FiscalConfig;
using Quotes.Domain.Common;
using Quotes.Domain.Enums;
using Quotes.Infrastructure.Billing.Sunat;
using Quotes.Infrastructure.Persistence;

namespace Quotes.Tests.Integration;

[Collection(SqlServerIntegrationCollection.Name)]
public sealed class FiscalConfigTests
{
    private readonly ApiTestFactory _factory;

    public FiscalConfigTests(ApiTestFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task FiscalConfig_CifraCredencialesYNoLasExponeEnLaRespuesta()
    {
        var (client, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        var invalidProviderResponse = await client.PutAsJsonAsync(
            "/api/v1/fiscal/config",
            new UpdateFiscalConfigRequest("MODDATOS", "SolSecret!123", SunatEnvironment.BETA, "UNKNOWN", "150101"),
            JsonDefaults.Options);
        invalidProviderResponse.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var invalidUbigeoResponse = await client.PutAsJsonAsync(
            "/api/v1/fiscal/config",
            new UpdateFiscalConfigRequest("MODDATOS", "SolSecret!123", SunatEnvironment.BETA, "SUNAT_DIRECT", "123"),
            JsonDefaults.Options);
        invalidUbigeoResponse.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var update = new UpdateFiscalConfigRequest(
            "MODDATOS",
            "SolSecret!123",
            SunatEnvironment.BETA,
            "SUNAT_DIRECT",
            "150101");

        var updateResponse = await client.PutAsJsonAsync("/api/v1/fiscal/config", update, JsonDefaults.Options);
        updateResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var response = (await updateResponse.Content.ReadFromJsonAsync<FiscalConfigResponse>(JsonDefaults.Options))!;
        response.HasSolUser.Should().BeTrue();
        response.HasSolPassword.Should().BeTrue();
        response.Ubigeo.Should().Be("150101");

        var responseJson = await updateResponse.Content.ReadAsStringAsync();
        responseJson.Should().NotContain("MODDATOS");
        responseJson.Should().NotContain("SolSecret!123");
        using (var json = JsonDocument.Parse(responseJson))
        {
            json.RootElement.TryGetProperty("solPassword", out _).Should().BeFalse();
            json.RootElement.TryGetProperty("solUser", out _).Should().BeFalse();
            json.RootElement.TryGetProperty("pfxBlobEncrypted", out _).Should().BeFalse();
        }

        await using var scope = _factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var config = await db.CompanyFiscalConfigs.IgnoreQueryFilters().SingleAsync();
        config.SolUserEncrypted.Should().NotBe("MODDATOS");
        config.SolPasswordEncrypted.Should().NotBe("SolSecret!123");
        scope.ServiceProvider.GetRequiredService<ISecretProtector>()
            .Unprotect("sol-password", config.SolPasswordEncrypted!)
            .Should().Be("SolSecret!123");

        var getResponse = await client.GetAsync("/api/v1/fiscal/config");
        getResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var fetched = (await getResponse.Content.ReadFromJsonAsync<FiscalConfigResponse>(JsonDefaults.Options))!;
        fetched.HasSolUser.Should().BeTrue();
        fetched.HasSolPassword.Should().BeTrue();
        fetched.Should().BeEquivalentTo(response);

        var (otherCompanyClient, _) = await _factory.CreateAuthenticatedClientAsync("admin@beta.pe");
        var otherCompanyResponse = await otherCompanyClient.GetAsync("/api/v1/fiscal/config");
        otherCompanyResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var otherCompanyConfig = (await otherCompanyResponse.Content.ReadFromJsonAsync<FiscalConfigResponse>(JsonDefaults.Options))!;
        otherCompanyConfig.HasSolUser.Should().BeFalse();
        otherCompanyConfig.HasSolPassword.Should().BeFalse();
        otherCompanyConfig.HasCertificate.Should().BeFalse();
        otherCompanyConfig.Ubigeo.Should().BeNull();
    }

    [Fact]
    public async Task FiscalCertificate_StoresEncryptedPfxAndRejectsInvalidPasswordOrExpiredCertificate()
    {
        var (client, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        const string password = "PfxSecret!123";
        var pfxBytes = CreateCertificatePfx(password, DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddYears(1));

        var uploadResponse = await UploadCertificateAsync(client, "empresa.pfx", pfxBytes, password);
        uploadResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var response = (await uploadResponse.Content.ReadFromJsonAsync<FiscalConfigResponse>(JsonDefaults.Options))!;
        response.HasCertificate.Should().BeTrue();
        response.CertificateSubject.Should().Contain("CN=Empresa Prueba");
        response.CertificateExpiresAtUtc.Should().BeAfter(DateTimeOffset.UtcNow);

        await using (var scope = _factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var config = await db.CompanyFiscalConfigs.IgnoreQueryFilters().SingleAsync();
            config.PfxBlobEncrypted.Should().NotBe(Convert.ToBase64String(pfxBytes));
            config.PfxPasswordEncrypted.Should().NotBe(password);
            scope.ServiceProvider.GetRequiredService<ISecretProtector>()
                .Unprotect("pfx-password", config.PfxPasswordEncrypted!)
                .Should().Be(password);
        }

        var invalidPasswordResponse = await UploadCertificateAsync(client, "empresa.pfx", pfxBytes, "incorrecta");
        invalidPasswordResponse.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var expiredPfx = CreateCertificatePfx(password, DateTimeOffset.UtcNow.AddDays(-10), DateTimeOffset.UtcNow.AddDays(-1));
        var expiredResponse = await UploadCertificateAsync(client, "empresa.pfx", expiredPfx, password);
        expiredResponse.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var invalidExtensionResponse = await UploadCertificateAsync(client, "empresa.cer", pfxBytes, password);
        invalidExtensionResponse.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task FiscalConfig_RequireAdminForUpdates()
    {
        var (client, _) = await _factory.CreateAuthenticatedClientAsync("cotizador@alfa.pe");
        var updateResponse = await client.PutAsJsonAsync(
            "/api/v1/fiscal/config",
            new UpdateFiscalConfigRequest("MODDATOS", "SolSecret!123", SunatEnvironment.BETA, "SUNAT_DIRECT", null),
            JsonDefaults.Options);
        updateResponse.StatusCode.Should().Be(HttpStatusCode.Forbidden);

        var certificateResponse = await UploadCertificateAsync(client, "empresa.pfx", [1, 2, 3], "password");
        certificateResponse.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task CertificateExpirationJob_CreatesThresholdAlertsWithoutDuplicates()
    {
        await using (var scope = _factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var config = await db.CompanyFiscalConfigs.IgnoreQueryFilters()
                .FirstOrDefaultAsync(item => item.CompanyId == ApiTestFactory.CompanyAId);
            if (config is null)
            {
                config = new Quotes.Domain.Entities.Billing.CompanyFiscalConfig
                {
                    Id = EntityBase.NewId(),
                    CompanyId = ApiTestFactory.CompanyAId,
                    Ruc = "20100070970"
                };
                db.CompanyFiscalConfigs.Add(config);
            }

            config.CertificateExpiresAtUtc = DateTime.UtcNow.AddDays(6);
            await db.SaveChangesAsync();
        }

        var services = _factory.Services;
        var job = new CertificateExpirationJob(
            services.GetRequiredService<IServiceScopeFactory>(),
            services.GetRequiredService<IDateTimeProvider>(),
            services.GetRequiredService<Microsoft.Extensions.Logging.ILogger<CertificateExpirationJob>>());
        await job.StartAsync(CancellationToken.None);
        await Task.Delay(1500);
        job.ExecuteTask!.IsFaulted.Should().BeFalse();
        await job.StopAsync(CancellationToken.None);

        await using var verifyScope = services.CreateAsyncScope();
        var verifyDb = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var alerts = await verifyDb.SystemAlerts.IgnoreQueryFilters()
            .Where(alert => alert.CompanyId == ApiTestFactory.CompanyAId
                && alert.AlertType.StartsWith("PFX_EXPIRING_"))
            .Select(alert => alert.AlertType)
            .ToListAsync();
        alerts.Should().BeEquivalentTo(["PFX_EXPIRING_30D", "PFX_EXPIRING_15D", "PFX_EXPIRING_7D"]);
    }

    private static async Task<HttpResponseMessage> UploadCertificateAsync(
        HttpClient client,
        string fileName,
        byte[] bytes,
        string password)
    {
        using var form = new MultipartFormDataContent();
        using var file = new ByteArrayContent(bytes);
        file.Headers.ContentType = new MediaTypeHeaderValue("application/x-pkcs12");
        form.Add(file, "file", fileName);
        form.Add(new StringContent(password), "password");
        return await client.PostAsync("/api/v1/fiscal/certificate", form);
    }

    private static byte[] CreateCertificatePfx(
        string password,
        DateTimeOffset notBefore,
        DateTimeOffset notAfter)
    {
        using var key = RSA.Create(2048);
        var request = new CertificateRequest("CN=Empresa Prueba", key, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        using var certificate = request.CreateSelfSigned(notBefore, notAfter);
        return certificate.Export(X509ContentType.Pfx, password);
    }
}
