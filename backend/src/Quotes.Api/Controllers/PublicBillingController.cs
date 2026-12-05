using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Quotes.Api.Auth;
using Quotes.Application.Features.Integrations;

namespace Quotes.Api.Controllers;

[ApiController]
[Route("api/v1/public/receipts")]
[Authorize(AuthenticationSchemes = ApiKeyAuthenticationHandler.SchemeName)]
[EnableRateLimiting("ApiKeyPerCompany")]
public sealed class PublicBillingController : ControllerBase
{
    private readonly PublicBillingService _service;

    public PublicBillingController(PublicBillingService service)
    {
        _service = service;
    }

    [HttpPost("emit")]
    [Authorize(Policy = "ApiKeyReceiptWrite")]
    public async Task<ActionResult<PublicReceiptStatusDto>> Emit(
        [FromBody] PublicReceiptEmitRequest request,
        [FromHeader(Name = "Idempotency-Key")] string? idempotencyKey,
        CancellationToken ct) =>
        Ok(await _service.EmitAsync(request, idempotencyKey, ct));

    [HttpGet("{id:guid}")]
    [Authorize(Policy = "ApiKeyReceiptRead")]
    public async Task<ActionResult<PublicReceiptStatusDto>> Get(Guid id, CancellationToken ct) =>
        Ok(await _service.GetAsync(id, ct));
}
