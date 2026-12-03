using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Templates;
using Quotes.Domain.Enums;
using Quotes.Domain.Services.DagValidator;
using Quotes.Domain.Services.FormulaEngine;

namespace Quotes.Application.Features.Templates;

public sealed record TemplateVariableInput(
    Guid? Id,
    string Key,
    string Label,
    string Unit,
    bool IsDerived,
    string? Formula,
    decimal DefaultValue,
    decimal? MinValue,
    decimal? MaxValue,
    int DisplayOrder);

public sealed record TemplateItemInput(
    Guid? Id,
    Guid? ProductId,
    string Name,
    ConceptType ConceptType,
    InclusionRule InclusionRule,
    string Unit,
    string? QuantityFormula,
    decimal DefaultQuantity,
    bool ApplyWaste,
    int WasteBps,
    RoundingMode RoundingMode,
    decimal? CommercialStep,
    int? RoundingDecimals,
    long DefaultUnitPriceMinor,
    TaxAffectation TaxAffectation,
    bool IsEligibleForGlobalDiscount,
    int DisplayOrder);

public sealed record TemplateDependencyInput(
    Guid? Id,
    Guid SourceItemId,
    Guid DependentItemId,
    string RelationType,
    string? FactorOrFormula,
    bool IsMandatory,
    string UpdatePolicy);

public sealed record TemplateConditionInput(
    Guid? Id,
    Guid? CommercialConditionId,
    string Title,
    string Body,
    int DisplayOrder);

public sealed record ServiceTemplateUpsertRequest(
    string Name,
    string? Description,
    string? CategoryName,
    bool IsActive,
    bool IsDemo,
    IReadOnlyList<TemplateVariableInput> Variables,
    IReadOnlyList<TemplateItemInput> Items,
    IReadOnlyList<TemplateDependencyInput> Dependencies,
    IReadOnlyList<TemplateConditionInput> Conditions);

public sealed record ServiceTemplateDto(
    Guid Id,
    string Name,
    string? Description,
    string? CategoryName,
    bool IsActive,
    bool IsDemo,
    IReadOnlyList<TemplateVariableInput> Variables,
    IReadOnlyList<TemplateItemInput> Items,
    IReadOnlyList<TemplateDependencyInput> Dependencies,
    IReadOnlyList<TemplateConditionInput> Conditions,
    int Version,
    DateTime UpdatedAtUtc,
    DateTime? DeletedAtUtc)
{
    public static ServiceTemplateDto From(ServiceTemplate t) => new(
        t.Id,
        t.Name,
        t.Description,
        t.CategoryName,
        t.IsActive,
        t.IsDemo,
        t.Variables.OrderBy(v => v.DisplayOrder)
            .Select(v => new TemplateVariableInput(v.Id, v.Key, v.Label, v.Unit, v.IsDerived, v.Formula, v.DefaultValue, v.MinValue, v.MaxValue, v.DisplayOrder))
            .ToList(),
        t.Items.OrderBy(i => i.DisplayOrder)
            .Select(i => new TemplateItemInput(i.Id, i.ProductId, i.Name, i.ConceptType, i.InclusionRule, i.Unit, i.QuantityFormula, i.DefaultQuantity, i.ApplyWaste, i.WasteBps, i.RoundingMode, i.CommercialStep, i.RoundingDecimals, i.DefaultUnitPriceMinor, i.TaxAffectation, i.IsEligibleForGlobalDiscount, i.DisplayOrder))
            .ToList(),
        t.Dependencies
            .Select(d => new TemplateDependencyInput(d.Id, d.SourceItemId, d.DependentItemId, d.RelationType, d.FactorOrFormula, d.IsMandatory, d.UpdatePolicy))
            .ToList(),
        t.Conditions.OrderBy(c => c.DisplayOrder)
            .Select(c => new TemplateConditionInput(c.Id, c.CommercialConditionId, c.Title, c.Body, c.DisplayOrder))
            .ToList(),
        t.Version,
        t.UpdatedAtUtc,
        t.DeletedAtUtc);
}

public sealed record TemplateValidationResponse(bool IsValid, IReadOnlyList<Guid> TopologicalOrder);

