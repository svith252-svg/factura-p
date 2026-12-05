using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Auth;
using Quotes.Domain.Entities.Settings;
using Quotes.Domain.Enums;

namespace Quotes.Application.Features.AdminPlatform;

public sealed record AdminCompanyDto(
    Guid Id,
    string Name,
    IndustryCode IndustryCode,
    string PlanCode,
    CompanyStatus Status);

public sealed record AdminCompanyPage(
    IReadOnlyList<AdminCompanyDto> Items,
    int Page,
    int PageSize,
    int TotalCount,
    int TotalPages);

public sealed record CreatePlatformCompanyRequest(string Name, IndustryCode IndustryCode, string PlanCode);

public sealed record UpdatePlatformCompanyRequest(bool? IsActive, IndustryCode? IndustryCode, string? PlanCode);

public sealed record CompanyModuleToggle(string? ModuleCode, bool IsEnabled);

public sealed record UpdateCompanyModulesRequest(IReadOnlyList<CompanyModuleToggle>? Modules);

public sealed record CompanyModuleAdminDto(string ModuleCode, bool IsEnabled);

public sealed class AdminPlatformService
{
    private const int MaxPageSize = 100;
    private readonly IAppDbContext _db;

    public AdminPlatformService(IAppDbContext db)
    {
        _db = db;
    }

