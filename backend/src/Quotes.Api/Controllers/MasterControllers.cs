using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quotes.Api.Auth;
using Quotes.Application.Features.Catalog;
using Quotes.Application.Features.Clients;

namespace Quotes.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/clients")]
public sealed class ClientsController : ControllerBase
{
    private readonly ClientsService _service;

    public ClientsController(ClientsService service)
    {
        _service = service;
    }

    [HttpGet]
    public async Task<IActionResult> List([FromQuery] string? search, [FromQuery] int page = 1, [FromQuery] int pageSize = 50, CancellationToken ct = default) =>
        Ok(await _service.ListAsync(search, page, pageSize, ct));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<ClientDto>> Get(Guid id, CancellationToken ct) =>
        Ok(await _service.GetAsync(id, ct));

    [HttpPost]
    [Authorize(Policy = AuthorizationPolicies.CanManageClients)]
    public async Task<ActionResult<ClientDto>> Create([FromBody] ClientUpsertRequest request, [FromQuery] Guid? id, CancellationToken ct)
    {
        var created = await _service.CreateAsync(id, request, ct);
        return CreatedAtAction(nameof(Get), new { id = created.Id }, created);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = AuthorizationPolicies.CanManageClients)]
    public async Task<ActionResult<ClientDto>> Update(Guid id, [FromBody] ClientUpsertRequest request, [FromQuery] int? expectedVersion, CancellationToken ct) =>
        Ok(await _service.UpdateAsync(id, request, expectedVersion, ct));

    [HttpDelete("{id:guid}")]
    [Authorize(Policy = AuthorizationPolicies.CanManageClients)]
    public async Task<IActionResult> Delete(Guid id, [FromQuery] int? expectedVersion, CancellationToken ct)
    {
        await _service.DeleteAsync(id, expectedVersion, tolerateMissing: false, ct);
        return NoContent();
    }
}

[ApiController]
[Authorize]
[Route("api/v1/categories")]
public sealed class CategoriesController : ControllerBase
{
    private readonly CategoriesService _service;

    public CategoriesController(CategoriesService service)
    {
        _service = service;
    }

    [HttpGet]
    public async Task<IActionResult> List([FromQuery] string? search, [FromQuery] int page = 1, [FromQuery] int pageSize = 50, CancellationToken ct = default) =>
        Ok(await _service.ListAsync(search, page, pageSize, ct));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<CategoryDto>> Get(Guid id, CancellationToken ct) =>
        Ok(await _service.GetAsync(id, ct));

    [HttpPost]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<ActionResult<CategoryDto>> Create([FromBody] CategoryUpsertRequest request, [FromQuery] Guid? id, CancellationToken ct)
    {
        var created = await _service.CreateAsync(id, request, ct);
        return CreatedAtAction(nameof(Get), new { id = created.Id }, created);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<ActionResult<CategoryDto>> Update(Guid id, [FromBody] CategoryUpsertRequest request, [FromQuery] int? expectedVersion, CancellationToken ct) =>
        Ok(await _service.UpdateAsync(id, request, expectedVersion, ct));

    [HttpDelete("{id:guid}")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<IActionResult> Delete(Guid id, [FromQuery] int? expectedVersion, CancellationToken ct)
    {
        await _service.DeleteAsync(id, expectedVersion, tolerateMissing: false, ct);
        return NoContent();
    }
}

[ApiController]
[Authorize]
[Route("api/v1/products")]
public sealed class ProductsController : ControllerBase
{
    private readonly ProductsService _service;

    public ProductsController(ProductsService service)
    {
        _service = service;
    }

    [HttpGet]
    public async Task<IActionResult> List([FromQuery] string? search, [FromQuery] int page = 1, [FromQuery] int pageSize = 50, CancellationToken ct = default) =>
        Ok(await _service.ListAsync(search, page, pageSize, ct));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<ProductDto>> Get(Guid id, CancellationToken ct) =>
        Ok(await _service.GetAsync(id, ct));

    [HttpPost]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<ActionResult<ProductDto>> Create([FromBody] ProductUpsertRequest request, [FromQuery] Guid? id, CancellationToken ct)
    {
        var created = await _service.CreateAsync(id, request, ct);
        return CreatedAtAction(nameof(Get), new { id = created.Id }, created);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<ActionResult<ProductDto>> Update(Guid id, [FromBody] ProductUpsertRequest request, [FromQuery] int? expectedVersion, CancellationToken ct) =>
        Ok(await _service.UpdateAsync(id, request, expectedVersion, ct));

    [HttpDelete("{id:guid}")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<IActionResult> Delete(Guid id, [FromQuery] int? expectedVersion, CancellationToken ct)
    {
        await _service.DeleteAsync(id, expectedVersion, tolerateMissing: false, ct);
        return NoContent();
    }
}
