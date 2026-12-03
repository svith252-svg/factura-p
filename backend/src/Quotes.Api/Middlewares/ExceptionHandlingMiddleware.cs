using System.Text.Json;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Quotes.Application.Common;
using Quotes.Domain.Common;

namespace Quotes.Api.Middlewares;

public sealed class ExceptionHandlingMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<ExceptionHandlingMiddleware> _logger;

    public ExceptionHandlingMiddleware(RequestDelegate next, ILogger<ExceptionHandlingMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (Exception ex) when (!context.Response.HasStarted)
        {
            await WriteProblemAsync(context, ex);
        }
    }

    private async Task WriteProblemAsync(HttpContext context, Exception exception)
    {
        var (status, errorCode, title, detail, errors) = exception switch
        {
            ValidationException fv => (
                StatusCodes.Status400BadRequest,
                "VALIDATION_ERROR",
                "Datos de entrada no validos",
                "Revisa los campos marcados e intenta nuevamente.",
                fv.Errors
                    .GroupBy(e => ToCamelCase(e.PropertyName))
                    .ToDictionary(g => g.Key, g => g.Select(e => e.ErrorMessage).Distinct().ToArray())
            ),
            AppException app => (
                app.StatusCode,
                app.ErrorCode,
                GetTitle(app.StatusCode),
                app.Message,
                app.Errors
            ),
            DomainException dom => (
                StatusCodes.Status400BadRequest,
                dom.ErrorCode,
                "Regla de negocio incumplida",
                dom.Message,
                (IDictionary<string, string[]>?)null
            ),
            _ => (
                StatusCodes.Status500InternalServerError,
                "INTERNAL_SERVER_ERROR",
                "Error interno del servidor",
                "Ocurrio un error inesperado al procesar la solicitud.",
                (IDictionary<string, string[]>?)null
            )
        };

        if (status >= 500)
        {
            _logger.LogError(exception, "Error no controlado en {Method} {Path}", context.Request.Method, context.Request.Path);
        }

        var problem = new ProblemDetails
        {
            Status = status,
            Title = title,
            Detail = detail,
            Instance = context.Request.Path
        };
        problem.Extensions["errorCode"] = errorCode;
        problem.Extensions["traceId"] = context.TraceIdentifier;
        if (errors is not null)
        {
            problem.Extensions["errors"] = errors;
        }

        context.Response.StatusCode = status;
        context.Response.ContentType = "application/problem+json; charset=utf-8";
        await JsonSerializer.SerializeAsync(context.Response.Body, problem, JsonDefaults.Options, context.RequestAborted);
    }

    private static string GetTitle(int status) => status switch
    {
        400 => "Solicitud invalida",
        401 => "No autenticado",
        403 => "Acceso denegado",
        404 => "Recurso no encontrado",
        409 => "Conflicto de estado o version",
        _ => "Error al procesar la solicitud"
    };

    private static string ToCamelCase(string name)
    {
        if (string.IsNullOrEmpty(name)) return "general";
        return char.ToLowerInvariant(name[0]) + name[1..];
    }
}