    public async Task<AdminCompanyPage> ListCompaniesAsync(int page, int pageSize, CancellationToken ct)
    {
        if (page < 1 || pageSize < 1 || pageSize > MaxPageSize
            || (long)(page - 1) * pageSize > int.MaxValue)
        {
            throw AppException.BadRequest("INVALID_PAGINATION", "La paginacion solicitada no es valida.");
        }

        var companies = _db.Companies.IgnoreQueryFilters().AsNoTracking();
        var totalCount = await companies.CountAsync(ct);
        var items = await companies
            .OrderBy(company => company.Name)
            .ThenBy(company => company.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(company => new AdminCompanyDto(
                company.Id,
                company.Name,
                company.IndustryCode,
                company.PlanCode,
                company.Status))
            .ToListAsync(ct);

        var totalPages = (int)Math.Ceiling(totalCount / (double)pageSize);
        return new AdminCompanyPage(items, page, pageSize, totalCount, totalPages);
    }

    public async Task<AdminCompanyDto> CreateCompanyAsync(CreatePlatformCompanyRequest request, CancellationToken ct)
    {
        var name = request.Name?.Trim() ?? string.Empty;
        var planCode = request.PlanCode?.Trim().ToUpperInvariant() ?? string.Empty;
        ValidateCompany(name, request.IndustryCode, planCode);

        var company = new Company
        {
            Id = EntityBase.NewId(),
            Name = name,
            IndustryCode = request.IndustryCode,
            PlanCode = planCode,
            Status = CompanyStatus.ACTIVA,
            IsActive = true
        };
        _db.Companies.Add(company);
        await _db.SaveChangesAsync(ct);
        return ToDto(company);
    }

    public async Task<AdminCompanyDto> UpdateCompanyAsync(
        Guid companyId,
        UpdatePlatformCompanyRequest request,
        CancellationToken ct)
    {
        if (!request.IsActive.HasValue && !request.IndustryCode.HasValue && request.PlanCode is null)
        {
            throw AppException.BadRequest("EMPTY_COMPANY_UPDATE", "Indica al menos un campo para actualizar.");
        }

        var company = await _db.Companies.IgnoreQueryFilters()
            .FirstOrDefaultAsync(item => item.Id == companyId, ct)
            ?? throw AppException.NotFound("No se encontro la empresa solicitada.");

        if (request.IndustryCode.HasValue)
        {
            if (!Enum.IsDefined(typeof(IndustryCode), request.IndustryCode.Value))
            {
                throw AppException.BadRequest("INVALID_INDUSTRY_CODE", "El rubro indicado no es valido.");
            }

            company.IndustryCode = request.IndustryCode.Value;
        }

        if (request.PlanCode is not null)
        {
            var planCode = request.PlanCode.Trim().ToUpperInvariant();
            if (planCode.Length is 0 or > 50)
            {
                throw AppException.BadRequest("INVALID_PLAN_CODE", "El codigo del plan debe tener entre 1 y 50 caracteres.");
            }

            company.PlanCode = planCode;
        }

        if (request.IsActive.HasValue)
        {
            company.IsActive = request.IsActive.Value;
            company.Status = request.IsActive.Value ? CompanyStatus.ACTIVA : CompanyStatus.SUSPENDIDA;
        }

        await _db.SaveChangesAsync(ct);
        return ToDto(company);
    }

    public async Task<IReadOnlyList<CompanyModuleAdminDto>> UpdateModulesAsync(
        Guid companyId,
        UpdateCompanyModulesRequest request,
        CancellationToken ct)
    {
        if (request.Modules is null || request.Modules.Count == 0)
        {
            throw AppException.BadRequest("MODULES_REQUIRED", "Indica los modulos que deseas actualizar.");
        }

        if (!await _db.Companies.IgnoreQueryFilters().AnyAsync(company => company.Id == companyId, ct))
        {
            throw AppException.NotFound("No se encontro la empresa solicitada.");
        }

        var moduleStates = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
        foreach (var module in request.Modules)
        {
            if (module is null)
            {
                throw AppException.BadRequest("INVALID_MODULE_CODE", "Cada modulo debe incluir un codigo valido.");
            }

            var moduleCode = module.ModuleCode?.Trim() ?? string.Empty;
            if (moduleCode.Length is 0 or > 64)
            {
                throw AppException.BadRequest("INVALID_MODULE_CODE", "Cada codigo de modulo debe tener entre 1 y 64 caracteres.");
            }

            if (!moduleStates.TryAdd(moduleCode, module.IsEnabled))
            {
                throw AppException.BadRequest("DUPLICATE_MODULE_CODE", "No repitas codigos de modulo en la misma solicitud.");
            }
        }

        var moduleCodes = moduleStates.Keys.ToArray();
        var existingModules = await _db.CompanyModules.IgnoreQueryFilters()
            .Where(module => module.CompanyId == companyId
                             && module.DeletedAtUtc == null
                             && moduleCodes.Contains(module.ModuleCode))
            .ToListAsync(ct);

        foreach (var (moduleCode, isEnabled) in moduleStates)
        {
            var module = existingModules.FirstOrDefault(item =>
                string.Equals(item.ModuleCode, moduleCode, StringComparison.OrdinalIgnoreCase));
            if (module is null)
            {
                _db.CompanyModules.Add(new CompanyModule
                {
                    Id = EntityBase.NewId(),
                    CompanyId = companyId,
                    ModuleCode = moduleCode,
                    IsEnabled = isEnabled
                });
            }
            else
            {
                module.IsEnabled = isEnabled;
            }
        }

        await _db.SaveChangesAsync(ct);
        return await _db.CompanyModules.IgnoreQueryFilters()
            .AsNoTracking()
            .Where(module => module.CompanyId == companyId && module.DeletedAtUtc == null)
            .OrderBy(module => module.ModuleCode)
            .Select(module => new CompanyModuleAdminDto(module.ModuleCode, module.IsEnabled))
            .ToListAsync(ct);
    }

    private static void ValidateCompany(string name, IndustryCode industryCode, string planCode)
    {
        if (name.Length is 0 or > 200)
        {
            throw AppException.BadRequest("INVALID_COMPANY_NAME", "El nombre de la empresa debe tener entre 1 y 200 caracteres.");
        }

        if (!Enum.IsDefined(typeof(IndustryCode), industryCode))
        {
            throw AppException.BadRequest("INVALID_INDUSTRY_CODE", "El rubro indicado no es valido.");
        }

        if (planCode.Length is 0 or > 50)
        {
            throw AppException.BadRequest("INVALID_PLAN_CODE", "El codigo del plan debe tener entre 1 y 50 caracteres.");
        }
    }

    private static AdminCompanyDto ToDto(Company company) =>
        new(company.Id, company.Name, company.IndustryCode, company.PlanCode, company.Status);
}
