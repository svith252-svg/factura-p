using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using System.Text.Json;
using System.Text;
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
    private const string DevSuperAdminEmail = "superadmin@facturalo.local";
    private const string DevSuperAdminPasswordKey = "FACTURALO_DEV_PLATFORM_ADMIN_PASSWORD";
    private static readonly (string Email, string Name, UserRole Role, string PasswordKey)[] DevRoleAccounts =
    [
        ("admin@facturalo.pe", "Administrador General", UserRole.Admin, "FACTURALO_DEV_ADMIN_PASSWORD"),
        ("cotizador@facturalo.pe", "Cotizador de Obra", UserRole.Cotizador, "FACTURALO_DEV_QUOTER_PASSWORD"),
        ("cajero@facturalo.pe", "Cajero Principal", UserRole.Cajero, "FACTURALO_DEV_CASHIER_PASSWORD"),
        ("lectura@facturalo.pe", "Auditor Lectura", UserRole.Lectura, "FACTURALO_DEV_READONLY_PASSWORD")
    ];
    private const string DemoReceiptCode = "DEV-WEB-SAMPLE-RECEIPT";

    private readonly AppDbContext _db;
    private readonly IPasswordHasher _hasher;
    private readonly IDateTimeProvider _clock;
    private readonly IConfiguration _configuration;
    private readonly IHostEnvironment _environment;
    private readonly IFileStorageService _fileStorage;

    public DevDataSeeder(
        AppDbContext db,
        IPasswordHasher hasher,
        IDateTimeProvider clock,
        IConfiguration configuration,
        IHostEnvironment environment,
        IFileStorageService fileStorage)
    {
        _db = db;
        _hasher = hasher;
        _clock = clock;
        _configuration = configuration;
        _environment = environment;
        _fileStorage = fileStorage;
    }

    public async Task SeedAsync(CancellationToken ct = default)
    {
        if (!_environment.IsDevelopment())
        {
            throw new InvalidOperationException("DevDataSeeder solo puede ejecutarse en Development.");
        }

        var now = _clock.UtcNow;
        var industryProfiles = new[]
        {
            new IndustryProfile
            {
                Code = IndustryCode.CONSTRUCCION.ToString(),
                DisplayName = "Construcción y Obras",
                Description = "Empresas constructoras, contratistas y prestadores de servicios para obras.",
                DefaultModulesJson = "[\"CONSTRUCTION_QUOTES\"]",
                LabelsJson = "{\"project\":\"obra\",\"clientSingular\":\"Cliente\",\"clientPlural\":\"Clientes\",\"itemSingular\":\"Servicio o material\",\"primaryAction\":\"Emitir y cobrar\",\"verticalMenuTitle\":\"Herramientas de obra\"}",
                DefaultTaxAffectation = TaxAffectation.GRAVADO.ToString(),
                DefaultSeriesJson = "[\"B001\",\"F001\"]",
                CustomFieldsSchemaJson = "{\"codigoObra\":\"Código de obra\"}"
            },
            new IndustryProfile
            {
                Code = IndustryCode.SALUD.ToString(),
                DisplayName = "Salud, Clínicas y Consultorios",
                Description = "Clínicas, consultorios, centros médicos y profesionales de salud.",
                DefaultModulesJson = "[\"HEALTH_PATIENTS\"]",
                LabelsJson = "{\"clientSingular\":\"Paciente\",\"clientPlural\":\"Pacientes\",\"itemSingular\":\"Atención o servicio\",\"primaryAction\":\"Emitir y cobrar\",\"verticalMenuTitle\":\"Herramientas de salud\"}",
                DefaultTaxAffectation = TaxAffectation.GRAVADO.ToString(),
                DefaultSeriesJson = "[\"B001\",\"F001\"]",
                CustomFieldsSchemaJson = "{\"historiaClinica\":\"Historia clínica\"}"
            },
            new IndustryProfile
            {
                Code = IndustryCode.EDUCACION.ToString(),
                DisplayName = "Educación, Colegios y Academias",
                Description = "Colegios, academias, institutos y servicios educativos.",
                DefaultModulesJson = "[\"EDUCATION_STUDENTS\",\"EDUCATION_BULK_BILLING\"]",
                LabelsJson = "{\"clientSingular\":\"Alumno\",\"clientPlural\":\"Alumnos\",\"itemSingular\":\"Producto o servicio\",\"primaryAction\":\"Emitir y cobrar\",\"verticalMenuTitle\":\"Herramientas de educación\"}",
                DefaultTaxAffectation = TaxAffectation.INAFECTO.ToString(),
                DefaultSeriesJson = "[\"B001\",\"F001\"]",
                CustomFieldsSchemaJson = "{\"codigoAlumno\":\"Código de alumno\",\"grado\":\"Grado\",\"seccion\":\"Sección\"}"
            },
            new IndustryProfile
            {
                Code = IndustryCode.COMERCIO.ToString(),
                DisplayName = "Comercio / Retail / Bodega",
                Description = "Tiendas, comercios minoristas, mayoristas y bodegas.",
                DefaultModulesJson = "[\"RETAIL_POS\"]",
                LabelsJson = "{\"clientSingular\":\"Cliente\",\"clientPlural\":\"Clientes\",\"itemSingular\":\"Producto\",\"primaryAction\":\"Emitir y cobrar\",\"verticalMenuTitle\":\"Herramientas de comercio\"}",
                DefaultTaxAffectation = TaxAffectation.GRAVADO.ToString(),
                DefaultSeriesJson = "[\"B001\",\"F001\"]",
                CustomFieldsSchemaJson = "{\"codigoCliente\":\"Código de cliente\"}"
            },
            new IndustryProfile
            {
                Code = IndustryCode.SERVICIOS.ToString(),
                DisplayName = "Servicios Profesionales / Pymes",
                Description = "Profesionales independientes y pequeñas empresas de servicios.",
                DefaultModulesJson = "[\"SERVICES_BILLING\"]",
                LabelsJson = "{\"clientSingular\":\"Cliente\",\"clientPlural\":\"Clientes\",\"itemSingular\":\"Servicio\",\"primaryAction\":\"Emitir y cobrar\",\"verticalMenuTitle\":\"Herramientas de servicios\"}",
                DefaultTaxAffectation = TaxAffectation.GRAVADO.ToString(),
                DefaultSeriesJson = "[\"B001\",\"F001\"]",
                CustomFieldsSchemaJson = "{\"referenciaServicio\":\"Referencia del servicio\"}"
            },
            new IndustryProfile
            {
                Code = IndustryCode.ALIMENTOS.ToString(),
                DisplayName = "Alimentos, Restaurantes y Cafés",
                Description = "Restaurantes, cafeterías, panaderías y negocios de alimentos.",
                DefaultModulesJson = "[\"FOOD_ORDERS\"]",
                LabelsJson = "{\"clientSingular\":\"Comensal\",\"clientPlural\":\"Comensales\",\"itemSingular\":\"Producto\",\"primaryAction\":\"Emitir y cobrar\",\"verticalMenuTitle\":\"Herramientas de alimentos\"}",
                DefaultTaxAffectation = TaxAffectation.GRAVADO.ToString(),
                DefaultSeriesJson = "[\"B001\",\"F001\"]",
                CustomFieldsSchemaJson = "{\"numeroMesa\":\"Número de mesa\",\"tipoPedido\":\"Tipo de pedido\"}"
            },
            new IndustryProfile
            {
                Code = IndustryCode.DEPORTE.ToString(),
                DisplayName = "Deporte, Coliseos y Gimnasios",
                Description = "Gimnasios, clubes, centros deportivos y espacios de recreación.",
                DefaultModulesJson = "[\"SPORTS_BOOKINGS\"]",
                LabelsJson = "{\"clientSingular\":\"Socio\",\"clientPlural\":\"Socios\",\"itemSingular\":\"Reserva o membresía\",\"primaryAction\":\"Emitir y cobrar\",\"verticalMenuTitle\":\"Herramientas de deporte\"}",
                DefaultTaxAffectation = TaxAffectation.GRAVADO.ToString(),
                DefaultSeriesJson = "[\"B001\",\"F001\"]",
                CustomFieldsSchemaJson = "{\"codigoSocio\":\"Código de socio\",\"tipoMembresia\":\"Tipo de membresía\"}"
            },
            new IndustryProfile
            {
                Code = IndustryCode.SEGURIDAD.ToString(),
                DisplayName = "Seguridad Privada y Vigilancia",
                Description = "Empresas de vigilancia, seguridad privada y monitoreo.",
                DefaultModulesJson = "[\"SECURITY_CONTRACTS\"]",
                LabelsJson = "{\"clientSingular\":\"Cliente / Contrato\",\"clientPlural\":\"Clientes\",\"itemSingular\":\"Servicio de seguridad\",\"primaryAction\":\"Emitir y cobrar\",\"verticalMenuTitle\":\"Herramientas de seguridad\"}",
                DefaultTaxAffectation = TaxAffectation.GRAVADO.ToString(),
                DefaultSeriesJson = "[\"B001\",\"F001\"]",
                CustomFieldsSchemaJson = "{\"codigoContrato\":\"Código de contrato\",\"ubicacionServicio\":\"Ubicación del servicio\"}"
            },
            new IndustryProfile
            {
                Code = IndustryCode.TRANSPORTE.ToString(),
                DisplayName = "Transporte, Carga y Encomiendas",
                Description = "Operadores de transporte de pasajeros, carga y encomiendas.",
                DefaultModulesJson = "[\"TRANSPORT_DISPATCH\"]",
                LabelsJson = "{\"clientSingular\":\"Remitente\",\"clientPlural\":\"Remitentes\",\"itemSingular\":\"Flete o servicio\",\"primaryAction\":\"Emitir y cobrar\",\"verticalMenuTitle\":\"Herramientas de transporte\"}",
                DefaultTaxAffectation = TaxAffectation.GRAVADO.ToString(),
                DefaultSeriesJson = "[\"B001\",\"F001\"]",
                CustomFieldsSchemaJson = "{\"numeroGuia\":\"Número de guía\",\"origen\":\"Origen\",\"destino\":\"Destino\"}"
            },
            new IndustryProfile
            {
                Code = IndustryCode.MANUFACTURA.ToString(),
                DisplayName = "Manufactura, Textil y Talleres",
                Description = "Talleres, industrias manufactureras y productores textiles.",
                DefaultModulesJson = "[\"MANUFACTURING_ORDERS\"]",
                LabelsJson = "{\"clientSingular\":\"Cliente\",\"clientPlural\":\"Clientes\",\"itemSingular\":\"Pedido\",\"primaryAction\":\"Emitir y cobrar\",\"verticalMenuTitle\":\"Herramientas de manufactura\"}",
                DefaultTaxAffectation = TaxAffectation.GRAVADO.ToString(),
                DefaultSeriesJson = "[\"B001\",\"F001\"]",
                CustomFieldsSchemaJson = "{\"numeroPedido\":\"Número de pedido\",\"ordenProduccion\":\"Orden de producción\"}"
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
                existingProfile.Description = profile.Description;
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
                Slug = "constructora-demo",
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

            foreach (var (email, nombre, rol, passwordKey) in DevRoleAccounts)
            {
                _db.Users.Add(new User
                {
                    Id = EntityBase.NewId(),
                    CompanyId = DevCompanyId,
                    Email = email,
                    PasswordHash = _hasher.Hash(GetDevelopmentPassword(passwordKey)),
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

        await EnsureDevelopmentRoleAccountsAsync(ct);
        await EnsureDevelopmentSuperAdminAsync(ct);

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
        await EnsureDemoReceiptAsync(now, ct);
    }

    private async Task EnsureDevelopmentSuperAdminAsync(CancellationToken ct)
    {
        var password = GetDevelopmentPassword(DevSuperAdminPasswordKey);
        var user = await _db.Users.IgnoreQueryFilters()
            .FirstOrDefaultAsync(item => item.Email == DevSuperAdminEmail, ct);
        if (user is null)
        {
            user = new User { Id = EntityBase.NewId(), Email = DevSuperAdminEmail };
            _db.Users.Add(user);
        }

        user.CompanyId = DevCompanyId;
        user.DefaultCompanyId = DevCompanyId;
        user.Email = DevSuperAdminEmail;
        user.FullName = "SuperAdmin de Desarrollo";
        user.Role = UserRole.Admin;
        user.PlatformRole = PlatformRole.PlatformAdmin;
        user.IsActive = true;
        user.DeletedAtUtc = null;
        if (string.IsNullOrWhiteSpace(user.PasswordHash)
            || !_hasher.Verify(password, user.PasswordHash))
        {
            user.PasswordHash = _hasher.Hash(password);
        }

        var membership = await _db.CompanyMemberships.IgnoreQueryFilters()
            .FirstOrDefaultAsync(item => item.UserId == user.Id && item.CompanyId == DevCompanyId, ct);
        if (membership is null)
        {
            _db.CompanyMemberships.Add(new CompanyMembership
            {
                Id = EntityBase.NewId(),
                UserId = user.Id,
                CompanyId = DevCompanyId,
                Role = UserRole.Admin,
                IsDefault = true,
                IsActive = true
            });
        }
        else
        {
            membership.Role = UserRole.Admin;
            membership.IsDefault = true;
            membership.IsActive = true;
        }

        await _db.SaveChangesAsync(ct);
    }

    private async Task EnsureDevelopmentRoleAccountsAsync(CancellationToken ct)
    {
        foreach (var (email, name, role, passwordKey) in DevRoleAccounts)
        {
            var password = GetDevelopmentPassword(passwordKey);
            var user = await _db.Users.IgnoreQueryFilters()
                .FirstOrDefaultAsync(item => item.Email == email, ct);
            if (user is null)
            {
                user = new User { Id = EntityBase.NewId(), Email = email };
                _db.Users.Add(user);
            }

            user.CompanyId = DevCompanyId;
            user.DefaultCompanyId = DevCompanyId;
            user.Email = email;
            user.FullName = name;
            user.Role = role;
            user.PlatformRole = PlatformRole.None;
            user.IsActive = true;
            user.DeletedAtUtc = null;
            if (string.IsNullOrWhiteSpace(user.PasswordHash) || !_hasher.Verify(password, user.PasswordHash))
            {
                user.PasswordHash = _hasher.Hash(password);
            }

            var membership = await _db.CompanyMemberships.IgnoreQueryFilters()
                .FirstOrDefaultAsync(item => item.UserId == user.Id && item.CompanyId == DevCompanyId, ct);
            if (membership is null)
            {
                _db.CompanyMemberships.Add(new CompanyMembership
                {
                    Id = EntityBase.NewId(),
                    UserId = user.Id,
                    CompanyId = DevCompanyId,
                    Role = role,
                    IsDefault = true,
                    IsActive = true
                });
            }
            else
            {
                membership.Role = role;
                membership.IsDefault = true;
                membership.IsActive = true;
            }
        }

        await _db.SaveChangesAsync(ct);
    }

    private string GetDevelopmentPassword(string key)
    {
        var password = _configuration[key];
        if (string.IsNullOrWhiteSpace(password))
        {
            throw new InvalidOperationException($"{key} debe configurarse en el entorno Development.");
        }

        if (password.Length > 6)
        {
            throw new InvalidOperationException($"{key} no puede superar 6 caracteres.");
        }

        return password;
    }

    private async Task EnsureDemoReceiptAsync(DateTime now, CancellationToken ct)
    {
        var receipt = await _db.Receipts.IgnoreQueryFilters()
            .FirstOrDefaultAsync(item => item.CompanyId == DevCompanyId && item.LocalReceiptCode == DemoReceiptCode, ct);
        if (receipt is null)
        {
            var series = await _db.DocumentSeries.IgnoreQueryFilters()
                .FirstAsync(item => item.CompanyId == DevCompanyId && item.SeriesCode == "B001", ct);
            var account = await _db.FinancialAccounts.IgnoreQueryFilters()
                .FirstAsync(item => item.CompanyId == DevCompanyId && item.Name == "Banco Principal", ct);
            var issuer = await _db.Users.IgnoreQueryFilters()
                .FirstAsync(item => item.CompanyId == DevCompanyId && item.Email == "admin@facturalo.pe", ct);

            receipt = new Receipt
            {
                Id = EntityBase.NewId(),
                CompanyId = DevCompanyId,
                DocumentSeriesId = series.Id,
                DocumentType = DocumentType.BOLETA,
                SeriesCode = series.SeriesCode,
                FullNumber = "B001-DEV-000001",
                LocalReceiptCode = DemoReceiptCode,
                ClientDocumentType = ClientDocumentType.SIN_DOCUMENTO,
                ClientName = "CLIENTE DE PRUEBA",
                IssuedAtUtc = now.AddDays(-1),
                CurrencyIso = "PEN",
                CurrencyDecimals = 2,
                TaxMode = TaxMode.IMPUESTO_ANADIDO,
                TaxRateBps = 1800,
                TaxableAmountMinor = 10000,
                TaxAmountMinor = 1800,
                TotalAmountMinor = 11800,
                AmountInWords = "Ciento dieciocho con 00/100 soles",
                PaymentCondition = PaymentCondition.CONTADO,
                Status = ReceiptStatus.EMITIDO,
                TaxStatus = TaxStatus.EMITIDO_INTERNO,
                SunatEnvironment = SunatEnvironment.BETA,
                SunatResponseCode = "DEV-000",
                SunatHumanMessage = "Comprobante de prueba local; no fue enviado a SUNAT.",
                IssuedByUserId = issuer.Id,
                IsDemo = true,
                Items =
                [
                    new ReceiptItem
                    {
                        Id = EntityBase.NewId(),
                        LineOrder = 1,
                        Description = "Servicio de prueba de desarrollo",
                        Unit = "und",
                        Quantity = 1,
                        UnitPriceMinor = 10000,
                        TaxAffectation = TaxAffectation.GRAVADO,
                        TaxAffectationSunatCode = "10",
                        TaxAmountMinor = 1800,
                        LineTotalMinor = 11800
                    }
                ],
                Payments =
                [
                    new ReceiptPayment
                    {
                        Id = EntityBase.NewId(),
                        FinancialAccountId = account.Id,
                        PaymentMethod = PaymentMethod.TRANSFERENCIA,
                        AmountMinor = 11800,
                        TenderedAmountMinor = 11800,
                        PaidAtUtc = now.AddDays(-1)
                    }
                ]
            };
            _db.Receipts.Add(receipt);
        }
        else if (!receipt.IsDemo)
        {
            throw new InvalidOperationException("El código reservado para el comprobante de prueba ya pertenece a un registro no demo.");
        }

        var issueDate = now.AddDays(-1).ToString("yyyy-MM-dd");
        receipt.XmlUrl = await EnsureFiscalFileAsync(
            receipt.XmlUrl,
            $"<?xml version=\"1.0\" encoding=\"UTF-8\"?><Invoice><ID>B001-DEV-000001</ID><IssueDate>{issueDate}</IssueDate><Note>Archivo XML de prueba local. No enviado a SUNAT.</Note></Invoice>",
            ct);
        receipt.CdrUrl = await EnsureFiscalFileAsync(
            receipt.CdrUrl,
            "<?xml version=\"1.0\" encoding=\"UTF-8\"?><ApplicationResponse><ResponseCode>DEV-000</ResponseCode><Description>Respuesta CDR de prueba local; no emitida por SUNAT.</Description></ApplicationResponse>",
            ct);

        await _db.SaveChangesAsync(ct);
    }

    private async Task<string> EnsureFiscalFileAsync(string? currentFileName, string content, CancellationToken ct)
    {
        if (!string.IsNullOrWhiteSpace(currentFileName))
        {
            await using var existing = await _fileStorage.OpenPrivateReadAsync(
                DevCompanyId, "fiscal", currentFileName, ct);
            if (existing is not null)
            {
                return currentFileName;
            }
        }

        await using var stream = new MemoryStream(Encoding.UTF8.GetBytes(content));
        return await _fileStorage.SavePrivateAsync(stream, DevCompanyId, "fiscal", ".xml", ct);
    }
}
