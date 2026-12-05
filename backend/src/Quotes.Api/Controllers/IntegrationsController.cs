using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quotes.Api.Auth;
using Quotes.Application.Features.Integrations;

namespace Quotes.Api.Controllers;

[ApiController]
[Authorize(Policy = AuthorizationPolicies.AdminOnly)]
[Route("api/v1/integrations")]
public sealed class IntegrationsController : ControllerBase
{
    private readonly IntegrationsService _service;

    public IntegrationsController(IntegrationsService service)
    {
        _service = service;
    }

    [HttpGet("api-keys")]
    public async Task<ActionResult<IReadOnlyList<ApiKeyDto>>> ListApiKeys(CancellationToken ct) =>
        Ok(await _service.ListApiKeysAsync(ct));

    [HttpPost("api-keys")]
    public async Task<ActionResult<CreateApiKeyResponse>> CreateApiKey(
        [FromBody] CreateApiKeyRequest request,
        CancellationToken ct)
    {
        var result = await _service.CreateApiKeyAsync(request, ct);
        return CreatedAtAction(nameof(ListApiKeys), result);
    }

    [HttpDelete("api-keys/{id:guid}")]
    public async Task<IActionResult> RevokeApiKey(Guid id, CancellationToken ct)
    {
        await _service.RevokeApiKeyAsync(id, ct);
        return NoContent();
    }

    [HttpGet("webhooks")]
    public async Task<ActionResult<IReadOnlyList<WebhookEndpointDto>>> ListWebhooks(CancellationToken ct) =>
        Ok(await _service.ListWebhooksAsync(ct));

    [HttpPost("webhooks")]
    public async Task<ActionResult<CreateWebhookResponse>> CreateWebhook(
        [FromBody] CreateWebhookRequest request,
        CancellationToken ct)
    {
        var result = await _service.CreateWebhookAsync(request, ct);
        return CreatedAtAction(nameof(ListWebhooks), result);
    }

    [HttpPost("webhooks/{id:guid}/test")]
    public async Task<ActionResult<WebhookTestResponse>> TestWebhook(Guid id, CancellationToken ct) =>
        Accepted(await _service.QueueWebhookTestAsync(id, ct));
}
