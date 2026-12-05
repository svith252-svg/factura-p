using System.ComponentModel.DataAnnotations.Schema;
using Quotes.Domain.Common;
using Quotes.Domain.Enums;

namespace Quotes.Domain.Entities.Auth;

public class Company : EntityBase
{
    public string Name { get; set; } = string.Empty;
    public string? Slug { get; set; }
    public IndustryCode IndustryCode { get; set; } = IndustryCode.CONSTRUCCION;
    public string? CiiuCode { get; set; }
    public string? CiiuDescription { get; set; }
    public string PlanCode { get; set; } = string.Empty;
    public CompanyStatus Status { get; set; } = CompanyStatus.ACTIVA;
    public DateTime? TrialEndsAtUtc { get; set; }
    public bool OnboardingCompleted { get; set; }
    public bool IsActive { get; set; } = true;
}

public class User : SyncEntityBase
{
    public string Email { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public UserRole Role { get; set; }
    public global::Quotes.Domain.Enums.PlatformRole PlatformRole { get; set; }
    // Keeps existing API consumers and seed fixtures compatible with the platform role.
    [NotMapped]
    public bool IsSuperAdmin
    {
        get => PlatformRole == global::Quotes.Domain.Enums.PlatformRole.PlatformAdmin;
        set => PlatformRole = value
            ? global::Quotes.Domain.Enums.PlatformRole.PlatformAdmin
            : global::Quotes.Domain.Enums.PlatformRole.None;
    }
    public string? Phone { get; set; }
    public Guid? DefaultCompanyId { get; set; }
    public bool IsActive { get; set; } = true;
}

public class CompanyMembership : EntityBase
{
    public Guid UserId { get; set; }
    public Guid CompanyId { get; set; }
    public UserRole Role { get; set; }
    public bool IsDefault { get; set; }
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
