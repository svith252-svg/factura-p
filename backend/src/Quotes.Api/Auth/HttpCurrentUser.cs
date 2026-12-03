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
}
