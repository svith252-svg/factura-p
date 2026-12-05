using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quotes.Application.Features.Onboarding;

namespace Quotes.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/tenant")]
public sealed class TenantBootstrapController : ControllerBase
{
    private readonly IOnboardingService _onboarding;

    public TenantBootstrapController(IOnboardingService onboarding)
    {
        _onboarding = onboarding;
    }

    [HttpGet("bootstrap", Name = "GetTenantBootstrap")]
    [ProducesResponseType(typeof(TenantBootstrapResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<TenantBootstrapResponse>> Get(CancellationToken ct) =>
        Ok(await _onboarding.GetBootstrapAsync(ct));
}
