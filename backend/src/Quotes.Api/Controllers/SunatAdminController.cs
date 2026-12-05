using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quotes.Api.Auth;
using Quotes.Application.Features.FiscalConfig;

namespace Quotes.Api.Controllers;

[ApiController]
[Authorize(Policy = AuthorizationPolicies.RequirePlatformAdmin)]
[Route("api/v1/admin")]
public sealed class SunatAdminController(SunatAdminService service) : ControllerBase
{
    [HttpGet("sunat-queue")]
    public async Task<ActionResult<IReadOnlyList<SunatQueueItemDto>>> GetQueue(CancellationToken ct) =>
        Ok(await service.GetQueueAsync(ct));

    [HttpGet("certificates/expiring")]
    public async Task<ActionResult<IReadOnlyList<ExpiringCertificateDto>>> GetExpiringCertificates(CancellationToken ct) =>
        Ok(await service.GetExpiringCertificatesAsync(ct));
}
