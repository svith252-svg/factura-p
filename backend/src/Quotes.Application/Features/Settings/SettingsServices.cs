using System.Text.RegularExpressions;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Entities.Settings;
using Quotes.Domain.Enums;

namespace Quotes.Application.Features.Settings;

public sealed record CommercialConditionUpsertRequest(string Title, string Body, int DisplayOrder, bool IsDefault, bool IsActive);

public sealed record CommercialConditionDto(Guid Id, string Title, string Body, int DisplayOrder, bool IsDefault,
    bool IsActive, int Version, DateTime UpdatedAtUtc, DateTime? DeletedAtUtc)
{
    public static CommercialConditionDto From(CommercialCondition c) => new(c.Id, c.Title, c.Body, c.DisplayOrder,
        c.IsDefault, c.IsActive, c.Version, c.UpdatedAtUtc, c.DeletedAtUtc);
}

public sealed class CommercialConditionUpsertRequestValidator : AbstractValidator<CommercialConditionUpsertRequest>
{
    public CommercialConditionUpsertRequestValidator()
    {
        RuleFor(x => x.Title).NotEmpty().MaximumLength(150).WithName("Titulo");
        RuleFor(x => x.Body).NotEmpty().MaximumLength(4000).WithName("Contenido");
        RuleFor(x => x.DisplayOrder).GreaterThanOrEqualTo(0).WithName("Orden");
    }
}

public sealed class CommercialConditionsService
    : MasterDataService<CommercialCondition, CommercialConditionUpsertRequest, CommercialConditionDto>
{
    public CommercialConditionsService(IAppDbContext db, ICurrentUser currentUser,
        IValidator<CommercialConditionUpsertRequest> validator) : base(db, currentUser, validator)
    {
    }

    protected override DbSet<CommercialCondition> Set => Db.CommercialConditions;
    protected override string EntityLabel => "condicion comercial";
    protected override CommercialConditionDto ToDto(CommercialCondition entity) => CommercialConditionDto.From(entity);

    protected override void Apply(CommercialCondition entity, CommercialConditionUpsertRequest r, bool isNew)
    {
        entity.Title = r.Title.Trim();
        entity.Body = r.Body.Trim();
        entity.DisplayOrder = r.DisplayOrder;
        entity.IsDefault = r.IsDefault;
        entity.IsActive = r.IsActive;
    }

    protected override IQueryable<CommercialCondition> ApplySearch(IQueryable<CommercialCondition> query, string search) =>
        query.Where(c => c.Title.Contains(search) || c.Body.Contains(search));

    protected override IOrderedQueryable<CommercialCondition> ApplyOrder(IQueryable<CommercialCondition> query) =>
        query.OrderBy(c => c.DisplayOrder).ThenBy(c => c.Title).ThenBy(c => c.Id);
}

public sealed record DocumentSeriesUpsertRequest(DocumentType DocumentType, string SeriesCode, bool IsDefault,
    bool IsElectronic, bool IsActive);

public sealed record DocumentSeriesDto(Guid Id, DocumentType DocumentType, string SeriesCode, long LastCorrelative,
    bool IsDefault, bool IsElectronic, bool IsActive, int Version, DateTime UpdatedAtUtc, DateTime? DeletedAtUtc)
{
    public static DocumentSeriesDto From(DocumentSeries s) => new(s.Id, s.DocumentType, s.SeriesCode,
        s.LastCorrelative, s.IsDefault, s.IsElectronic, s.IsActive, s.Version, s.UpdatedAtUtc, s.DeletedAtUtc);
}

public sealed partial class DocumentSeriesUpsertRequestValidator : AbstractValidator<DocumentSeriesUpsertRequest>
{
    public DocumentSeriesUpsertRequestValidator()
    {
        RuleFor(x => x.DocumentType).IsInEnum().WithName("Tipo de comprobante");
        RuleFor(x => x.SeriesCode).Matches(CodigoSerie())
            .WithMessage("La serie debe tener 4 caracteres en mayusculas o numeros (ej. B001).");
    }

    [GeneratedRegex("^[A-Z0-9]{4}$")]
    private static partial Regex CodigoSerie();
}

public sealed class DocumentSeriesService : MasterDataService<DocumentSeries, DocumentSeriesUpsertRequest, DocumentSeriesDto>
{
    public DocumentSeriesService(IAppDbContext db, ICurrentUser currentUser, IValidator<DocumentSeriesUpsertRequest> validator)
        : base(db, currentUser, validator)
    {
    }

    protected override DbSet<DocumentSeries> Set => Db.DocumentSeries;
    protected override string EntityLabel => "serie de comprobantes";
    protected override DocumentSeriesDto ToDto(DocumentSeries entity) => DocumentSeriesDto.From(entity);

    protected override void Apply(DocumentSeries entity, DocumentSeriesUpsertRequest r, bool isNew)
    {
        // Una serie con comprobantes emitidos no puede cambiar de tipo ni de codigo (inmutabilidad historica).
        if (!isNew && entity.LastCorrelative > 0 &&
            (entity.DocumentType != r.DocumentType || entity.SeriesCode != r.SeriesCode))
        {
            throw AppException.Conflict("SERIES_IN_USE", "La serie ya tiene comprobantes emitidos; no se puede cambiar su tipo ni su codigo.");
        }

        entity.DocumentType = r.DocumentType;
        entity.SeriesCode = r.SeriesCode;
        entity.IsDefault = r.IsDefault;
        entity.IsElectronic = r.IsElectronic;
        entity.IsActive = r.IsActive;
    }

    protected override async Task EnsureBusinessRulesAsync(DocumentSeries entity, bool isNew, CancellationToken ct)
    {
        if (await Db.DocumentSeries.AnyAsync(s => s.Id != entity.Id && s.DocumentType == entity.DocumentType
                                                 && s.SeriesCode == entity.SeriesCode, ct))
        {
            throw AppException.Conflict("SERIES_DUPLICATED", "Ya existe una serie con ese codigo para el tipo de comprobante.");
        }

        if (entity.IsDefault)
        {
            // Solo una serie por defecto por tipo de comprobante.
            var otras = await Db.DocumentSeries
                .Where(s => s.Id != entity.Id && s.DocumentType == entity.DocumentType && s.IsDefault)
                .ToListAsync(ct);
            foreach (var otra in otras)
            {
                otra.IsDefault = false;
            }
        }
    }

    public override Task<int> DeleteAsync(Guid id, int? expectedVersion, bool tolerateMissing, CancellationToken ct) =>
        throw AppException.BadRequest("SERIES_DELETE_FORBIDDEN", "Las series no se eliminan; desactivalas para dejar de usarlas.");

    protected override IQueryable<DocumentSeries> ApplySearch(IQueryable<DocumentSeries> query, string search) =>
        query.Where(s => s.SeriesCode.Contains(search));

    protected override IOrderedQueryable<DocumentSeries> ApplyOrder(IQueryable<DocumentSeries> query) =>
        query.OrderBy(s => s.DocumentType).ThenBy(s => s.SeriesCode);
}
