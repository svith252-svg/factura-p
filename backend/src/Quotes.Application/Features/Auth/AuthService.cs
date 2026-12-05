using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Auth;
using Quotes.Domain.Enums;

namespace Quotes.Application.Features.Auth;

/// <summary>Credenciales de acceso y, opcionalmente, empresa que se desea activar.</summary>
public sealed record LoginRequest(string Email, string Password, Guid? CompanyId, Guid? DeviceId);

/// <summary>Token de actualizacion para renovar la sesion.</summary>
public sealed record RefreshRequest(string RefreshToken, Guid? DeviceId);

/// <summary>Token de actualizacion que se revocara al cerrar sesion.</summary>
public sealed record LogoutRequest(string RefreshToken);

/// <summary>Empresa a la que se cambiara el contexto autenticado.</summary>
public sealed record SwitchCompanyRequest(Guid CompanyId);

/// <summary>Empresa disponible para el usuario autenticado.</summary>
public sealed record CompanyMembershipDto(
    Guid CompanyId,
    string CompanyName,
    string Slug,
    string? Ruc,
    string IndustryCode,
    UserRole Role,
    bool IsDefault);

/// <summary>Perfil del usuario y empresa activa devuelto al autenticar.</summary>
public sealed record UserProfileDto(
    Guid Id,
    Guid CompanyId,
    string CompanyName,
    string Email,
    string FullName,
    UserRole Role,
    string PlatformRole,
    bool IsSuperAdmin,
    IReadOnlyList<CompanyMembershipDto> Companies);

/// <summary>Tokens de acceso y perfil para iniciar o renovar una sesion.</summary>
public sealed record AuthResponse(
    string AccessToken,
    DateTime AccessTokenExpiresAtUtc,
    string RefreshToken,
    DateTime RefreshTokenExpiresAtUtc,
    UserProfileDto User);

public sealed class LoginRequestValidator : AbstractValidator<LoginRequest>
{
    public LoginRequestValidator()
    {
        RuleFor(x => x.Email).NotEmpty().EmailAddress().MaximumLength(150).WithName("Correo");
        RuleFor(x => x.Password).NotEmpty().MaximumLength(200).WithName("Contrasena");
    }
}

public sealed class RefreshRequestValidator : AbstractValidator<RefreshRequest>
{
    public RefreshRequestValidator()
    {
        RuleFor(x => x.RefreshToken).NotEmpty().MaximumLength(200).WithName("Token de actualizacion");
    }
}

public sealed class AuthService
{
    private const string CredencialesInvalidas = "Correo o contrasena incorrectos.";

    private readonly IAppDbContext _db;
    private readonly IPasswordHasher _hasher;
    private readonly ITokenService _tokens;
    private readonly IDateTimeProvider _clock;
    private readonly IValidator<LoginRequest> _loginValidator;
    private readonly IValidator<RefreshRequest> _refreshValidator;

    public AuthService(IAppDbContext db, IPasswordHasher hasher, ITokenService tokens, IDateTimeProvider clock,
        IValidator<LoginRequest> loginValidator, IValidator<RefreshRequest> refreshValidator)
    {
        _db = db;
        _hasher = hasher;
        _tokens = tokens;
        _clock = clock;
        _loginValidator = loginValidator;
        _refreshValidator = refreshValidator;
    }

