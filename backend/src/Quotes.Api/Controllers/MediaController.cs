using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quotes.Api.Auth;
using Quotes.Application.Common;
using Quotes.Application.Features.Media;

namespace Quotes.Api.Controllers;

[ApiController]
[Authorize(Policy = AuthorizationPolicies.CanUploadMedia)]
[Route("api/v1/media")]
public sealed class MediaController : ControllerBase
{
    private readonly MediaUploadService _media;

    public MediaController(MediaUploadService media)
    {
        _media = media;
    }

    [HttpPost("upload")]
    [RequestSizeLimit(MediaUploadService.MaxFileSizeBytes + 1024 * 64)]
    public async Task<ActionResult<MediaUploadResponse>> Upload(
        IFormFile? file,
        [FromForm] string folder = "vouchers",
        CancellationToken ct = default)
    {
        if (file is null)
        {
            throw AppException.BadRequest("FILE_REQUIRED", "Debes adjuntar un archivo de imagen.");
        }

        await using var stream = file.OpenReadStream();
        return Ok(await _media.UploadAsync(stream, file.FileName, file.Length, folder, ct));
    }
}