public sealed class ServiceTemplateUpsertRequestValidator : AbstractValidator<ServiceTemplateUpsertRequest>
{
    public ServiceTemplateUpsertRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(200).WithName("Nombre de plantilla");
        RuleFor(x => x.Description).MaximumLength(1000);
        RuleFor(x => x.CategoryName).MaximumLength(120);
        RuleFor(x => x.Variables).NotNull();
        RuleFor(x => x.Items).NotNull();
        RuleFor(x => x.Dependencies).NotNull();
        RuleFor(x => x.Conditions).NotNull();
    }
}

public sealed class TemplatesService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _currentUser;
    private readonly IDateTimeProvider _clock;
    private readonly IValidator<ServiceTemplateUpsertRequest> _validator;

    public TemplatesService(
        IAppDbContext db,
        ICurrentUser currentUser,
        IDateTimeProvider clock,
        IValidator<ServiceTemplateUpsertRequest> validator)
    {
        _db = db;
        _currentUser = currentUser;
        _clock = clock;
        _validator = validator;
    }

    private Guid CompanyId =>
        _currentUser.CompanyId ?? throw AppException.Unauthorized("TENANT_REQUIRED", "No se pudo identificar la empresa.");

    public async Task<PagedResult<ServiceTemplateDto>> ListAsync(string? search, int page, int pageSize, CancellationToken ct)
    {
        page = Math.Max(page, 1);
        pageSize = Math.Clamp(pageSize, 1, 200);

        IQueryable<ServiceTemplate> query = _db.ServiceTemplates
            .AsNoTracking()
            .Include(t => t.Variables)
            .Include(t => t.Items)
            .Include(t => t.Dependencies)
            .Include(t => t.Conditions);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(t => t.Name.Contains(term) || (t.CategoryName != null && t.CategoryName.Contains(term)));
        }

        var total = await query.CountAsync(ct);
        var items = await query.OrderBy(t => t.Name).ThenBy(t => t.Id)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);

        return new PagedResult<ServiceTemplateDto>(items.Select(ServiceTemplateDto.From).ToList(), page, pageSize, total);
    }

    public async Task<ServiceTemplateDto> GetAsync(Guid id, CancellationToken ct)
    {
        var entity = await _db.ServiceTemplates.AsNoTracking()
            .Include(t => t.Variables)
            .Include(t => t.Items)
            .Include(t => t.Dependencies)
            .Include(t => t.Conditions)
            .FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw AppException.NotFound("No se encontro la plantilla solicitada.");

        return ServiceTemplateDto.From(entity);
    }

    public async Task<TemplateValidationResponse> ValidateAsync(ServiceTemplateUpsertRequest request, CancellationToken ct)
    {
        await _validator.ValidateAndThrowAsync(request, ct);
        var order = ValidateTemplateGraphAndFormulas(request);
        return new TemplateValidationResponse(true, order);
    }

    public async Task<ServiceTemplateDto> CreateAsync(Guid? id, ServiceTemplateUpsertRequest request, CancellationToken ct)
    {
        await _validator.ValidateAndThrowAsync(request, ct);
        ValidateTemplateGraphAndFormulas(request);

        var newId = id ?? EntityBase.NewId();
        if (await _db.ServiceTemplates.IgnoreQueryFilters().AnyAsync(t => t.Id == newId, ct))
        {
            throw AppException.Conflict("DUPLICATE_ID", $"Ya existe una plantilla con el identificador {newId}.");
        }

        var entity = new ServiceTemplate { Id = newId, CompanyId = CompanyId };
        ApplyDetails(entity, request);
        _db.ServiceTemplates.Add(entity);
        await _db.SaveChangesAsync(ct);
        return ServiceTemplateDto.From(entity);
    }

    public async Task<ServiceTemplateDto> UpdateAsync(Guid id, ServiceTemplateUpsertRequest request, int? expectedVersion, CancellationToken ct)
    {
        await _validator.ValidateAndThrowAsync(request, ct);
        ValidateTemplateGraphAndFormulas(request);

        var entity = await _db.ServiceTemplates
            .Include(t => t.Variables)
            .Include(t => t.Items)
            .Include(t => t.Dependencies)
            .Include(t => t.Conditions)
            .FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw AppException.NotFound("No se encontro la plantilla solicitada.");

        if (expectedVersion.HasValue && expectedVersion.Value != entity.Version)
        {
            throw AppException.VersionConflict(entity.Version);
        }

        // Eliminar dependencias antes de reemplazar items para evitar conflictos FK en SQL Server.
        _db.TemplateItemDependencies.RemoveRange(entity.Dependencies);
        _db.TemplateVariables.RemoveRange(entity.Variables);
        _db.TemplateItems.RemoveRange(entity.Items);
        _db.TemplateConditions.RemoveRange(entity.Conditions);
        entity.Dependencies.Clear();
        entity.Variables.Clear();
        entity.Items.Clear();
        entity.Conditions.Clear();

        ApplyDetails(entity, request);
        await _db.SaveChangesAsync(ct);
        return ServiceTemplateDto.From(entity);
    }

    public async Task<ServiceTemplateDto> UpsertAsync(Guid id, ServiceTemplateUpsertRequest request, int? baseVersion, CancellationToken ct)
    {
        var meta = await _db.ServiceTemplates.IgnoreQueryFilters()
            .Where(t => t.Id == id)
            .Select(t => new { t.CompanyId, t.DeletedAtUtc })
            .FirstOrDefaultAsync(ct);

        if (meta is null) return await CreateAsync(id, request, ct);
        if (meta.CompanyId != CompanyId) throw AppException.Forbidden("La plantilla no pertenece a tu empresa.");
        if (meta.DeletedAtUtc is not null) throw AppException.Conflict("ENTITY_DELETED", "La plantilla fue eliminada.");
        return await UpdateAsync(id, request, baseVersion, ct);
    }

    public async Task<int> DeleteAsync(Guid id, int? expectedVersion, bool tolerateMissing, CancellationToken ct)
    {
        var entity = await _db.ServiceTemplates.IgnoreQueryFilters()
            .FirstOrDefaultAsync(t => t.Id == id && t.CompanyId == CompanyId, ct);

        if (entity is null || entity.DeletedAtUtc is not null)
        {
            if (tolerateMissing) return entity?.Version ?? 0;
            throw AppException.NotFound("No se encontro la plantilla solicitada.");
        }

        if (expectedVersion.HasValue && expectedVersion.Value != entity.Version)
        {
            throw AppException.VersionConflict(entity.Version);
        }

        entity.DeletedAtUtc = _clock.UtcNow;
        await _db.SaveChangesAsync(ct);
        return entity.Version;
    }

    private static IReadOnlyList<Guid> ValidateTemplateGraphAndFormulas(ServiceTemplateUpsertRequest request)
    {
        var variableKeys = new HashSet<string>(StringComparer.Ordinal);
        foreach (var v in request.Variables)
        {
            if (!variableKeys.Add(v.Key))
            {
                throw AppException.BadRequest("DUPLICATE_VARIABLE_KEY", $"La variable '{v.Key}' esta duplicada en la plantilla.");
            }
        }

        foreach (var v in request.Variables.Where(x => x.IsDerived))
        {
            if (string.IsNullOrWhiteSpace(v.Formula))
            {
                throw AppException.BadRequest("FORMULA_REQUIRED", $"La variable derivada '{v.Key}' requiere una formula.");
            }
            AstFormulaEvaluator.ValidateSyntax(v.Formula, variableKeys);
        }

        var itemNodes = new List<DagNode>(request.Items.Count);
        var itemIdMap = new Dictionary<Guid, Guid>();
        foreach (var item in request.Items)
        {
            var itemId = item.Id is { } raw && raw != Guid.Empty ? raw : EntityBase.NewId();
            if (!string.IsNullOrWhiteSpace(item.QuantityFormula))
            {
                AstFormulaEvaluator.ValidateSyntax(item.QuantityFormula, variableKeys);
            }
            itemNodes.Add(new DagNode(itemId, item.Name, item.DisplayOrder));
            if (item.Id.HasValue && item.Id.Value != Guid.Empty)
            {
                itemIdMap[item.Id.Value] = itemId;
            }
        }

        var depIdentifiers = new HashSet<string>(variableKeys, StringComparer.Ordinal)
        {
            "origen_cantidad",
            "source_qty"
        };

        var edges = new List<DagEdge>(request.Dependencies.Count);
        foreach (var dep in request.Dependencies)
        {
            if (!string.IsNullOrWhiteSpace(dep.FactorOrFormula))
            {
                AstFormulaEvaluator.ValidateSyntax(dep.FactorOrFormula, depIdentifiers);
            }
            var src = itemIdMap.TryGetValue(dep.SourceItemId, out var s) ? s : dep.SourceItemId;
            var dst = itemIdMap.TryGetValue(dep.DependentItemId, out var d) ? d : dep.DependentItemId;
            edges.Add(new DagEdge(src, dst));
        }

        return DagCycleDetector.SortTopologically(itemNodes, edges);
    }

    private static void ApplyDetails(ServiceTemplate entity, ServiceTemplateUpsertRequest r)
    {
        entity.Name = r.Name.Trim();
        entity.Description = string.IsNullOrWhiteSpace(r.Description) ? null : r.Description.Trim();
        entity.CategoryName = string.IsNullOrWhiteSpace(r.CategoryName) ? null : r.CategoryName.Trim();
        entity.IsActive = r.IsActive;
        entity.IsDemo = r.IsDemo;

        foreach (var v in r.Variables)
        {
            entity.Variables.Add(new TemplateVariable
            {
                Id = v.Id is { } vid && vid != Guid.Empty ? vid : EntityBase.NewId(),
                ServiceTemplateId = entity.Id,
                Key = v.Key.Trim(),
                Label = v.Label.Trim(),
                Unit = v.Unit.Trim(),
                IsDerived = v.IsDerived,
                Formula = string.IsNullOrWhiteSpace(v.Formula) ? null : v.Formula.Trim(),
                DefaultValue = v.DefaultValue,
                MinValue = v.MinValue,
                MaxValue = v.MaxValue,
                DisplayOrder = v.DisplayOrder
            });
        }

        var itemIds = new HashSet<Guid>();
        foreach (var i in r.Items)
        {
            var itemId = i.Id is { } iid && iid != Guid.Empty ? iid : EntityBase.NewId();
            itemIds.Add(itemId);
            entity.Items.Add(new TemplateItem
            {
                Id = itemId,
                ServiceTemplateId = entity.Id,
                ProductId = i.ProductId,
                Name = i.Name.Trim(),
                ConceptType = i.ConceptType,
                InclusionRule = i.InclusionRule,
                Unit = i.Unit.Trim(),
                QuantityFormula = string.IsNullOrWhiteSpace(i.QuantityFormula) ? null : i.QuantityFormula.Trim(),
                DefaultQuantity = i.DefaultQuantity,
                ApplyWaste = i.ApplyWaste,
                WasteBps = i.WasteBps,
                RoundingMode = i.RoundingMode,
                CommercialStep = i.CommercialStep,
                RoundingDecimals = i.RoundingDecimals,
                DefaultUnitPriceMinor = i.DefaultUnitPriceMinor,
                TaxAffectation = i.TaxAffectation,
                IsEligibleForGlobalDiscount = i.IsEligibleForGlobalDiscount,
                DisplayOrder = i.DisplayOrder
            });
        }

        foreach (var d in r.Dependencies)
        {
            if (!itemIds.Contains(d.SourceItemId) || !itemIds.Contains(d.DependentItemId))
            {
                throw AppException.BadRequest("INVALID_DEPENDENCY", "La dependencia referencia un concepto inexistente en la plantilla.");
            }
            entity.Dependencies.Add(new TemplateItemDependency
            {
                Id = d.Id is { } did && did != Guid.Empty ? did : EntityBase.NewId(),
                ServiceTemplateId = entity.Id,
                SourceItemId = d.SourceItemId,
                DependentItemId = d.DependentItemId,
                RelationType = d.RelationType,
                FactorOrFormula = string.IsNullOrWhiteSpace(d.FactorOrFormula) ? null : d.FactorOrFormula.Trim(),
                IsMandatory = d.IsMandatory,
                UpdatePolicy = d.UpdatePolicy
            });
        }

        foreach (var c in r.Conditions)
        {
            entity.Conditions.Add(new TemplateCondition
            {
                Id = c.Id is { } cid && cid != Guid.Empty ? cid : EntityBase.NewId(),
                ServiceTemplateId = entity.Id,
                CommercialConditionId = c.CommercialConditionId,
                Title = c.Title.Trim(),
                Body = c.Body.Trim(),
                DisplayOrder = c.DisplayOrder
            });
        }
    }
}
