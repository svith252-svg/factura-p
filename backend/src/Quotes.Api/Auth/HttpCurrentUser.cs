using System.Security.Claims;
using Quotes.Application.Abstractions;
using Quotes.Domain.Enums;

namespace Quotes.Api.Auth;

public sealed class HttpCurrentUser : ICurrentUser
{
    private readonly IHttpContextAccessor _http;

    public HttpCurrentUser(IHttpContextAccessor http)
    {
        _http = http;
    }

    private ClaimsPrincipal? Principal => _http.HttpContext?.User;

    public bool IsAuthenticated => Principal?.Identity?.IsAuthenticated == true;
    public bool IsSuperAdmin =>
        PlatformRole == global::Quotes.Domain.Enums.PlatformRole.PlatformAdmin;
    public PlatformRole PlatformRole
    {
        get
        {
            if (Enum.TryParse<PlatformRole>(Principal?.FindFirstValue("platform_role"), true, out var role) &&
                Enum.IsDefined(role))
            {
                return role;
            }

            return bool.TryParse(Principal?.FindFirstValue("is_super_admin"), out var isSuperAdmin) && isSuperAdmin
                ? global::Quotes.Domain.Enums.PlatformRole.PlatformAdmin
                : global::Quotes.Domain.Enums.PlatformRole.None;
        }
    }
    public bool IsApiKeyAuth => Principal?.Identity?.AuthenticationType == "ApiKey";

    public Guid? UserId
    {
        get
        {
            var raw = Principal?.FindFirstValue(ClaimTypes.NameIdentifier) ?? Principal?.FindFirstValue("sub");
            return Guid.TryParse(raw, out var id) ? id : null;
        }
    }

    public Guid? CompanyId
    {
        get
        {
            var raw = Principal?.FindFirstValue("company_id");
            return Guid.TryParse(raw, out var id) ? id : null;
        }
    }

    public UserRole? Role
    {
        get
        {
            var raw = Principal?.FindFirstValue(ClaimTypes.Role);
            return Enum.TryParse<UserRole>(raw, out var role) ? role : null;
        }
    }
}

public static class AuthorizationPolicies
{
    public const string AdminOnly = "AdminOnly";
    public const string CanManageClients = "CanManageClients";
    public const string CanUploadMedia = "CanUploadMedia";
    public const string CanAcceptQuotes = "CanAcceptQuotes";
    public const string CanManageCash = "CanManageCash";
    public const string CanRecordCashMovement = "CanRecordCashMovement";
    public const string RequirePlatformAdmin = "RequirePlatformAdmin";
    public const string RequireSuperAdmin = RequirePlatformAdmin;
}
