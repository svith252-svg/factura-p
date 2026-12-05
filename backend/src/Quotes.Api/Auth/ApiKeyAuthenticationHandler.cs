using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Quotes.Application.Abstractions;

namespace Quotes.Api.Auth;

public sealed class ApiKeyAuthenticationHandler : AuthenticationHandler<AuthenticationSchemeOptions>
{
    public const string SchemeName = "ApiKey";
    public const string HeaderName = "X-API-Key";
    private readonly IAppDbContext _db;
    private readonly IDateTimeProvider _clock;

    public ApiKeyAuthenticationHandler(
        IOptionsMonitor<AuthenticationSchemeOptions> options,
        ILoggerFactory logger,
        UrlEncoder encoder,
        IAppDbContext db,
        IDateTimeProvider clock) : base(options, logger, encoder)
    {
        _db = db;
        _clock = clock;
    }

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!Request.Headers.TryGetValue(HeaderName, out var values))
        {
            return AuthenticateResult.NoResult();
        }

        if (values.Count != 1 || string.IsNullOrWhiteSpace(values[0]) || values[0]!.Length > 128)
        {
            return AuthenticateResult.Fail("La API key no es valida.");
        }

        var rawKey = values[0]!.Trim();
        if (!rawKey.StartsWith("fp_", StringComparison.Ordinal) || rawKey.Length < 32)
        {
            return AuthenticateResult.Fail("La API key no es valida.");
        }

        var prefix = rawKey[..12];
        var apiKey = await _db.CompanyApiKeys.IgnoreQueryFilters().AsNoTracking()
            .FirstOrDefaultAsync(
                item => item.KeyPrefix == prefix && item.IsActive && item.DeletedAtUtc == null,
                Context.RequestAborted);
        if (apiKey is null || (apiKey.ExpiresAtUtc.HasValue && apiKey.ExpiresAtUtc.Value <= _clock.UtcNow))
        {
            return AuthenticateResult.Fail("La API key no es valida o ha expirado.");
        }

        var actualHash = SHA256.HashData(Encoding.UTF8.GetBytes(rawKey));
        var expectedHash = Convert.FromHexString(apiKey.KeyHash);
        if (!CryptographicOperations.FixedTimeEquals(actualHash, expectedHash))
        {
            return AuthenticateResult.Fail("La API key no es valida.");
        }

        var scopes = System.Text.Json.JsonSerializer.Deserialize<string[]>(apiKey.ScopesJson)
                     ?? Array.Empty<string>();
        await _db.CompanyApiKeys.IgnoreQueryFilters()
            .Where(item => item.Id == apiKey.Id && item.CompanyId == apiKey.CompanyId)
            .ExecuteUpdateAsync(
                setters => setters.SetProperty(item => item.LastUsedAtUtc, _clock.UtcNow),
                Context.RequestAborted);

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, apiKey.CreatedByUserId.ToString()),
            new("company_id", apiKey.CompanyId.ToString()),
            new(ClaimTypes.Role, "ApiKey"),
            new("is_super_admin", "false"),
            new("api_key_id", apiKey.Id.ToString()),
            new("api_key_rate_limit", apiKey.RateLimitPerMinute.ToString(System.Globalization.CultureInfo.InvariantCulture))
        };
        claims.AddRange(scopes.Select(scope => new Claim("api_scope", scope)));

        var identity = new ClaimsIdentity(claims, SchemeName);
        var principal = new ClaimsPrincipal(identity);
        var ticket = new AuthenticationTicket(principal, SchemeName);
        return AuthenticateResult.Success(ticket);
    }
}
