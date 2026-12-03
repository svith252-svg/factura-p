using Quotes.Domain.Common;
using Quotes.Domain.Enums;

namespace Quotes.Domain.Entities.Auth;

public class Company : EntityBase
{
    public string Name { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
}

public class User : SyncEntityBase
{
    public string Email { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public UserRole Role { get; set; }
    public bool IsActive { get; set; } = true;
}

/// <summary>
/// Refresh token rotatorio. Solo se persiste el hash SHA-256, nunca el valor en claro.
/// </summary>
public class RefreshToken : EntityBase
{
    public Guid UserId { get; set; }
    public string TokenHash { get; set; } = string.Empty;
    public Guid? DeviceId { get; set; }
    public DateTime ExpiresAtUtc { get; set; }
    public DateTime? RevokedAtUtc { get; set; }
    public string? ReplacedByTokenHash { get; set; }

    public bool IsActive(DateTime nowUtc) => RevokedAtUtc is null && ExpiresAtUtc > nowUtc;
}
