using Quotes.Domain.Common;
using Quotes.Domain.Enums;

namespace Quotes.Domain.Entities.Settings;

/// <summary>
/// Perfil fiscal y comercial del negocio (uno por empresa).
/// </summary>
public class BusinessProfile : SyncEntityBase
{
    public string TradeName { get; set; } = string.Empty;
    public string LegalName { get; set; } = string.Empty;
    public string TaxIdLabel { get; set; } = "RUC";
    public string TaxIdNumber { get; set; } = string.Empty;
    public string? LogoUrl { get; set; }
    public string? SignatureUrl { get; set; }
    public string? Phone { get; set; }
    public string? WhatsApp { get; set; }
    public string? Email { get; set; }
    public string? Address { get; set; }
    public string? Ubigeo { get; set; }
    public string? Department { get; set; }
    public string? Province { get; set; }
    public string? District { get; set; }
    public string EstablishmentCode { get; set; } = "0000";
    public TaxAffectation DefaultTaxAffectation { get; set; } = TaxAffectation.GRAVADO;
    public string? Website { get; set; }
    public string? ManagerName { get; set; }
    public string? ManagerTitle { get; set; }
    public string? BankInfoJson { get; set; }
    public string BrandPrimaryHex { get; set; } = "#1F4E79";
    public string CountryCode { get; set; } = "PE";
    public string CurrencyIso { get; set; } = "PEN";
    public int CurrencyDecimals { get; set; } = 2;
    public TaxMode TaxMode { get; set; } = TaxMode.IMPUESTO_ANADIDO;
    public int TaxRateBps { get; set; } = 1800;
    public long BoletaIdThresholdMinor { get; set; } = 70000;
    public string? PdfPreferencesJson { get; set; }
    public int TicketWidthMm { get; set; } = 80;
}

public class CommercialCondition : SyncEntityBase
{
    public string Title { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;
    public int DisplayOrder { get; set; }
    public bool IsDefault { get; set; }
    public bool IsActive { get; set; } = true;
}

public class IndustryProfile
{
    public string Code { get; set; } = string.Empty;
    public string DisplayName { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string DefaultModulesJson { get; set; } = "[]";
    public string LabelsJson { get; set; } = "{}";
    public string DefaultTaxAffectation { get; set; } = string.Empty;
    public string DefaultSeriesJson { get; set; } = "[]";
    public string CustomFieldsSchemaJson { get; set; } = "{}";
}

public class CompanyModule : SyncEntityBase
{
    public string ModuleCode { get; set; } = string.Empty;
    public bool IsEnabled { get; set; }
    public string? ConfigJson { get; set; }
    public int? MonthlyReceiptLimit { get; set; }
}

public class SystemAlert : SyncEntityBase
{
    public string AlertType { get; set; } = string.Empty;
    public string Severity { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string? ActionUrl { get; set; }
    public bool IsRead { get; set; }
    public DateTime? ResolvedAtUtc { get; set; }
}
