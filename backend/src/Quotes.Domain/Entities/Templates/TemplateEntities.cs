using Quotes.Domain.Common;
using Quotes.Domain.Enums;

namespace Quotes.Domain.Entities.Templates;

public class ServiceTemplate : SyncEntityBase
{
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? CategoryName { get; set; }
    public bool IsActive { get; set; } = true;
    public bool IsDemo { get; set; }

    public ICollection<TemplateVariable> Variables { get; set; } = new List<TemplateVariable>();
    public ICollection<TemplateItem> Items { get; set; } = new List<TemplateItem>();
    public ICollection<TemplateItemDependency> Dependencies { get; set; } = new List<TemplateItemDependency>();
    public ICollection<TemplateCondition> Conditions { get; set; } = new List<TemplateCondition>();
}

public class TemplateVariable : EntityBase
{
    public Guid ServiceTemplateId { get; set; }
    public string Key { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string Unit { get; set; } = "m";
    public bool IsDerived { get; set; }
    public string? Formula { get; set; }
    public decimal DefaultValue { get; set; }
    public decimal? MinValue { get; set; }
    public decimal? MaxValue { get; set; }
    public int DisplayOrder { get; set; }
}

public class TemplateItem : EntityBase
{
    public Guid ServiceTemplateId { get; set; }
    public Guid? ProductId { get; set; }
    public string Name { get; set; } = string.Empty;
    public ConceptType ConceptType { get; set; } = ConceptType.MATERIAL;
    public InclusionRule InclusionRule { get; set; } = InclusionRule.OBLIGATORIO;
    public string Unit { get; set; } = "und";
    public string? QuantityFormula { get; set; }
    public decimal DefaultQuantity { get; set; }
    public bool ApplyWaste { get; set; }
    public int WasteBps { get; set; }
    public RoundingMode RoundingMode { get; set; } = RoundingMode.NONE;
    public decimal? CommercialStep { get; set; }
    public int? RoundingDecimals { get; set; }
    public long DefaultUnitPriceMinor { get; set; }
    public TaxAffectation TaxAffectation { get; set; } = TaxAffectation.GRAVADO;
    public bool IsEligibleForGlobalDiscount { get; set; } = true;
    public int DisplayOrder { get; set; }
}

public class TemplateItemDependency : EntityBase
{
    public Guid ServiceTemplateId { get; set; }
    public Guid SourceItemId { get; set; }
    public Guid DependentItemId { get; set; }
    public string RelationType { get; set; } = "OBLIGATORIA"; // OBLIGATORIA | OPCIONAL | INDEPENDIENTE
    public string? FactorOrFormula { get; set; }
    public bool IsMandatory { get; set; } = true;
    public string UpdatePolicy { get; set; } = "AUTO_EXCLUDE"; // AUTO_EXCLUDE | KEEP
}

public class TemplateCondition : EntityBase
{
    public Guid ServiceTemplateId { get; set; }
    public Guid? CommercialConditionId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;
    public int DisplayOrder { get; set; }
}
