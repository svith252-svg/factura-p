using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quotes.Api.Auth;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Application.Features.Media;

namespace Quotes.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/media")]
public sealed class MediaController : ControllerBase
{
    private readonly MediaUploadService _media;
    private readonly ICurrentUser _currentUser;

    public MediaController(MediaUploadService media, ICurrentUser currentUser)
    {
        _media = media;
        _currentUser = currentUser;
    }

    [HttpPost("upload")]
    [Authorize(Policy = AuthorizationPolicies.CanUploadMedia)]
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
        var companyId = _currentUser.CompanyId
                        ?? throw AppException.Unauthorized("COMPANY_REQUIRED", "No se pudo identificar la empresa activa.");
        return Ok(await _media.UploadAsync(companyId, stream, file.FileName, file.Length, folder, ct));
    }

    [HttpGet("files/{companyId:guid}/{folder}/{fileName}")]
    [HttpGet("/uploads/{companyId:guid}/{folder}/{fileName}")]
    public async Task<IActionResult> Download(
        Guid companyId,
        string folder,
        string fileName,
        CancellationToken ct)
    {
        var activeCompanyId = _currentUser.CompanyId
                              ?? throw AppException.Unauthorized("COMPANY_REQUIRED", "No se pudo identificar la empresa activa.");
        if (activeCompanyId != companyId)
        {
            return Forbid();
        }

        var file = await _media.OpenPrivateAsync(companyId, folder, fileName, ct);
        if (file is null)
        {
            return NotFound();
        }

        Response.Headers["Cache-Control"] = "private, no-store";
        return File(file.Content, file.ContentType);
    }
}
