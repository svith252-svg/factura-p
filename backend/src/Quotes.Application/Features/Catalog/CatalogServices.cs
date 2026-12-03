using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Domain.Entities.Catalog;
using Quotes.Domain.Enums;

namespace Quotes.Application.Features.Catalog;

public sealed record CategoryUpsertRequest(string Name, string? Description, bool IsActive);

public sealed record CategoryDto(Guid Id, string Name, string? Description, bool IsActive, int Version,
    DateTime UpdatedAtUtc, DateTime? DeletedAtUtc)
{
    public static CategoryDto From(Category c) =>
        new(c.Id, c.Name, c.Description, c.IsActive, c.Version, c.UpdatedAtUtc, c.DeletedAtUtc);
}

public sealed class CategoryUpsertRequestValidator : AbstractValidator<CategoryUpsertRequest>
{
    public CategoryUpsertRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(120).WithName("Nombre");
        RuleFor(x => x.Description).MaximumLength(500).WithName("Descripcion");
    }
}

public sealed class CategoriesService : MasterDataService<Category, CategoryUpsertRequest, CategoryDto>
{
    public CategoriesService(IAppDbContext db, ICurrentUser currentUser, IValidator<CategoryUpsertRequest> validator)
        : base(db, currentUser, validator)
    {
    }

    protected override DbSet<Category> Set => Db.Categories;
    protected override string EntityLabel => "categoria";
    protected override CategoryDto ToDto(Category entity) => CategoryDto.From(entity);

    protected override void Apply(Category entity, CategoryUpsertRequest r, bool isNew)
    {
        entity.Name = r.Name.Trim();
        entity.Description = Clean(r.Description);
        entity.IsActive = r.IsActive;
    }

    protected override async Task EnsureBusinessRulesAsync(Category entity, bool isNew, CancellationToken ct)
    {
        if (await Db.Categories.AnyAsync(c => c.Id != entity.Id && c.Name == entity.Name, ct))
        {
            throw AppException.Conflict("CATEGORY_NAME_DUPLICATED", "Ya existe una categoria con ese nombre.");
        }
    }

    protected override IQueryable<Category> ApplySearch(IQueryable<Category> query, string search) =>
        query.Where(c => c.Name.Contains(search));

    protected override IOrderedQueryable<Category> ApplyOrder(IQueryable<Category> query) =>
        query.OrderBy(c => c.Name).ThenBy(c => c.Id);
}

public sealed record ProductUpsertRequest(
    Guid? CategoryId,
    string? Code,
    string Name,
    string? Description,
    string Unit,
    long PurchasePriceMinor,
    long SalePriceMinor,
    TaxAffectation TaxAffectation,
    int DefaultWasteBps,
    decimal? CommercialYield,
    decimal? CommercialStep,
    bool IsActive);

public sealed record ProductDto(
    Guid Id,
    Guid? CategoryId,
    string? Code,
    string Name,
    string? Description,
    string Unit,
    long PurchasePriceMinor,
    long SalePriceMinor,
    TaxAffectation TaxAffectation,
    int DefaultWasteBps,
    decimal? CommercialYield,
    decimal? CommercialStep,
    bool IsActive,
    int Version,
    DateTime UpdatedAtUtc,
    DateTime? DeletedAtUtc)
{
    public static ProductDto From(Product p) => new(p.Id, p.CategoryId, p.Code, p.Name, p.Description, p.Unit,
        p.PurchasePriceMinor, p.SalePriceMinor, p.TaxAffectation, p.DefaultWasteBps, p.CommercialYield,
        p.CommercialStep, p.IsActive, p.Version, p.UpdatedAtUtc, p.DeletedAtUtc);
}

public sealed class ProductUpsertRequestValidator : AbstractValidator<ProductUpsertRequest>
{
    public ProductUpsertRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(200).WithName("Nombre");
        RuleFor(x => x.Code).MaximumLength(50).WithName("Codigo");
        RuleFor(x => x.Description).MaximumLength(1000).WithName("Descripcion");
        RuleFor(x => x.Unit).NotEmpty().MaximumLength(20).WithName("Unidad");
        RuleFor(x => x.PurchasePriceMinor).GreaterThanOrEqualTo(0).WithName("Precio de compra");
        RuleFor(x => x.SalePriceMinor).GreaterThanOrEqualTo(0).WithName("Precio de venta");
        RuleFor(x => x.TaxAffectation).IsInEnum().WithName("Afectacion tributaria");
        RuleFor(x => x.DefaultWasteBps).InclusiveBetween(0, 10000)
            .WithMessage("La merma debe estar entre 0 y 100 por ciento.");
        RuleFor(x => x.CommercialYield).GreaterThan(0).When(x => x.CommercialYield.HasValue).WithName("Rendimiento comercial");
        RuleFor(x => x.CommercialStep).GreaterThan(0).When(x => x.CommercialStep.HasValue).WithName("Paso comercial");
    }
}

public sealed class ProductsService : MasterDataService<Product, ProductUpsertRequest, ProductDto>
{
    public ProductsService(IAppDbContext db, ICurrentUser currentUser, IValidator<ProductUpsertRequest> validator)
        : base(db, currentUser, validator)
    {
    }

    protected override DbSet<Product> Set => Db.Products;
    protected override string EntityLabel => "producto";
    protected override ProductDto ToDto(Product entity) => ProductDto.From(entity);

    protected override void Apply(Product entity, ProductUpsertRequest r, bool isNew)
    {
        entity.CategoryId = r.CategoryId;
        entity.Code = Clean(r.Code)?.ToUpperInvariant();
        entity.Name = r.Name.Trim();
        entity.Description = Clean(r.Description);
        entity.Unit = r.Unit.Trim();
        entity.PurchasePriceMinor = r.PurchasePriceMinor;
        entity.SalePriceMinor = r.SalePriceMinor;
        entity.TaxAffectation = r.TaxAffectation;
        entity.DefaultWasteBps = r.DefaultWasteBps;
        entity.CommercialYield = r.CommercialYield;
        entity.CommercialStep = r.CommercialStep;
        entity.IsActive = r.IsActive;
    }

    protected override async Task EnsureBusinessRulesAsync(Product entity, bool isNew, CancellationToken ct)
    {
        if (entity.CategoryId.HasValue && !await Db.Categories.AnyAsync(c => c.Id == entity.CategoryId, ct))
        {
            throw AppException.BadRequest("CATEGORY_NOT_FOUND", "La categoria seleccionada no existe.");
        }

        if (entity.Code is not null && await Db.Products.AnyAsync(p => p.Id != entity.Id && p.Code == entity.Code, ct))
        {
            throw AppException.Conflict("PRODUCT_CODE_DUPLICATED", "Ya existe un producto con ese codigo.");
        }
    }

    protected override IQueryable<Product> ApplySearch(IQueryable<Product> query, string search) =>
        query.Where(p => p.Name.Contains(search) || (p.Code != null && p.Code.Contains(search)));

    protected override IOrderedQueryable<Product> ApplyOrder(IQueryable<Product> query) =>
        query.OrderBy(p => p.Name).ThenBy(p => p.Id);
}
