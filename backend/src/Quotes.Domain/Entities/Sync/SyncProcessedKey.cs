namespace Quotes.Domain.Entities.Sync;

/// <summary>
/// Registro de idempotencia de operaciones offline: una clave se aplica una sola vez.
/// </summary>
public class SyncProcessedKey
{
    public Guid IdempotencyKey { get; set; }
    public Guid CompanyId { get; set; }
    public Guid DeviceId { get; set; }
    public DateTime ProcessedAtUtc { get; set; }
    public string ResponseJson { get; set; } = "{}";
}
