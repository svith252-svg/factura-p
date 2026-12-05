using Microsoft.EntityFrameworkCore;
using System.Text.Json;
using Quotes.Application.Abstractions;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Auth;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Entities.CashFlow;
using Quotes.Domain.Entities.Quotes;
using Quotes.Domain.Entities.Settings;
using Quotes.Domain.Enums;

namespace Quotes.Infrastructure.Persistence;

/// <summary>
/// Siembra inicial idempotente exclusiva de entorno Development.
/// </summary>
public sealed class DevDataSeeder
{
    private static readonly Guid DevCompanyId = Guid.Parse("01940000-0000-7000-8000-000000000001");

    private readonly AppDbContext _db;
    private readonly IPasswordHasher _hasher;
    private readonly IDateTimeProvider _clock;

    public DevDataSeeder(AppDbContext db, IPasswordHasher hasher, IDateTimeProvider clock)
    {
        _db = db;
        _hasher = hasher;
        _clock = clock;
    }

    public async Task SeedAsync(CancellationToken ct = default)
    {
        var now = _clock.UtcNow;
        var industryProfiles = new[]
        {
            new IndustryProfile
            {
                Code = IndustryCode.CONSTRUCCION.ToString(),
                DisplayName = IndustryCode.CONSTRUCCION.ToString(),
                DefaultModulesJson = "[\"CONSTRUCTION_QUOTES\"]",
                LabelsJson = "{\"clientSingular\":\"Cliente\",\"clientPlural\":\"Clientes\"}",
                DefaultTaxAffectation = TaxAffectation.GRAVADO.ToString(),
                DefaultSeriesJson = "[]",
                CustomFieldsSchemaJson = "{\"codigoObra\":\"Código de obra\"}"
            },
            new IndustryProfile
            {
                Code = IndustryCode.SALUD.ToString(),
                DisplayName = IndustryCode.SALUD.ToString(),
                DefaultModulesJson = "[\"HEALTH_PATIENTS\"]",
                LabelsJson = "{\"clientSingular\":\"Paciente\",\"clientPlural\":\"Pacientes\"}",
                DefaultTaxAffectation = TaxAffectation.GRAVADO.ToString(),
                DefaultSeriesJson = "[]",
                CustomFieldsSchemaJson = "{\"historiaClinica\":\"Historia clínica\"}"
            },
            new IndustryProfile
            {
                Code = IndustryCode.EDUCACION.ToString(),
                DisplayName = IndustryCode.EDUCACION.ToString(),
                DefaultModulesJson = "[\"EDUCATION_STUDENTS\",\"EDUCATION_BULK_BILLING\"]",
                LabelsJson = "{\"clientSingular\":\"Alumno\",\"clientPlural\":\"Alumnos\"}",
                DefaultTaxAffectation = TaxAffectation.INAFECTO.ToString(),
                DefaultSeriesJson = "[]",
                CustomFieldsSchemaJson = "{\"codigoAlumno\":\"Código de alumno\",\"grado\":\"Grado\",\"seccion\":\"Sección\"}"
            },
            new IndustryProfile
            {
                Code = IndustryCode.COMERCIO.ToString(),
                DisplayName = IndustryCode.COMERCIO.ToString(),
                DefaultModulesJson = "[]",
                LabelsJson = "{}",
                DefaultTaxAffectation = TaxAffectation.GRAVADO.ToString(),
                DefaultSeriesJson = "[]",
                CustomFieldsSchemaJson = "{}"
            },
            new IndustryProfile
            {
                Code = IndustryCode.SERVICIOS.ToString(),
                DisplayName = IndustryCode.SERVICIOS.ToString(),
                DefaultModulesJson = "[]",
                LabelsJson = "{}",
                DefaultTaxAffectation = TaxAffectation.GRAVADO.ToString(),
                DefaultSeriesJson = "[]",
                CustomFieldsSchemaJson = "{}"
            }
        };

        foreach (var profile in industryProfiles)
        {
            var existingProfile = await _db.IndustryProfiles.FirstOrDefaultAsync(p => p.Code == profile.Code, ct);
            if (existingProfile is null)
            {
                _db.IndustryProfiles.Add(profile);
            }
            else
            {
                existingProfile.DisplayName = profile.DisplayName;
                existingProfile.DefaultModulesJson = profile.DefaultModulesJson;
                existingProfile.LabelsJson = profile.LabelsJson;
                existingProfile.DefaultTaxAffectation = profile.DefaultTaxAffectation;
                existingProfile.DefaultSeriesJson = profile.DefaultSeriesJson;
                existingProfile.CustomFieldsSchemaJson = profile.CustomFieldsSchemaJson;
            }
        }

        await _db.SaveChangesAsync(ct);

        if (!await _db.Companies.AnyAsync(c => c.Id == DevCompanyId, ct))
        {
            _db.Companies.Add(new Company
            {
                Id = DevCompanyId,
                Name = "Constructora Demo S.A.C.",
                IsActive = true
            });

            _db.BusinessProfiles.Add(new BusinessProfile
            {
                Id = EntityBase.NewId(),
                CompanyId = DevCompanyId,
                TradeName = "Constructora Demo",
                LegalName = "Constructora Demo S.A.C.",
                TaxIdLabel = "RUC",
                TaxIdNumber = "20601234565",
                Phone = "987654321",
                Email = "contacto@facturalo.pe",
                Address = "Av. Javier Prado Este 1234, Lima",
                BrandPrimaryHex = "#1F4E79",
                CountryCode = "PE",
                CurrencyIso = "PEN",
                CurrencyDecimals = 2,
                TaxMode = TaxMode.IMPUESTO_ANADIDO,
                TaxRateBps = 1800,
                BoletaIdThresholdMinor = 70000,
                TicketWidthMm = 80
            });

            var usuarios = new (string Email, string Nombre, UserRole Rol)[]
            {
                ("admin@facturalo.pe", "Administrador General", UserRole.Admin),
                ("cotizador@facturalo.pe", "Cotizador de Obra", UserRole.Cotizador),
                ("cajero@facturalo.pe", "Cajero Principal", UserRole.Cajero),
                ("lectura@facturalo.pe", "Auditor Lectura", UserRole.Lectura)
            };

            var passwordHash = _hasher.Hash("Admin123!");
            foreach (var (email, nombre, rol) in usuarios)
            {
                _db.Users.Add(new User
                {
                    Id = EntityBase.NewId(),
                    CompanyId = DevCompanyId,
                    Email = email,
                    PasswordHash = passwordHash,
                    FullName = nombre,
                    Role = rol,
                    IsActive = true
                });
            }

            var series = new (DocumentType Tipo, string Codigo, bool Electronica)[]
            {
                (DocumentType.BOLETA, "B001", true),
                (DocumentType.FACTURA, "F001", true),
                (DocumentType.NOTA_CREDITO, "BC01", true),
                (DocumentType.NOTA_CREDITO, "FC01", true),
                (DocumentType.NOTA_VENTA, "NV01", false),
                (DocumentType.RECIBO_ADELANTO, "RA01", false)
            };

            foreach (var (tipo, codigo, electronica) in series)
            {
                _db.DocumentSeries.Add(new DocumentSeries
                {
                    Id = EntityBase.NewId(),
                    CompanyId = DevCompanyId,
                    DocumentType = tipo,
                    SeriesCode = codigo,
                    LastCorrelative = 0,
                    IsDefault = codigo is "B001" or "F001" or "BC01" or "NV01" or "RA01",
                    IsElectronic = electronica,
                    IsActive = true
                });
            }

            _db.QuoteNumberSeries.Add(new QuoteNumberSeries
            {
                Id = EntityBase.NewId(),
                CompanyId = DevCompanyId,
                Year = now.Year,
                Prefix = "COT",
                LastNumber = 0
            });

            _db.CommercialConditions.AddRange(
                new CommercialCondition
                {
                    Id = EntityBase.NewId(),
                    CompanyId = DevCompanyId,
                    Title = "Forma de pago",
                    Body = "60 por ciento de adelanto al aprobar la cotizacion y 40 por ciento contra entrega de obra.",
                    DisplayOrder = 1,
                    IsDefault = true,
                    IsActive = true
                },
                new CommercialCondition
                {
                    Id = EntityBase.NewId(),
                    CompanyId = DevCompanyId,
                    Title = "Vigencia de precios",
                    Body = "Los precios indicados tienen una vigencia de 15 dias calendario desde la fecha de emision.",
                    DisplayOrder = 2,
                    IsDefault = true,
                    IsActive = true
                });

            await _db.SaveChangesAsync(ct);
        }

        var demoUsers = await _db.Users.IgnoreQueryFilters()
            .Where(user => user.CompanyId == DevCompanyId)
            .ToListAsync(ct);
        foreach (var user in demoUsers)
        {
            if (!await _db.CompanyMemberships.AnyAsync(
                    membership => membership.UserId == user.Id && membership.CompanyId == DevCompanyId, ct))
            {
                _db.CompanyMemberships.Add(new CompanyMembership
                {
                    Id = EntityBase.NewId(),
                    UserId = user.Id,
                    CompanyId = DevCompanyId,
                    Role = user.Role,
                    IsDefault = true,
                    IsActive = user.IsActive
                });
            }

            var constructionProfile = await _db.IndustryProfiles.AsNoTracking()
                .FirstAsync(profile => profile.Code == IndustryCode.CONSTRUCCION.ToString(), ct);
            foreach (var moduleCode in JsonSerializer.Deserialize<string[]>(constructionProfile.DefaultModulesJson) ?? [])
            {
                var module = await _db.CompanyModules.IgnoreQueryFilters().FirstOrDefaultAsync(
                    item => item.CompanyId == DevCompanyId && item.ModuleCode == moduleCode,
                    ct);
                if (module is null)
                {
                    _db.CompanyModules.Add(new CompanyModule
                    {
                        Id = EntityBase.NewId(),
                        CompanyId = DevCompanyId,
                        ModuleCode = moduleCode,
                        IsEnabled = true,
                        ConfigJson = "{}"
                    });
                }
                else
                {
                    module.IsEnabled = true;
                    module.DeletedAtUtc = null;
                }
            }
        }

        if (!await _db.FinancialAccounts.IgnoreQueryFilters().AnyAsync(a => a.CompanyId == DevCompanyId, ct))
        {
            _db.FinancialAccounts.AddRange(
                new FinancialAccount { Id = EntityBase.NewId(), CompanyId = DevCompanyId, Name = "Caja Chica Obra", AccountType = FinancialAccountType.EFECTIVO, CurrencyIso = "PEN", InitialBalanceMinor = 0, RequiresCashSession = true, IsActive = true, DisplayOrder = 1 },
                new FinancialAccount { Id = EntityBase.NewId(), CompanyId = DevCompanyId, Name = "Banco Principal", AccountType = FinancialAccountType.BANCO, BankOrProviderName = "BCP", CurrencyIso = "PEN", InitialBalanceMinor = 0, RequiresCashSession = false, IsActive = true, DisplayOrder = 2 },
                new FinancialAccount { Id = EntityBase.NewId(), CompanyId = DevCompanyId, Name = "Billetera Digital", AccountType = FinancialAccountType.BILLETERA_DIGITAL, BankOrProviderName = "Yape / Plin", CurrencyIso = "PEN", InitialBalanceMinor = 0, RequiresCashSession = false, IsActive = true, DisplayOrder = 3 });
        }

        if (!await _db.CashCategories.IgnoreQueryFilters().AnyAsync(c => c.CompanyId == DevCompanyId, ct))
        {
            var ingresos = new[] { "Adelanto de obra", "Pago de cuota / avance", "Liquidacion final de obra", "Venta directa", "Aporte / Reposicion de caja chica", "Otros ingresos" };
            var egresosObra = new[] { "Compra de materiales", "Mano de obra / jornales", "Transporte y flete", "Alquiler de herramientas/equipos", "Subcontratistas", "Consumibles de obra" };
            var egresosGen = new[] { "Gastos administrativos", "Servicios basicos / oficina", "Movilidad general", "Devolucion a cliente", "Retiro de utilidades", "Otros egresos" };

            foreach (var n in ingresos)
                _db.CashCategories.Add(new CashCategory { Id = EntityBase.NewId(), CompanyId = DevCompanyId, Name = n, MovementType = CashMovementType.INGRESO, IsProjectCost = false, IsSystem = true, IsActive = true });
            foreach (var n in egresosObra)
                _db.CashCategories.Add(new CashCategory { Id = EntityBase.NewId(), CompanyId = DevCompanyId, Name = n, MovementType = CashMovementType.EGRESO, IsProjectCost = true, IsSystem = true, IsActive = true });
            foreach (var n in egresosGen)
                _db.CashCategories.Add(new CashCategory { Id = EntityBase.NewId(), CompanyId = DevCompanyId, Name = n, MovementType = CashMovementType.EGRESO, IsProjectCost = false, IsSystem = true, IsActive = true });
        }

        await _db.SaveChangesAsync(ct);
    }
}
