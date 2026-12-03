using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quotes.Api.Auth;
using Quotes.Application.Features.Settings;

namespace Quotes.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/settings/business-profile")]
public sealed class BusinessProfileController : ControllerBase
{
    private readonly BusinessProfileService _service;

    public BusinessProfileController(BusinessProfileService service)
    {
        _service = service;
    }

    [HttpGet]
    public async Task<ActionResult<BusinessProfileDto>> Get(CancellationToken ct) =>
        Ok(await _service.GetAsync(ct));

    [HttpPut]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<ActionResult<BusinessProfileDto>> Update(
        [FromBody] BusinessProfileUpdateRequest request,
        [FromQuery] int? expectedVersion,
        CancellationToken ct) =>
        Ok(await _service.UpdateAsync(request, expectedVersion, ct));
}

[ApiController]
[Authorize]
[Route("api/v1/settings/document-series")]
public sealed class DocumentSeriesController : ControllerBase
{
    private readonly DocumentSeriesService _service;

    public DocumentSeriesController(DocumentSeriesService service)
    {
        _service = service;
    }

    [HttpGet]
    public async Task<IActionResult> List([FromQuery] string? search, [FromQuery] int page = 1, [FromQuery] int pageSize = 50, CancellationToken ct = default) =>
        Ok(await _service.ListAsync(search, page, pageSize, ct));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<DocumentSeriesDto>> Get(Guid id, CancellationToken ct) =>
        Ok(await _service.GetAsync(id, ct));

    [HttpPost]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<ActionResult<DocumentSeriesDto>> Create([FromBody] DocumentSeriesUpsertRequest request, [FromQuery] Guid? id, CancellationToken ct)
    {
        var created = await _service.CreateAsync(id, request, ct);
        return CreatedAtAction(nameof(Get), new { id = created.Id }, created);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<ActionResult<DocumentSeriesDto>> Update(Guid id, [FromBody] DocumentSeriesUpsertRequest request, [FromQuery] int? expectedVersion, CancellationToken ct) =>
        Ok(await _service.UpdateAsync(id, request, expectedVersion, ct));
}

[ApiController]
[Authorize]
[Route("api/v1/settings/conditions")]
public sealed class ConditionsController : ControllerBase
{
    private readonly CommercialConditionsService _service;

    public ConditionsController(CommercialConditionsService service)
    {
        _service = service;
    }

    [HttpGet]
    public async Task<IActionResult> List([FromQuery] string? search, [FromQuery] int page = 1, [FromQuery] int pageSize = 50, CancellationToken ct = default) =>
        Ok(await _service.ListAsync(search, page, pageSize, ct));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<CommercialConditionDto>> Get(Guid id, CancellationToken ct) =>
        Ok(await _service.GetAsync(id, ct));

    [HttpPost]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<ActionResult<CommercialConditionDto>> Create([FromBody] CommercialConditionUpsertRequest request, [FromQuery] Guid? id, CancellationToken ct)
    {
        var created = await _service.CreateAsync(id, request, ct);
        return CreatedAtAction(nameof(Get), new { id = created.Id }, created);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<ActionResult<CommercialConditionDto>> Update(Guid id, [FromBody] CommercialConditionUpsertRequest request, [FromQuery] int? expectedVersion, CancellationToken ct) =>
        Ok(await _service.UpdateAsync(id, request, expectedVersion, ct));

    [HttpDelete("{id:guid}")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<IActionResult> Delete(Guid id, [FromQuery] int? expectedVersion, CancellationToken ct)
    {
        await _service.DeleteAsync(id, expectedVersion, tolerateMissing: false, ct);
        return NoContent();
    }
}