    public async Task<AuthResponse> LoginAsync(LoginRequest request, CancellationToken ct)
    {
        await _loginValidator.ValidateAndThrowAsync(request, ct);
        var email = request.Email.Trim().ToLowerInvariant();

        var candidates = await _db.Users.IgnoreQueryFilters()
            .Where(u => u.Email == email && u.DeletedAtUtc == null && u.IsActive)
            .ToListAsync(ct);
        var validCandidates = candidates.Where(u => _hasher.Verify(request.Password, u.PasswordHash)).ToArray();
        if (validCandidates.Length == 0)
        {
            throw AppException.Unauthorized("INVALID_CREDENTIALS", CredencialesInvalidas);
        }

        User user;
        if (request.CompanyId.HasValue)
        {
            var candidateIds = validCandidates.Select(u => u.Id).ToArray();
            var activeMembershipUserIds = await _db.CompanyMemberships
                .Where(m => candidateIds.Contains(m.UserId) &&
                            m.CompanyId == request.CompanyId.Value &&
                            m.IsActive)
                .Select(m => m.UserId)
                .ToListAsync(ct);
            var membershipUserIds = await _db.CompanyMemberships
                .Where(m => candidateIds.Contains(m.UserId))
                .Select(m => m.UserId)
                .Distinct()
                .ToListAsync(ct);
            var matchingCandidates = validCandidates.Where(candidate =>
                activeMembershipUserIds.Contains(candidate.Id) ||
                (!membershipUserIds.Contains(candidate.Id) && candidate.CompanyId == request.CompanyId.Value)).ToArray();
            if (matchingCandidates.Length != 1)
            {
                throw AppException.Unauthorized("INVALID_CREDENTIALS", CredencialesInvalidas);
            }

            user = matchingCandidates[0];
        }
        else
        {
            // Legacy databases can contain one User row per company for the same email.
            // Prefer a stable default-company candidate instead of forcing an extra login step.
            user = validCandidates
                .OrderBy(candidate => candidate.DefaultCompanyId ?? candidate.CompanyId)
                .ThenBy(candidate => candidate.Id)
                .First();
        }

        var memberships = await GetActiveMembershipsAsync(user, ct);
        var selected = request.CompanyId.HasValue
            ? memberships.FirstOrDefault(m => m.Membership.CompanyId == request.CompanyId.Value)
            : FindDefaultMembership(user, memberships) ?? memberships.FirstOrDefault();

        if (selected is null)
        {
            if (request.CompanyId.HasValue)
            {
                throw AppException.Unauthorized("INVALID_CREDENTIALS", CredencialesInvalidas);
            }

            throw AppException.BadRequest("COMPANY_REQUIRED", "Selecciona una empresa para continuar.");
        }

        return await IssueTokensAsync(user, selected, memberships, request.DeviceId, previous: null, ct);
    }

    public async Task<AuthResponse> RefreshAsync(RefreshRequest request, CancellationToken ct)
    {
        await _refreshValidator.ValidateAndThrowAsync(request, ct);
        var now = _clock.UtcNow;
        var hash = _tokens.HashToken(request.RefreshToken);

        var stored = await _db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash, ct)
                     ?? throw AppException.Unauthorized("INVALID_REFRESH_TOKEN", "La sesion no es valida. Inicia sesion nuevamente.");

        if (stored.RevokedAtUtc is not null)
        {
            // Reutilizacion de un token ya rotado: posible robo. Se revocan todas las sesiones del usuario.
            await RevokeAllAsync(stored.UserId, now, ct);
            throw AppException.Unauthorized("REFRESH_TOKEN_REUSED", "La sesion fue cerrada por seguridad. Inicia sesion nuevamente.");
        }

        if (!stored.IsActive(now))
        {
            throw AppException.Unauthorized("REFRESH_TOKEN_EXPIRED", "La sesion expiro. Inicia sesion nuevamente.");
        }

        var user = await _db.Users.IgnoreQueryFilters()
            .FirstOrDefaultAsync(u => u.Id == stored.UserId && u.DeletedAtUtc == null && u.IsActive, ct)
            ?? throw AppException.Unauthorized("USER_INACTIVE", "El usuario se encuentra inactivo.");
        var memberships = await GetActiveMembershipsAsync(user, ct);
        var selected = FindDefaultMembership(user, memberships) ?? memberships.FirstOrDefault()
                       ?? throw AppException.Unauthorized("COMPANY_INACTIVE", "No hay una empresa activa asociada a la cuenta.");

