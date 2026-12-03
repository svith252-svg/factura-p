using UUIDNext;

namespace Quotes.Domain.Common;

/// <summary>
/// Entidad base con identificador UUIDv7 y marcas de auditoria en UTC.
/// </summary>
public abstract class EntityBase
{
    public Guid Id { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; }

    /// <summary>
    /// Genera un UUIDv7 ordenable por tiempo, igual al que produce el movil con uuidv7.
    /// </summary>
    public static Guid NewId() => Uuid.NewSequential();
}

/// <summary>
/// Entidad de negocio sincronizable: multiempresa, versionada y con borrado logico.
/// </summary>
public abstract class SyncEntityBase : EntityBase
{
    public Guid CompanyId { get; set; }
    public int Version { get; set; } = 1;
    public DateTime? DeletedAtUtc { get; set; }
}
