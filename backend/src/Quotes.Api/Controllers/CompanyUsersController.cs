using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quotes.Api.Auth;
using Quotes.Application.Features.Auth;

namespace Quotes.Api.Controllers;

/// <summary>Gestiona usuarios y roles limitados a la empresa activa.</summary>
[ApiController]
[Authorize(Policy = AuthorizationPolicies.AdminOnly)]
[Route("api/v1/company-users")]
public sealed class CompanyUsersController(ICompanyUsersService service) : ControllerBase
{
    /// <summary>Lista las membresias de usuario de la empresa activa.</summary>
    [HttpGet]
    [ProducesResponseType(typeof(IReadOnlyList<CompanyUserDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<CompanyUserDto>>> List(CancellationToken ct) =>
        Ok(await service.ListAsync(ct));

    /// <summary>Obtiene una membresia de usuario perteneciente a la empresa activa.</summary>
    [HttpGet("{userId:guid}")]
    [ProducesResponseType(typeof(CompanyUserDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<CompanyUserDto>> Get(Guid userId, CancellationToken ct) =>
        Ok(await service.GetAsync(userId, ct));

    /// <summary>Crea un usuario y su membresia administradora en la empresa activa.</summary>
    [HttpPost]
    [ProducesResponseType(typeof(CompanyUserDto), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<CompanyUserDto>> Create(
        [FromBody] CreateCompanyUserRequest request,
        CancellationToken ct)
    {
        var created = await service.CreateAsync(request, ct);
        return CreatedAtAction(nameof(Get), new { userId = created.UserId }, created);
    }

    /// <summary>Actualiza el rol o estado de una membresia de la empresa activa.</summary>
    [HttpPut("{userId:guid}")]
    [ProducesResponseType(typeof(CompanyUserDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<CompanyUserDto>> Update(
        Guid userId,
        [FromBody] UpdateCompanyUserRequest request,
        CancellationToken ct) =>
        Ok(await service.UpdateAsync(userId, request, ct));
}
