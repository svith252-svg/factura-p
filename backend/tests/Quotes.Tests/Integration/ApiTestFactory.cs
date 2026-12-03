using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Application.Features.Auth;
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

    public static readonly Guid CompanyAId = Guid.Parse("01941111-0000-7000-8000-000000000001");
    public static readonly Guid CompanyBId = Guid.Parse("01942222-0000-7000-8000-000000000002");
    public static readonly Guid CajaChicaPenId = Guid.Parse("01943333-0000-7000-8000-000000000001");
    public static readonly Guid BancoPenId = Guid.Parse("01943333-0000-7000-8000-000000000002");
    public static readonly Guid BancoUsdId = Guid.Parse("01943333-0000-7000-8000-000000000003");
    public static readonly Guid IngresoCobroCatId = Guid.Parse("01944444-0000-7000-8000-000000000001");
    public static readonly Guid EgresoObraCatId = Guid.Parse("01944444-0000-7000-8000-000000000002");
    public static readonly Guid DevolucionCatId = Guid.Parse("01944444-0000-7000-8000-000000000003");
    public const string TestPassword = "TestPassword123!";

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("ConnectionStrings:DefaultConnection", TestConnectionString);
        builder.UseSetting("Jwt:Issuer", "QuotesSystemTests");
        builder.UseSetting("Jwt:Audience", "QuotesMobileTests");
        builder.UseSetting("Jwt:SigningKey", "TestOnly_SigningKey_WithMoreThan32Characters_2026!");
        builder.UseSetting("Jwt:AccessTokenMinutes", "15");
        builder.UseSetting("Jwt:RefreshTokenDays", "30");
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
            new Company { Id = CompanyAId, Name = "Empresa Alfa S.A.C.", IsActive = true },
            new Company { Id = CompanyBId, Name = "Empresa Beta S.A.C.", IsActive = true });

        db.BusinessProfiles.AddRange(
            new BusinessProfile
            {
                Id = EntityBase.NewId(),
                CompanyId = CompanyAId,
                TradeName = "Alfa Obras",
                LegalName = "Empresa Alfa S.A.C.",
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

        db.Users.AddRange(
            new User { Id = EntityBase.NewId(), CompanyId = CompanyAId, Email = "admin@alfa.pe", PasswordHash = hash, FullName = "Admin Alfa", Role = UserRole.Admin, IsActive = true },
            new User { Id = EntityBase.NewId(), CompanyId = CompanyAId, Email = "cotizador@alfa.pe", PasswordHash = hash, FullName = "Cotizador Alfa", Role = UserRole.Cotizador, IsActive = true },
            new User { Id = EntityBase.NewId(), CompanyId = CompanyAId, Email = "cajero@alfa.pe", PasswordHash = hash, FullName = "Cajero Alfa", Role = UserRole.Cajero, IsActive = true },
            new User { Id = EntityBase.NewId(), CompanyId = CompanyAId, Email = "lectura@alfa.pe", PasswordHash = hash, FullName = "Lectura Alfa", Role = UserRole.Lectura, IsActive = true },
            new User { Id = EntityBase.NewId(), CompanyId = CompanyBId, Email = "admin@beta.pe", PasswordHash = hash, FullName = "Admin Beta", Role = UserRole.Admin, IsActive = true });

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

        await db.SaveChangesAsync();
    }

    public new async Task DisposeAsync()
    {
        await using var scope = Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.EnsureDeletedAsync();
        await base.DisposeAsync();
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
