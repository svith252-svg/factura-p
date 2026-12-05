using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quotes.Api.Auth;
using Quotes.Application.Common;
using Quotes.Application.Features.FiscalConfig;

namespace Quotes.Api.Controllers;

/// <summary>Consulta y actualiza la configuración fiscal de la empresa activa.</summary>
[ApiController]
[Authorize]
[Route("api/v1/fiscal")]
public sealed class FiscalConfigController(FiscalConfigService service) : ControllerBase
{
    /// <summary>Obtiene la configuración fiscal sin revelar credenciales.</summary>
    [HttpGet("config")]
    public async Task<ActionResult<FiscalConfigResponse>> GetConfig(CancellationToken ct) =>
        Ok(await service.GetAsync(ct));

    /// <summary>Actualiza las credenciales SOL y preferencias del proveedor fiscal.</summary>
    [HttpPut("config")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<ActionResult<FiscalConfigResponse>> UpdateConfig(
        [FromBody] UpdateFiscalConfigRequest request,
        CancellationToken ct) =>
        Ok(await service.UpdateAsync(request, ct));

    /// <summary>Valida y almacena cifrado el certificado PKCS#12 de la empresa.</summary>
    [HttpPost("certificate")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    [RequestSizeLimit(FiscalConfigService.MaxCertificateSizeBytes + 64 * 1024)]
    public async Task<ActionResult<FiscalConfigResponse>> UploadCertificate(
        IFormFile? file,
        [FromForm] string? password,
        CancellationToken ct)
    {
        if (file is null)
        {
            throw AppException.BadRequest("FILE_REQUIRED", "Debes adjuntar un certificado .pfx.");
        }

        await using var stream = file.OpenReadStream();
        return Ok(await service.UploadCertificateAsync(file.FileName, stream, file.Length, password ?? string.Empty, ct));
    }

    [HttpPost("test-connection")]
    [Authorize(Policy = AuthorizationPolicies.AdminOnly)]
    public async Task<ActionResult<FiscalConnectionTestResponse>> TestConnection(CancellationToken ct) =>
        Ok(await service.TestConnectionAsync(ct));
}

[ApiController]
[Authorize(Policy = AuthorizationPolicies.AdminOnly)]
[Route("api/v1/fiscal")]
public sealed class FiscalOperationsController(FiscalOperationsService service) : ControllerBase
{
    [HttpPost("daily-summaries")]
    public async Task<ActionResult<SunatDailySummaryDto>> CreateDailySummary(
        [FromBody] CreateDailySummaryRequest request,
        CancellationToken ct) =>
        Ok(await service.CreateDailySummaryAsync(request, ct));

    [HttpPost("void-communications")]
    public async Task<ActionResult<SunatDailySummaryDto>> CreateVoidCommunication(
        [FromBody] CreateVoidCommunicationRequest request,
        CancellationToken ct) =>
        Ok(await service.CreateVoidCommunicationAsync(request, ct));
}
