using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Application.Features.Auth;
using Quotes.Application.Features.Onboarding;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Auth;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Entities.CashFlow;
using Quotes.Domain.Entities.Settings;
using Quotes.Domain.Enums;
using Quotes.Infrastructure.Persistence;

namespace Quotes.Tests.Integration;

[CollectionDefinition(Name)]
public sealed class SqlServerIntegrationCollection : ICollectionFixture<ApiTestFactory>
{
    public const string Name = "SqlServerIntegration";
}

public sealed class ApiTestFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private const string TestConnectionString =
        "Server=.\\SQLEXPRESS;Database=QuotesSystemDb_Tests;Trusted_Connection=True;TrustServerCertificate=True;";
    private readonly string _privateStorageRoot =
        Path.Combine(Path.GetTempPath(), $"QuotesSystem.Tests.PrivateFiles.{Guid.NewGuid():N}");
    private readonly TestEmailSender _emailSender = new();
    private readonly WebhookHttpProbe _webhookHttpProbe = new();

    public static readonly Guid CompanyAId = Guid.Parse("01941111-0000-7000-8000-000000000001");
    public static readonly Guid CompanyBId = Guid.Parse("01942222-0000-7000-8000-000000000002");
    public static readonly Guid CajaChicaPenId = Guid.Parse("01943333-0000-7000-8000-000000000001");
    public static readonly Guid BancoPenId = Guid.Parse("01943333-0000-7000-8000-000000000002");
    public static readonly Guid BancoUsdId = Guid.Parse("01943333-0000-7000-8000-000000000003");
    public static readonly Guid IngresoCobroCatId = Guid.Parse("01944444-0000-7000-8000-000000000001");
    public static readonly Guid EgresoObraCatId = Guid.Parse("01944444-0000-7000-8000-000000000002");
    public static readonly Guid DevolucionCatId = Guid.Parse("01944444-0000-7000-8000-000000000003");
    public const string TestPassword = "TestPassword123!";
    public const string PaymentWebhookTestSecret = "test-only-payment-webhook-secret";
    public TestEmailSender EmailSender => _emailSender;
    public WebhookHttpProbe WebhookProbe => _webhookHttpProbe;

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("ConnectionStrings:DefaultConnection", TestConnectionString);
        builder.UseSetting("Jwt:Issuer", "QuotesSystemTests");
        builder.UseSetting("Jwt:Audience", "QuotesMobileTests");
        builder.UseSetting("Jwt:SigningKey", "TestOnly_SigningKey_WithMoreThan32Characters_2026!");
        builder.UseSetting("Jwt:AccessTokenMinutes", "15");
        builder.UseSetting("Jwt:RefreshTokenDays", "30");
        builder.UseSetting("FileStorage:LocalRoot", _privateStorageRoot);
        builder.UseSetting("DataProtection:KeyRingPath", Path.Combine(_privateStorageRoot, "key-ring"));
        builder.UseSetting("PUBLIC_BASE_URL", "https://api.quotes.test");
        builder.UseSetting("DNI_LOOKUP_URL_TEMPLATE", "https://dni.test/lookup/{dni}");
        builder.UseSetting("DNI_LOOKUP_AUTH_HEADER", "Authorization");
        builder.UseSetting("DNI_LOOKUP_AUTH_SCHEME", "Bearer");
        builder.UseSetting("DNI_LOOKUP_TOKEN", "test-only-dni-token");
        builder.UseSetting("PAYMENT_WEBHOOK_SECRET_CULQI", PaymentWebhookTestSecret);
        builder.UseSetting("PAYMENT_WEBHOOK_SIGNATURE_HEADER", "X-Payment-Signature");
        builder.ConfigureServices(services =>
        {
            services.RemoveAll<IEmailSender>();
            services.AddSingleton<IEmailSender>(_emailSender);
            services.RemoveAll<IOnboardingService>();
            services.AddHttpClient<IOnboardingService, OnboardingService>()
                .ConfigurePrimaryHttpMessageHandler(() => new DniLookupTestHttpMessageHandler());
            services.AddHttpClient("webhooks")
                .ConfigurePrimaryHttpMessageHandler(() => new WebhookTestHttpMessageHandler(_webhookHttpProbe));
        });
    }

    private sealed class DniLookupTestHttpMessageHandler : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (request.RequestUri?.Host != "dni.test" ||
                !request.Headers.TryGetValues("Authorization", out var values) ||
                !values.Contains("Bearer test-only-dni-token"))
            {
                return Task.FromResult(new HttpResponseMessage(System.Net.HttpStatusCode.Unauthorized));
            }

            var response = new HttpResponseMessage(System.Net.HttpStatusCode.OK)
            {
                Content = new StringContent(
                    """{"data":{"documentNumber":"12345678","name":"Nombre de prueba"}}""",
                    System.Text.Encoding.UTF8,
                    "application/json")
            };
            return Task.FromResult(response);
        }
    }

    private sealed class WebhookTestHttpMessageHandler(WebhookHttpProbe probe) : HttpMessageHandler
    {
        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var payload = request.Content is null
                ? string.Empty
                : await request.Content.ReadAsStringAsync(cancellationToken);
            var signature = request.Headers.TryGetValues("X-Signature-256", out var values)
                ? values.SingleOrDefault()
                : null;
            probe.Record(new WebhookHttpRequest(
                request.RequestUri?.AbsoluteUri ?? string.Empty,
                payload,
                signature,
                request.Headers.TryGetValues("X-Webhook-Event", out var eventValues)
                    ? eventValues.SingleOrDefault()
                    : null));
            return new HttpResponseMessage(probe.ResponseStatusCode);
        }
    }

    public sealed record WebhookHttpRequest(string Url, string Payload, string? Signature, string? EventType);

    public sealed class WebhookHttpProbe
    {
        private readonly System.Collections.Concurrent.ConcurrentQueue<WebhookHttpRequest> _requests = new();

        public HttpStatusCode ResponseStatusCode { get; set; } = HttpStatusCode.Accepted;
        public IReadOnlyList<WebhookHttpRequest> Requests => _requests.ToArray();

        public void Record(WebhookHttpRequest request) => _requests.Enqueue(request);

        public void Clear()
        {
            while (_requests.TryDequeue(out _))
            {
            }

            ResponseStatusCode = HttpStatusCode.Accepted;
        }
    }

    public sealed class TestEmailSender : IEmailSender
    {
        private readonly System.Collections.Concurrent.ConcurrentQueue<EmailMessage> _messages = new();

        public IReadOnlyList<EmailMessage> Messages => _messages.ToArray();

        public Task SendAsync(EmailMessage message, CancellationToken cancellationToken)
        {
            cancellationToken.ThrowIfCancellationRequested();
            _messages.Enqueue(message);
            return Task.CompletedTask;
        }

        public void Clear()
        {
            while (_messages.TryDequeue(out _))
            {
            }
        }
    }

    public async Task InitializeAsync()
    {
        await using var scope = Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher>();

        await db.Database.EnsureDeletedAsync();
        await db.Database.MigrateAsync();

        var hash = hasher.Hash(TestPassword);

        db.Companies.AddRange(
            new Company { Id = CompanyAId, Name = "Empresa Alfa S.A.C.", Slug = "empresa-alfa", IsActive = true },
            new Company { Id = CompanyBId, Name = "Empresa Beta S.A.C.", Slug = "empresa-beta", IsActive = true });

        db.IndustryProfiles.Add(new IndustryProfile
        {
            Code = IndustryCode.CONSTRUCCION.ToString(),
            DisplayName = IndustryCode.CONSTRUCCION.ToString(),
            DefaultModulesJson = "[\"CONSTRUCTION_QUOTES\"]",
            LabelsJson = "{\"project\":\"obra\",\"clientSingular\":\"Cliente\",\"clientPlural\":\"Clientes\"}",
            DefaultTaxAffectation = "GRAVADO",
            DefaultSeriesJson = "[]",
            CustomFieldsSchemaJson = "{}"
        });

        db.BusinessProfiles.AddRange(
            new BusinessProfile
            {
                Id = EntityBase.NewId(),
                CompanyId = CompanyAId,
                TradeName = "Alfa Obras",
                LegalName = "Empresa Alfa S.A.C.",
                TaxIdLabel = "RUC",
                TaxIdNumber = "20100070970",
                LogoUrl = "https://cdn.example.test/alfa.svg",
                BrandPrimaryHex = "#1F4E79",
                CountryCode = "PE",
                CurrencyIso = "PEN",
                CurrencyDecimals = 2,
                TaxMode = TaxMode.IMPUESTO_ANADIDO,
                TaxRateBps = 1800,
                BoletaIdThresholdMinor = 70000,
                TicketWidthMm = 80
            },
            new BusinessProfile
            {
                Id = EntityBase.NewId(),
                CompanyId = CompanyBId,
                TradeName = "Beta Obras",
                LegalName = "Empresa Beta S.A.C.",
                TaxIdLabel = "RUC",
                TaxIdNumber = "20100070970",
                BrandPrimaryHex = "#1F4E79",
                CountryCode = "PE",
                CurrencyIso = "PEN",
                CurrencyDecimals = 2,
                TaxMode = TaxMode.IMPUESTO_ANADIDO,
                TaxRateBps = 1800,
                BoletaIdThresholdMinor = 70000,
                TicketWidthMm = 80
            });

        db.CompanyFiscalConfigs.Add(new CompanyFiscalConfig
        {
            Id = EntityBase.NewId(),
            CompanyId = CompanyAId,
            Ruc = "20100070970",
            Environment = SunatEnvironment.BETA
        });

        var users = new[]
        {
            new User { Id = EntityBase.NewId(), CompanyId = CompanyAId, DefaultCompanyId = CompanyAId, Email = "admin@alfa.pe", PasswordHash = hash, FullName = "Admin Alfa", Role = UserRole.Admin, IsActive = true },
            new User { Id = EntityBase.NewId(), CompanyId = CompanyAId, DefaultCompanyId = CompanyAId, Email = "platform@alfa.pe", PasswordHash = hash, FullName = "Superadmin Plataforma", Role = UserRole.Admin, PlatformRole = PlatformRole.PlatformAdmin, IsActive = true },
            new User { Id = EntityBase.NewId(), CompanyId = CompanyAId, DefaultCompanyId = CompanyAId, Email = "cotizador@alfa.pe", PasswordHash = hash, FullName = "Cotizador Alfa", Role = UserRole.Cotizador, IsActive = true },
            new User { Id = EntityBase.NewId(), CompanyId = CompanyAId, DefaultCompanyId = CompanyAId, Email = "cajero@alfa.pe", PasswordHash = hash, FullName = "Cajero Alfa", Role = UserRole.Cajero, IsActive = true },
            new User { Id = EntityBase.NewId(), CompanyId = CompanyAId, DefaultCompanyId = CompanyAId, Email = "lectura@alfa.pe", PasswordHash = hash, FullName = "Lectura Alfa", Role = UserRole.Lectura, IsActive = true },
            new User { Id = EntityBase.NewId(), CompanyId = CompanyBId, DefaultCompanyId = CompanyBId, Email = "admin@beta.pe", PasswordHash = hash, FullName = "Admin Beta", Role = UserRole.Admin, IsActive = true }
        };
        db.Users.AddRange(users);
        db.CompanyMemberships.AddRange(users.Select(user => new CompanyMembership
        {
            Id = EntityBase.NewId(),
            UserId = user.Id,
            CompanyId = user.CompanyId,
            Role = user.Role,
            IsDefault = true,
            IsActive = true
        }));

        db.DocumentSeries.AddRange(
            new DocumentSeries { Id = EntityBase.NewId(), CompanyId = CompanyAId, DocumentType = DocumentType.BOLETA, SeriesCode = "B001", LastCorrelative = 0, IsDefault = true, IsElectronic = true, IsActive = true },
            new DocumentSeries { Id = EntityBase.NewId(), CompanyId = CompanyAId, DocumentType = DocumentType.FACTURA, SeriesCode = "F001", LastCorrelative = 0, IsDefault = true, IsElectronic = true, IsActive = true },
            new DocumentSeries { Id = EntityBase.NewId(), CompanyId = CompanyAId, DocumentType = DocumentType.NOTA_VENTA, SeriesCode = "NV01", LastCorrelative = 0, IsDefault = true, IsElectronic = false, IsActive = true },
            new DocumentSeries { Id = EntityBase.NewId(), CompanyId = CompanyAId, DocumentType = DocumentType.RECIBO_ADELANTO, SeriesCode = "RA01", LastCorrelative = 0, IsDefault = true, IsElectronic = false, IsActive = true },
            new DocumentSeries { Id = EntityBase.NewId(), CompanyId = CompanyAId, DocumentType = DocumentType.NOTA_CREDITO, SeriesCode = "BC01", LastCorrelative = 0, IsDefault = true, IsElectronic = true, IsActive = true },
            new DocumentSeries { Id = EntityBase.NewId(), CompanyId = CompanyAId, DocumentType = DocumentType.NOTA_CREDITO, SeriesCode = "FC01", LastCorrelative = 0, IsDefault = false, IsElectronic = true, IsActive = true });

        db.FinancialAccounts.AddRange(
            new FinancialAccount { Id = CajaChicaPenId, CompanyId = CompanyAId, Name = "Caja Chica Principal", AccountType = FinancialAccountType.EFECTIVO, CurrencyIso = "PEN", InitialBalanceMinor = 0, RequiresCashSession = true, AllowOverdraft = false, IsActive = true, DisplayOrder = 1, IsDemo = false },
            new FinancialAccount { Id = BancoPenId, CompanyId = CompanyAId, Name = "BCP Soles", AccountType = FinancialAccountType.BANCO, CurrencyIso = "PEN", InitialBalanceMinor = 0, RequiresCashSession = false, AllowOverdraft = true, IsActive = true, DisplayOrder = 2, IsDemo = false },
            new FinancialAccount { Id = BancoUsdId, CompanyId = CompanyAId, Name = "BCP Dolares", AccountType = FinancialAccountType.BANCO, CurrencyIso = "USD", InitialBalanceMinor = 0, RequiresCashSession = false, AllowOverdraft = true, IsActive = true, DisplayOrder = 3, IsDemo = false });

        db.CashCategories.AddRange(
            new CashCategory { Id = IngresoCobroCatId, CompanyId = CompanyAId, Name = "Cobro a cliente", MovementType = CashMovementType.INGRESO, IsProjectCost = false, IsSystem = true, IsActive = true },
            new CashCategory { Id = EgresoObraCatId, CompanyId = CompanyAId, Name = "Materiales y mano de obra", MovementType = CashMovementType.EGRESO, IsProjectCost = true, IsSystem = false, IsActive = true },
            new CashCategory { Id = DevolucionCatId, CompanyId = CompanyAId, Name = "Devolucion a cliente", MovementType = CashMovementType.EGRESO, IsProjectCost = false, IsSystem = true, IsActive = true });

        db.CompanyModules.Add(new CompanyModule
        {
            Id = EntityBase.NewId(),
            CompanyId = CompanyAId,
            ModuleCode = "quotes",
            IsEnabled = true
        });
        db.SystemAlerts.Add(new SystemAlert
        {
            Id = EntityBase.NewId(),
            CompanyId = CompanyAId,
            AlertType = "SYSTEM",
            Severity = "INFO",
            Title = "Alerta de prueba",
            Message = "Prueba de bootstrap",
            IsRead = false
        });

        await db.SaveChangesAsync();
    }

    public new async Task DisposeAsync()
    {
        await using var scope = Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.EnsureDeletedAsync();
        await base.DisposeAsync();
        if (Directory.Exists(_privateStorageRoot))
        {
            Directory.Delete(_privateStorageRoot, recursive: true);
        }
    }

    public async Task<(HttpClient Client, AuthResponse Auth)> CreateAuthenticatedClientAsync(string email)
    {
        var client = CreateClient();
        var res = await client.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest(email, TestPassword, null, Guid.NewGuid()), JsonDefaults.Options);
        res.EnsureSuccessStatusCode();
        var auth = (await res.Content.ReadFromJsonAsync<AuthResponse>(JsonDefaults.Options))!;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth.AccessToken);
        return (client, auth);
    }
}
