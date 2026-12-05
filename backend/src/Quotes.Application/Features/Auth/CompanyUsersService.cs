using System.Net.Mail;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Auth;
using Quotes.Domain.Enums;

namespace Quotes.Application.Features.Auth;

/// <summary>Datos para crear un usuario y asignarle un rol en la empresa activa.</summary>
public sealed record CreateCompanyUserRequest(string Email, string FullName, string Password, UserRole Role);

/// <summary>Datos para cambiar el rol o estado de una membresía de la empresa activa.</summary>
public sealed record UpdateCompanyUserRequest(UserRole Role, bool IsActive);

/// <summary>Usuario y rol asignado dentro de la empresa activa.</summary>
public sealed record CompanyUserDto(
    Guid UserId,
    string Email,
    string FullName,
    UserRole Role,
    bool IsActive,
    DateTimeOffset CreatedAtUtc);

public sealed class CreateCompanyUserRequestValidator : AbstractValidator<CreateCompanyUserRequest>
{
    public CreateCompanyUserRequestValidator()
    {
        RuleFor(request => request.Email)
            .NotEmpty()
            .EmailAddress()
            .MaximumLength(150)
            .WithName("Correo");
        RuleFor(request => request.FullName).NotEmpty().MaximumLength(200).WithName("Nombre");
        RuleFor(request => request.Password).NotEmpty().MinimumLength(12).MaximumLength(200).WithName("Contrasena");
        RuleFor(request => request.Role).IsInEnum().WithName("Rol");
    }
}

public sealed class UpdateCompanyUserRequestValidator : AbstractValidator<UpdateCompanyUserRequest>
{
    public UpdateCompanyUserRequestValidator()
    {
        RuleFor(request => request.Role).IsInEnum().WithName("Rol");
    }
}

public interface ICompanyUsersService
{
    Task<IReadOnlyList<CompanyUserDto>> ListAsync(CancellationToken ct);
    Task<CompanyUserDto> GetAsync(Guid userId, CancellationToken ct);
    Task<CompanyUserDto> CreateAsync(CreateCompanyUserRequest request, CancellationToken ct);
    Task<CompanyUserDto> UpdateAsync(Guid userId, UpdateCompanyUserRequest request, CancellationToken ct);
}

