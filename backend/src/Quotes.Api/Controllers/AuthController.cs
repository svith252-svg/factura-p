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
    private readonly AuthService _auth;
    private readonly ICurrentUser _currentUser;

    public AuthController(AuthService auth, ICurrentUser currentUser)
    {
        _auth = auth;
        _currentUser = currentUser;
    }

    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<ActionResult<AuthResponse>> Login([FromBody] LoginRequest request, CancellationToken ct) =>
        Ok(await _auth.LoginAsync(request, ct));

    [HttpPost("refresh")]
    [AllowAnonymous]
    public async Task<ActionResult<AuthResponse>> Refresh([FromBody] RefreshRequest request, CancellationToken ct) =>
        Ok(await _auth.RefreshAsync(request, ct));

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
        return Ok(await _auth.SwitchCompanyAsync(request.CompanyId, userId, ct));
    }

    [HttpPost("logout")]
    [Authorize]
    public async Task<IActionResult> Logout([FromBody] LogoutRequest request, CancellationToken ct)
    {
        var userId = _currentUser.UserId
                     ?? throw AppException.Unauthorized("INVALID_TOKEN", "No se pudo identificar al usuario.");
        await _auth.LogoutAsync(request, userId, ct);
        return NoContent();
    }
}
