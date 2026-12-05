using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quotes.Api.Auth;
using Quotes.Application.Features.AdminPlatform;

namespace Quotes.Api.Controllers;

[ApiController]
[Authorize(Policy = AuthorizationPolicies.RequirePlatformAdmin)]
[Route("api/v1/admin/companies")]
public sealed class AdminPlatformController : ControllerBase
{
    private readonly AdminPlatformService _service;

    public AdminPlatformController(AdminPlatformService service)
    {
        _service = service;
    }

    [HttpGet]
    public async Task<ActionResult<AdminCompanyPage>> List(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken ct = default) =>
        Ok(await _service.ListCompaniesAsync(page, pageSize, ct));

    [HttpPost]
    public async Task<ActionResult<AdminCompanyDto>> Create(
        [FromBody] CreatePlatformCompanyRequest request,
        CancellationToken ct)
    {
        var created = await _service.CreateCompanyAsync(request, ct);
        return CreatedAtAction(nameof(List), new { page = 1, pageSize = 20 }, created);
    }

    [HttpPatch("{id:guid}")]
    public async Task<ActionResult<AdminCompanyDto>> Update(
        Guid id,
        [FromBody] UpdatePlatformCompanyRequest request,
        CancellationToken ct) =>
        Ok(await _service.UpdateCompanyAsync(id, request, ct));

    [HttpPut("{id:guid}/modules")]
    public async Task<ActionResult<IReadOnlyList<CompanyModuleAdminDto>>> UpdateModules(
        Guid id,
        [FromBody] UpdateCompanyModulesRequest request,
        CancellationToken ct) =>
        Ok(await _service.UpdateModulesAsync(id, request, ct));
}