public sealed class CompanyUsersService : ICompanyUsersService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _currentUser;
    private readonly IPasswordHasher _passwordHasher;
    private readonly IValidator<CreateCompanyUserRequest> _createValidator;
    private readonly IValidator<UpdateCompanyUserRequest> _updateValidator;

    public CompanyUsersService(
        IAppDbContext db,
        ICurrentUser currentUser,
        IPasswordHasher passwordHasher,
        IValidator<CreateCompanyUserRequest> createValidator,
        IValidator<UpdateCompanyUserRequest> updateValidator)
    {
        _db = db;
        _currentUser = currentUser;
        _passwordHasher = passwordHasher;
        _createValidator = createValidator;
        _updateValidator = updateValidator;
    }

    public async Task<IReadOnlyList<CompanyUserDto>> ListAsync(CancellationToken ct)
    {
        var companyId = GetCompanyId();
        var rows = await (
            from membership in _db.CompanyMemberships.AsNoTracking()
            join user in _db.Users.IgnoreQueryFilters().AsNoTracking()
                on membership.UserId equals user.Id
            where membership.CompanyId == companyId && user.DeletedAtUtc == null && user.PlatformRole == PlatformRole.None
            orderby user.FullName, user.Id
            select new
            {
                user.Id,
                user.Email,
                user.FullName,
                membership.Role,
                membership.IsActive,
                membership.CreatedAtUtc
            }).ToListAsync(ct);

        return rows.Select(row => ToDto(
            row.Id,
            row.Email,
            row.FullName,
            row.Role,
            row.IsActive,
            row.CreatedAtUtc)).ToArray();
    }

    public async Task<CompanyUserDto> GetAsync(Guid userId, CancellationToken ct)
    {
        var row = await FindUserAsync(userId, ct);
        return ToDto(row.User.Id, row.User.Email, row.User.FullName, row.Membership.Role,
            row.Membership.IsActive, row.Membership.CreatedAtUtc);
    }

    public async Task<CompanyUserDto> CreateAsync(CreateCompanyUserRequest request, CancellationToken ct)
    {
        await _createValidator.ValidateAndThrowAsync(request, ct);
        var companyId = GetCompanyId();
        var email = request.Email.Trim().ToLowerInvariant();
        if (!MailAddress.TryCreate(email, out _))
        {
            throw AppException.BadRequest("INVALID_USER_EMAIL", "Ingresa un correo valido.");
        }

        var user = await _db.Users.IgnoreQueryFilters()
            .FirstOrDefaultAsync(
                item => item.CompanyId == companyId && item.Email == email && item.DeletedAtUtc == null,
                ct);
        if (user is not null)
        {
            var existingMembership = await _db.CompanyMemberships
                .FirstOrDefaultAsync(
                    membership => membership.CompanyId == companyId && membership.UserId == user.Id,
                    ct);
            if (existingMembership is not null)
            {
                throw AppException.Conflict(
                    "COMPANY_USER_EXISTS",
                    "Ya existe una membresia para ese correo en la empresa.");
            }

            if (!user.IsActive)
            {
                throw AppException.Conflict(
                    "USER_ACCOUNT_INACTIVE",
                    "La cuenta asociada al correo esta inactiva y no puede agregarse.");
            }
        }
        else
        {
            user = new User
            {
                Id = EntityBase.NewId(),
                CompanyId = companyId,
                DefaultCompanyId = companyId,
                Email = email,
                FullName = request.FullName.Trim(),
                PasswordHash = _passwordHasher.Hash(request.Password),
                Role = request.Role,
                IsActive = true
            };
            _db.Users.Add(user);
        }

        var membership = new CompanyMembership
        {
            Id = EntityBase.NewId(),
            UserId = user.Id,
            CompanyId = companyId,
            Role = request.Role,
            IsDefault = true,
            IsActive = true
        };
        _db.CompanyMemberships.Add(membership);
        await _db.SaveChangesAsync(ct);

        return ToDto(user.Id, user.Email, user.FullName, membership.Role, membership.IsActive, membership.CreatedAtUtc);
    }

    public async Task<CompanyUserDto> UpdateAsync(
        Guid userId,
        UpdateCompanyUserRequest request,
        CancellationToken ct)
    {
        await _updateValidator.ValidateAndThrowAsync(request, ct);
        var row = await FindUserAsync(userId, ct);
        if (_currentUser.UserId == userId &&
            (!request.IsActive || request.Role != UserRole.Admin))
        {
            throw AppException.BadRequest(
                "SELF_ADMIN_MEMBERSHIP_CHANGE",
                "No puedes desactivar ni cambiar el rol administrador de tu propia membresia.");
        }

        row.Membership.Role = request.Role;
        row.Membership.IsActive = request.IsActive;
        if (row.User.CompanyId == row.Membership.CompanyId ||
            row.User.DefaultCompanyId == row.Membership.CompanyId)
        {
            row.User.Role = request.Role;
        }

        await _db.SaveChangesAsync(ct);
        return ToDto(row.User.Id, row.User.Email, row.User.FullName, row.Membership.Role,
            row.Membership.IsActive, row.Membership.CreatedAtUtc);
    }

    private async Task<(User User, CompanyMembership Membership)> FindUserAsync(Guid userId, CancellationToken ct)
    {
        var companyId = GetCompanyId();
        var membership = await _db.CompanyMemberships
            .FirstOrDefaultAsync(item => item.CompanyId == companyId && item.UserId == userId, ct)
            ?? throw AppException.NotFound("No se encontro el usuario de la empresa.");
        var user = await _db.Users.IgnoreQueryFilters()
            .FirstOrDefaultAsync(item => item.Id == userId && item.DeletedAtUtc == null && item.PlatformRole == PlatformRole.None, ct)
            ?? throw AppException.NotFound("No se encontro el usuario de la empresa.");
        return (user, membership);
    }

    private Guid GetCompanyId() =>
        _currentUser.CompanyId
        ?? throw AppException.Unauthorized("TENANT_REQUIRED", "No se pudo identificar la empresa.");

    private static CompanyUserDto ToDto(
        Guid userId,
        string email,
        string fullName,
        UserRole role,
        bool isActive,
        DateTime createdAtUtc) =>
        new(userId, email, fullName, role, isActive,
            new DateTimeOffset(DateTime.SpecifyKind(createdAtUtc, DateTimeKind.Utc)));
}
