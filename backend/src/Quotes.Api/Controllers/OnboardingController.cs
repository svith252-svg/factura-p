using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quotes.Application.Features.Onboarding;

namespace Quotes.Api.Controllers;

[ApiController]
[Route("api/v1/onboarding")]
public sealed class OnboardingController : ControllerBase
{
    private readonly IOnboardingService _onboarding;

    public OnboardingController(IOnboardingService onboarding)
    {
        _onboarding = onboarding;
    }

    [HttpGet("industries")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(IReadOnlyList<IndustryCatalogResponse>), StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<IndustryCatalogResponse>>> GetIndustries(CancellationToken ct) =>
        Ok(await _onboarding.GetIndustriesAsync(ct));

    [HttpPost("lookup-ruc/{ruc}")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(RucLookupResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status502BadGateway)]
    [ProducesResponseType(StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<RucLookupResponse>> LookupRuc(string ruc, CancellationToken ct) =>
        Ok(await _onboarding.LookupRucAsync(ruc, ct));

    /// <summary>Consulta opcional el nombre de una persona por DNI con la URL configurada por el operador.</summary>
    [HttpPost("lookup-dni/{dni}")]
    [Authorize]
    [ProducesResponseType(typeof(DniLookupResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status502BadGateway)]
    [ProducesResponseType(StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<DniLookupResponse>> LookupDni(string dni, CancellationToken ct) =>
        Ok(await _onboarding.LookupDniAsync(dni, ct));

    [HttpPost("register-company")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(RegisterCompanyResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<RegisterCompanyResponse>> RegisterCompany(
        [FromBody] RegisterCompanyRequest request,
        CancellationToken ct)
    {
        var company = await _onboarding.RegisterCompanyAsync(request, ct);
        return CreatedAtRoute("GetTenantBootstrap", routeValues: null, value: company);
    }
}