        return await IssueTokensAsync(user, selected, memberships, request.DeviceId ?? stored.DeviceId, stored, ct);
    }

    public async Task<AuthResponse> SwitchCompanyAsync(Guid companyId, Guid userId, CancellationToken ct)
    {
        var user = await _db.Users.IgnoreQueryFilters()
            .FirstOrDefaultAsync(u => u.Id == userId && u.DeletedAtUtc == null && u.IsActive, ct)
            ?? throw AppException.Unauthorized("USER_INACTIVE", "El usuario se encuentra inactivo.");

        var memberships = await GetActiveMembershipsAsync(user, ct);
        var selected = memberships.FirstOrDefault(m => m.Membership.CompanyId == companyId)
                       ?? throw AppException.Forbidden("No tienes una membresia activa en esa empresa.");

        return await IssueTokensAsync(user, selected, memberships, deviceId: null, previous: null, ct);
    }

    public async Task LogoutAsync(LogoutRequest request, Guid userId, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.RefreshToken)) return;

        var hash = _tokens.HashToken(request.RefreshToken);
        var stored = await _db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash && t.UserId == userId, ct);
        if (stored is { RevokedAtUtc: null })
        {
            stored.RevokedAtUtc = _clock.UtcNow;
            await _db.SaveChangesAsync(ct);
        }
    }

    private async Task<AuthResponse> IssueTokensAsync(
        User user,
        MembershipCompany selected,
        IReadOnlyList<MembershipCompany> memberships,
        Guid? deviceId,
        RefreshToken? previous,
        CancellationToken ct)
    {
        var now = _clock.UtcNow;
        foreach (var membership in memberships)
        {
            membership.Membership.IsDefault = membership.Membership.CompanyId == selected.Membership.CompanyId;
        }

        var companyIds = memberships.Select(membership => membership.Company.Id).Distinct().ToArray();
        var companyRucs = await _db.BusinessProfiles.IgnoreQueryFilters()
            .Where(profile => companyIds.Contains(profile.CompanyId))
            .Select(profile => new { profile.CompanyId, profile.TaxIdNumber })
            .ToDictionaryAsync(profile => profile.CompanyId, profile => profile.TaxIdNumber, ct);

        user.DefaultCompanyId = selected.Membership.CompanyId;
        user.CompanyId = selected.Membership.CompanyId;
        user.Role = selected.Membership.Role;

        var access = _tokens.CreateAccessToken(user, selected.Company.Id, selected.Membership.Role);
        var rawRefresh = _tokens.CreateRefreshToken();
        var refreshHash = _tokens.HashToken(rawRefresh);
        var refreshExpires = now.AddDays(_tokens.RefreshTokenDays);

        if (previous is not null)
        {
            previous.RevokedAtUtc = now;
            previous.ReplacedByTokenHash = refreshHash;
        }

        _db.RefreshTokens.Add(new RefreshToken
        {
            Id = EntityBase.NewId(),
            UserId = user.Id,
            TokenHash = refreshHash,
            DeviceId = deviceId,
            ExpiresAtUtc = refreshExpires
        });
        await _db.SaveChangesAsync(ct);

        return new AuthResponse(access.Token, access.ExpiresAtUtc, rawRefresh, refreshExpires,
            new UserProfileDto(
                user.Id,
                selected.Company.Id,
                selected.Company.Name,
                user.Email,
                user.FullName,
                selected.Membership.Role,
                user.PlatformRole.ToString(),
                user.IsSuperAdmin,
                memberships.Select(membership =>
                {
                    companyRucs.TryGetValue(membership.Company.Id, out var ruc);
                    return new CompanyMembershipDto(
                        membership.Company.Id,
                        membership.Company.Name,
                        CompanySlugResolver.Resolve(membership.Company),
                        ruc,
                        membership.Company.IndustryCode.ToString(),
                        membership.Membership.Role,
                        membership.Membership.IsDefault);
                }).ToArray()));
    }

    private async Task<List<MembershipCompany>> GetActiveMembershipsAsync(User user, CancellationToken ct)
    {
        var memberships = await (
            from membership in _db.CompanyMemberships
            join company in _db.Companies on membership.CompanyId equals company.Id
            where membership.UserId == user.Id
                  && membership.IsActive
                  && company.IsActive
                  && company.Status != CompanyStatus.SUSPENDIDA
            orderby company.Name, company.Id
            select new MembershipCompany(membership, company)
        ).ToListAsync(ct);

        if (memberships.Count == 0)
        {
            var hasMembershipHistory = await _db.CompanyMemberships.AnyAsync(m => m.UserId == user.Id, ct);
            if (hasMembershipHistory)
            {
                return memberships;
            }

            var legacyCompany = await _db.Companies.FirstOrDefaultAsync(
                c => c.Id == user.CompanyId && c.IsActive && c.Status != CompanyStatus.SUSPENDIDA, ct);
            if (legacyCompany is null)
            {
                return memberships;
            }

            var legacyMembership = new CompanyMembership
            {
                Id = EntityBase.NewId(),
                UserId = user.Id,
                CompanyId = legacyCompany.Id,
                Role = user.Role,
                IsDefault = true,
                IsActive = true
            };
            user.DefaultCompanyId = legacyCompany.Id;
            _db.CompanyMemberships.Add(legacyMembership);
            await _db.SaveChangesAsync(ct);
            memberships.Add(new MembershipCompany(legacyMembership, legacyCompany));
        }

        return memberships;
    }

    private static MembershipCompany? FindDefaultMembership(
        User user,
        IReadOnlyList<MembershipCompany> memberships) =>
        memberships.FirstOrDefault(m => m.Membership.CompanyId == user.DefaultCompanyId)
        ?? memberships.FirstOrDefault(m => m.Membership.IsDefault);

    private async Task RevokeAllAsync(Guid userId, DateTime now, CancellationToken ct)
    {
        var activos = await _db.RefreshTokens.Where(t => t.UserId == userId && t.RevokedAtUtc == null).ToListAsync(ct);
        foreach (var token in activos)
        {
            token.RevokedAtUtc = now;
        }
        await _db.SaveChangesAsync(ct);
    }

    private sealed record MembershipCompany(CompanyMembership Membership, Company Company);
}
