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
