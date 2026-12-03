using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quotes.Application.Features.Sync;

namespace Quotes.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/sync")]
public sealed class SyncController : ControllerBase
{
    private readonly SyncService _sync;

    public SyncController(SyncService sync)
    {
        _sync = sync;
    }

    [HttpPost("push")]
    public async Task<ActionResult<SyncPushResponse>> Push([FromBody] SyncPushRequest request, CancellationToken ct) =>
        Ok(await _sync.PushAsync(request, ct));

    [HttpGet("pull")]
    public async Task<ActionResult<SyncPullResponse>> Pull(
        [FromQuery] DateTime? cursor,
        [FromQuery] Guid? afterId,
        [FromQuery] int limit = 200,
        CancellationToken ct = default) =>
        Ok(await _sync.PullAsync(cursor, afterId, limit, ct));
}
