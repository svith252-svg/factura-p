using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quotes.Api.Auth;
using Quotes.Application.Features.Templates;

namespace Quotes.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/templates")]
public sealed class TemplatesController : ControllerBase
{
    private readonly TemplatesService _service;

    public TemplatesController(TemplatesService service)
    {
        _service = service;
    }

    [HttpGet]
    public async Task<IActionResult> List([FromQuery] string? search, [FromQuery] int page = 1, [FromQuery] int pageSize = 50, CancellationToken ct = default) =>
        Ok(await _service.ListAsync(search, page, pageSize, ct));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<ServiceTemplateDto>> Get(Guid id, CancellationToken ct) =>
        Ok(await _service.GetAsync(id, ct));

    [HttpPost("validate")]
    public async Task<ActionResult<TemplateValidationResponse>> Validate([FromBody] ServiceTemplateUpsertRequest request, CancellationToken ct) =>
        Ok(await _service.ValidateAsync(request, ct));

    [HttpPost]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<ActionResult<ServiceTemplateDto>> Create([FromBody] ServiceTemplateUpsertRequest request, [FromQuery] Guid? id, CancellationToken ct)
    {
        var created = await _service.CreateAsync(id, request, ct);
        return CreatedAtAction(nameof(Get), new { id = created.Id }, created);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<ActionResult<ServiceTemplateDto>> Update(Guid id, [FromBody] ServiceTemplateUpsertRequest request, [FromQuery] int? expectedVersion, CancellationToken ct) =>
        Ok(await _service.UpdateAsync(id, request, expectedVersion, ct));

    [HttpDelete("{id:guid}")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<IActionResult> Delete(Guid id, [FromQuery] int? expectedVersion, CancellationToken ct)
    {
        await _service.DeleteAsync(id, expectedVersion, tolerateMissing: false, ct);
        return NoContent();
    }
}
