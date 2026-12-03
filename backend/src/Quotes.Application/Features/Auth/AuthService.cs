using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Auth;
using Quotes.Domain.Enums;

namespace Quotes.Application.Features.Auth;

public sealed record LoginRequest(string Email, string Password, Guid? CompanyId, Guid? DeviceId);
public sealed record RefreshRequest(string RefreshToken, Guid? DeviceId);
public sealed record LogoutRequest(string RefreshToken);

public sealed record UserProfileDto(Guid Id, Guid CompanyId, string CompanyName, string Email, string FullName, UserRole Role);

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

        // El login aun no tiene empresa en el token: se ignoran los filtros globales de forma explicita.
        var candidatos = await _db.Users.IgnoreQueryFilters()
            .Where(u => u.Email == email && u.DeletedAtUtc == null && u.IsActive)
            .Where(u => request.CompanyId == null || u.CompanyId == request.CompanyId)
            .ToListAsync(ct);

        if (candidatos.Count > 1)
        {
            throw AppException.BadRequest("COMPANY_REQUIRED", "El correo pertenece a varias empresas; indica la empresa para continuar.");
        }

        var user = candidatos.SingleOrDefault();
        if (user is null || !_hasher.Verify(request.Password, user.PasswordHash))
        {
            throw AppException.Unauthorized("INVALID_CREDENTIALS", CredencialesInvalidas);
        }

        var company = await _db.Companies.FirstOrDefaultAsync(c => c.Id == user.CompanyId && c.IsActive, ct)
                      ?? throw AppException.Unauthorized("COMPANY_INACTIVE", "La empresa se encuentra inactiva.");

        return await IssueTokensAsync(user, company, request.DeviceId, previous: null, ct);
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
        var company = await _db.Companies.FirstOrDefaultAsync(c => c.Id == user.CompanyId && c.IsActive, ct)
                      ?? throw AppException.Unauthorized("COMPANY_INACTIVE", "La empresa se encuentra inactiva.");

        return await IssueTokensAsync(user, company, request.DeviceId ?? stored.DeviceId, stored, ct);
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

    private async Task<AuthResponse> IssueTokensAsync(User user, Company company, Guid? deviceId, RefreshToken? previous,
        CancellationToken ct)
    {
        var now = _clock.UtcNow;
        var access = _tokens.CreateAccessToken(user);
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
            new UserProfileDto(user.Id, user.CompanyId, company.Name, user.Email, user.FullName, user.Role));
    }

    private async Task RevokeAllAsync(Guid userId, DateTime now, CancellationToken ct)
    {
        var activos = await _db.RefreshTokens.Where(t => t.UserId == userId && t.RevokedAtUtc == null).ToListAsync(ct);
        foreach (var token in activos)
        {
            token.RevokedAtUtc = now;
        }
        await _db.SaveChangesAsync(ct);
    }
}
