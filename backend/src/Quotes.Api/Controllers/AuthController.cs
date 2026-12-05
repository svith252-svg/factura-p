using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Application.Features.Auth;

namespace Quotes.Api.Controllers;

[ApiController]
[Route("api/v1/auth")]
public sealed class AuthController : ControllerBase
{
    private const string RefreshCookieName = "facturap.refresh";
    private const string WebClientHeader = "X-FacturaP-Client";

    private readonly AuthService _auth;
    private readonly ICurrentUser _currentUser;
    private readonly IWebHostEnvironment _environment;

    public AuthController(AuthService auth, ICurrentUser currentUser, IWebHostEnvironment environment)
    {
        _auth = auth;
        _currentUser = currentUser;
        _environment = environment;
    }

    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<ActionResult<AuthResponse>> Login([FromBody] LoginRequest request, CancellationToken ct)
    {
        var response = await _auth.LoginAsync(request, ct);
        SetRefreshCookie(response);
        return Ok(response);
    }

    [HttpPost("refresh")]
    [AllowAnonymous]
    public async Task<ActionResult<AuthResponse>> Refresh([FromBody] RefreshRequest request, CancellationToken ct)
    {
        if (IsWebClient && string.IsNullOrWhiteSpace(request.RefreshToken))
        {
            if (Request.Cookies.TryGetValue(RefreshCookieName, out var cookieToken))
            {
                request = request with { RefreshToken = cookieToken };
            }
            else
            {
                return NoContent();
            }
        }

        var response = await _auth.RefreshAsync(request, ct);
        SetRefreshCookie(response);
        return Ok(response);
    }

    [HttpPost("switch-company")]
    [Authorize]
    [ProducesResponseType(typeof(AuthResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<AuthResponse>> SwitchCompany(
        [FromBody] SwitchCompanyRequest request,
        CancellationToken ct)
    {
        var userId = _currentUser.UserId
                     ?? throw AppException.Unauthorized("INVALID_TOKEN", "No se pudo identificar al usuario.");
        var response = await _auth.SwitchCompanyAsync(request.CompanyId, userId, ct);
        SetRefreshCookie(response);
        return Ok(response);
    }

    [HttpPost("logout")]
    [Authorize]
    public async Task<IActionResult> Logout([FromBody] LogoutRequest request, CancellationToken ct)
    {
        var userId = _currentUser.UserId
                     ?? throw AppException.Unauthorized("INVALID_TOKEN", "No se pudo identificar al usuario.");
        if (IsWebClient && string.IsNullOrWhiteSpace(request.RefreshToken) &&
            Request.Cookies.TryGetValue(RefreshCookieName, out var cookieToken))
        {
            request = request with { RefreshToken = cookieToken };
        }

        await _auth.LogoutAsync(request, userId, ct);
        if (IsWebClient)
        {
            Response.Cookies.Delete(RefreshCookieName, CreateRefreshCookieOptions());
        }

        return NoContent();
    }

    private bool IsWebClient =>
        Request.Headers.TryGetValue(WebClientHeader, out var client) &&
        string.Equals(client.ToString(), "web", StringComparison.OrdinalIgnoreCase);

    private void SetRefreshCookie(AuthResponse response)
    {
        if (!IsWebClient) return;

        Response.Cookies.Append(
            RefreshCookieName,
            response.RefreshToken,
            CreateRefreshCookieOptions(
                new DateTimeOffset(DateTime.SpecifyKind(response.RefreshTokenExpiresAtUtc, DateTimeKind.Utc))));
    }

    private CookieOptions CreateRefreshCookieOptions(DateTimeOffset? expires = null) => new()
    {
        HttpOnly = true,
        Secure = !_environment.IsDevelopment() || Request.IsHttps,
        SameSite = SameSiteMode.Lax,
        Path = "/api/v1/auth",
        IsEssential = true,
        Expires = expires
    };
}
