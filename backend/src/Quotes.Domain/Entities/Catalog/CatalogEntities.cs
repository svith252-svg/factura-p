using Quotes.Domain.Common;
using Quotes.Domain.Enums;

namespace Quotes.Domain.Entities.Catalog;

public class Category : SyncEntityBase
{
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public bool IsActive { get; set; } = true;
}

/// <summary>
/// Producto o servicio del catalogo. Los precios se guardan en unidades menores de la moneda del negocio.
/// </summary>
public class Product : SyncEntityBase
{
    public Guid? CategoryId { get; set; }
    public string? Code { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string Unit { get; set; } = "und";
    public long PurchasePriceMinor { get; set; }
    public long SalePriceMinor { get; set; }
    public TaxAffectation TaxAffectation { get; set; } = TaxAffectation.GRAVADO;
    public int DefaultWasteBps { get; set; }
    public decimal? CommercialYield { get; set; }
    public decimal? CommercialStep { get; set; }
    public bool IsActive { get; set; } = true;
}
