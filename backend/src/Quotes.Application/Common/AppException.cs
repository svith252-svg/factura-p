namespace Quotes.Application.Common;

/// <summary>
/// Error de aplicacion que el middleware traduce a ProblemDetails (RFC 7807).
/// Los mensajes van en espanol y nunca exponen detalles internos.
/// </summary>
public sealed class AppException : Exception
{
    public int StatusCode { get; }
    public string ErrorCode { get; }
    public IDictionary<string, string[]>? Errors { get; }

    public AppException(int statusCode, string errorCode, string message, IDictionary<string, string[]>? errors = null)
        : base(message)
    {
        StatusCode = statusCode;
        ErrorCode = errorCode;
        Errors = errors;
    }

    public static AppException NotFound(string message) => new(404, "NOT_FOUND", message);
    public static AppException Unauthorized(string errorCode, string message) => new(401, errorCode, message);
    public static AppException Forbidden(string message) => new(403, "FORBIDDEN", message);
    public static AppException Conflict(string errorCode, string message) => new(409, errorCode, message);
    public static AppException BadRequest(string errorCode, string message) => new(400, errorCode, message);

    public static AppException VersionConflict(int currentVersion) =>
        new(409, "VERSION_CONFLICT", $"El registro fue modificado por otro usuario (version actual {currentVersion}). Actualiza los datos e intenta nuevamente.");
}

public sealed record PagedResult<T>(IReadOnlyList<T> Items, int Page, int PageSize, int TotalCount);
