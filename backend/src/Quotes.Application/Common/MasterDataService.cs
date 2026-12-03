using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Domain.Common;

namespace Quotes.Application.Common;

/// <summary>
/// Servicio base para datos maestros sincronizables: listado paginado, alta con UUIDv7 del cliente,
/// edicion con control de version optimista y borrado logico.
/// </summary>
public abstract class MasterDataService<TEntity, TRequest, TDto>
    where TEntity : SyncEntityBase, new()
{
    protected readonly IAppDbContext Db;
    protected readonly ICurrentUser CurrentUser;
    private readonly IValidator<TRequest> _validator;

    protected MasterDataService(IAppDbContext db, ICurrentUser currentUser, IValidator<TRequest> validator)
    {
        Db = db;
        CurrentUser = currentUser;
        _validator = validator;
    }

    protected abstract DbSet<TEntity> Set { get; }
    protected abstract string EntityLabel { get; }
    protected abstract void Apply(TEntity entity, TRequest request, bool isNew);
    protected abstract TDto ToDto(TEntity entity);
    protected abstract IQueryable<TEntity> ApplySearch(IQueryable<TEntity> query, string search);
    protected abstract IOrderedQueryable<TEntity> ApplyOrder(IQueryable<TEntity> query);

    protected virtual Task EnsureBusinessRulesAsync(TEntity entity, bool isNew, CancellationToken ct) => Task.CompletedTask;

    protected Guid CompanyId =>
        CurrentUser.CompanyId ?? throw AppException.Unauthorized("TENANT_REQUIRED", "No se pudo identificar la empresa del usuario.");

    public async Task<PagedResult<TDto>> ListAsync(string? search, int page, int pageSize, CancellationToken ct)
    {
        page = Math.Max(page, 1);
        pageSize = Math.Clamp(pageSize, 1, 200);

        IQueryable<TEntity> query = Set.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(search))
        {
            query = ApplySearch(query, search.Trim());
        }

        var total = await query.CountAsync(ct);
        var items = await ApplyOrder(query).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return new PagedResult<TDto>(items.Select(ToDto).ToList(), page, pageSize, total);
    }

    public async Task<TDto> GetAsync(Guid id, CancellationToken ct) => ToDto(await FindTrackedAsync(id, ct));

    public async Task<TDto> CreateAsync(Guid? id, TRequest request, CancellationToken ct)
    {
        await _validator.ValidateAndThrowAsync(request, ct);

        var newId = id ?? EntityBase.NewId();
        if (await Set.IgnoreQueryFilters().AnyAsync(e => e.Id == newId, ct))
        {
            throw AppException.Conflict("DUPLICATE_ID", $"Ya existe un registro con el identificador {newId}.");
        }

        var entity = new TEntity { Id = newId, CompanyId = CompanyId };
        Apply(entity, request, isNew: true);
        await EnsureBusinessRulesAsync(entity, isNew: true, ct);

        Set.Add(entity);
        await Db.SaveChangesAsync(ct);
        return ToDto(entity);
    }

    public async Task<TDto> UpdateAsync(Guid id, TRequest request, int? expectedVersion, CancellationToken ct)
    {
        await _validator.ValidateAndThrowAsync(request, ct);

        var entity = await FindTrackedAsync(id, ct);
        if (expectedVersion.HasValue && expectedVersion.Value != entity.Version)
        {
            throw AppException.VersionConflict(entity.Version);
        }

        Apply(entity, request, isNew: false);
        await EnsureBusinessRulesAsync(entity, isNew: false, ct);
        await Db.SaveChangesAsync(ct);
        return ToDto(entity);
    }

    /// <summary>
    /// Alta o edicion segun exista el Id. Usado por la sincronizacion offline.
    /// </summary>
    public async Task<TDto> UpsertAsync(Guid id, TRequest request, int? baseVersion, CancellationToken ct)
    {
        var existente = await Set.IgnoreQueryFilters()
            .Where(e => e.Id == id)
            .Select(e => new { e.CompanyId, e.DeletedAtUtc })
            .FirstOrDefaultAsync(ct);

        if (existente is null)
        {
            return await CreateAsync(id, request, ct);
        }

        if (existente.CompanyId != CompanyId)
        {
            throw AppException.Forbidden("El registro no pertenece a tu empresa.");
        }

        if (existente.DeletedAtUtc is not null)
        {
            throw AppException.Conflict("ENTITY_DELETED", $"El {EntityLabel} fue eliminado y ya no puede modificarse.");
        }

        return await UpdateAsync(id, request, baseVersion, ct);
    }

    /// <summary>
    /// Borrado logico. Si tolerateMissing es verdadero, un registro inexistente o ya eliminado
    /// se considera aplicado (idempotencia offline). Devuelve la version final.
    /// </summary>
    public virtual async Task<int> DeleteAsync(Guid id, int? expectedVersion, bool tolerateMissing, CancellationToken ct)
    {
        var entity = await Set.IgnoreQueryFilters()
            .FirstOrDefaultAsync(e => e.Id == id && e.CompanyId == CompanyId, ct);

        if (entity is null || entity.DeletedAtUtc is not null)
        {
            if (tolerateMissing) return entity?.Version ?? 0;
            throw AppException.NotFound($"No se encontro el {EntityLabel} solicitado.");
        }

        if (expectedVersion.HasValue && expectedVersion.Value != entity.Version)
        {
            throw AppException.VersionConflict(entity.Version);
        }

        entity.DeletedAtUtc = DateTime.UtcNow;
        await Db.SaveChangesAsync(ct);
        return entity.Version;
    }

    protected async Task<TEntity> FindTrackedAsync(Guid id, CancellationToken ct) =>
        await Set.FirstOrDefaultAsync(e => e.Id == id, ct)
        ?? throw AppException.NotFound($"No se encontro el {EntityLabel} solicitado.");

    protected static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
