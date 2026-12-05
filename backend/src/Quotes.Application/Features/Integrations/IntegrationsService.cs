using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Integrations;
using Quotes.Domain.Enums;

namespace Quotes.Application.Features.Integrations;

public sealed record CreateApiKeyRequest(string Name, IReadOnlyList<string>? Scopes, DateTimeOffset? ExpiresAtUtc);

public sealed record ApiKeyDto(
    Guid Id,
    string Name,
    string KeyPrefix,
    IReadOnlyList<string> Scopes,
    int RateLimitPerMinute,
    DateTime? LastUsedAtUtc,
    DateTime? ExpiresAtUtc,
    bool IsActive);

public sealed record CreateApiKeyResponse(ApiKeyDto ApiKey, string Secret);

public sealed record CreateWebhookRequest(string Url, IReadOnlyList<string> SubscribedEvents);

public sealed record WebhookEndpointDto(
    Guid Id,
    string Url,
    IReadOnlyList<string> SubscribedEvents,
    bool IsActive,
    DateTime CreatedAtUtc,
    string? LastDeliveryStatus,
    int? LastHttpStatusCode);

public sealed record CreateWebhookResponse(WebhookEndpointDto Endpoint, string SigningSecret);

public sealed record WebhookTestResponse(Guid DeliveryId, string Status);

public sealed class IntegrationsService
{
    public static readonly string[] AllowedApiScopes = ["receipts:read", "receipts:write"];
    public static readonly string[] AllowedWebhookEvents =
        ["receipt.accepted", "receipt.rejected", "payment.confirmed"];

    private const int DefaultRateLimitPerMinute = 60;
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _currentUser;
    private readonly ISecretProtector _secretProtector;
    private readonly IDateTimeProvider _clock;

    public IntegrationsService(
        IAppDbContext db,
        ICurrentUser currentUser,
        ISecretProtector secretProtector,
        IDateTimeProvider clock)
    {
        _db = db;
        _currentUser = currentUser;
        _secretProtector = secretProtector;
        _clock = clock;
    }

    public async Task<IReadOnlyList<ApiKeyDto>> ListApiKeysAsync(CancellationToken ct)
    {
        var companyId = GetCompanyId();
        var keys = await _db.CompanyApiKeys.AsNoTracking()
            .Where(item => item.CompanyId == companyId)
            .OrderByDescending(item => item.CreatedAtUtc)
            .ToListAsync(ct);
        return keys.Select(ToApiKeyDto).ToArray();
    }

    public async Task<CreateApiKeyResponse> CreateApiKeyAsync(CreateApiKeyRequest request, CancellationToken ct)
    {
        var companyId = GetCompanyId();
        var userId = _currentUser.UserId
                     ?? throw AppException.Unauthorized("USER_REQUIRED", "No se pudo identificar al usuario.");
        if (string.IsNullOrWhiteSpace(request.Name) || request.Name.Trim().Length > 100)
        {
            throw AppException.BadRequest("INVALID_API_KEY_NAME", "El nombre de la API key es obligatorio y no debe exceder 100 caracteres.");
        }

        var scopes = request.Scopes?.Distinct(StringComparer.Ordinal).ToArray() ?? AllowedApiScopes;
        if (scopes.Length == 0 || scopes.Any(scope => !AllowedApiScopes.Contains(scope, StringComparer.Ordinal)))
        {
            throw AppException.BadRequest("INVALID_API_KEY_SCOPES", "La API key debe usar scopes receipts:read y/o receipts:write.");
        }

        var expiresAtUtc = request.ExpiresAtUtc?.UtcDateTime;
        if (expiresAtUtc.HasValue && expiresAtUtc.Value <= _clock.UtcNow)
        {
            throw AppException.BadRequest("INVALID_API_KEY_EXPIRATION", "La fecha de expiración debe estar en el futuro.");
        }

        var secret = CreateSecret("fp_");
        var entity = new CompanyApiKey
        {
            Id = EntityBase.NewId(),
            CompanyId = companyId,
            CreatedByUserId = userId,
            Name = request.Name.Trim(),
            KeyPrefix = secret[..12],
            KeyHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(secret))),
            ScopesJson = JsonSerializer.Serialize(scopes, JsonDefaults.Options),
            RateLimitPerMinute = DefaultRateLimitPerMinute,
            ExpiresAtUtc = expiresAtUtc,
            IsActive = true
        };
        _db.CompanyApiKeys.Add(entity);
        await _db.SaveChangesAsync(ct);
        return new CreateApiKeyResponse(ToApiKeyDto(entity), secret);
    }

    public async Task RevokeApiKeyAsync(Guid id, CancellationToken ct)
    {
        var companyId = GetCompanyId();
        var apiKey = await _db.CompanyApiKeys
            .FirstOrDefaultAsync(item => item.Id == id && item.CompanyId == companyId, ct)
            ?? throw AppException.NotFound("No se encontró la API key solicitada.");
        if (!apiKey.IsActive)
        {
            return;
        }

        apiKey.IsActive = false;
        await _db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<WebhookEndpointDto>> ListWebhooksAsync(CancellationToken ct)
    {
        var companyId = GetCompanyId();
        var endpoints = await _db.WebhookEndpoints.AsNoTracking()
            .Where(item => item.CompanyId == companyId)
            .OrderByDescending(item => item.CreatedAtUtc)
            .ToListAsync(ct);
        var endpointIds = endpoints.Select(item => item.Id).ToArray();
        var deliveries = await _db.WebhookDeliveries.AsNoTracking()
            .Where(item => item.CompanyId == companyId && endpointIds.Contains(item.WebhookEndpointId))
            .OrderByDescending(item => item.CreatedAtUtc)
            .ToListAsync(ct);
        var latestByEndpoint = deliveries
            .GroupBy(item => item.WebhookEndpointId)
            .ToDictionary(group => group.Key, group => group.First());
        return endpoints.Select(endpoint => ToWebhookDto(
            endpoint,
            latestByEndpoint.GetValueOrDefault(endpoint.Id))).ToArray();
    }

    public async Task<CreateWebhookResponse> CreateWebhookAsync(CreateWebhookRequest request, CancellationToken ct)
    {
        var companyId = GetCompanyId();
        var url = request.Url?.Trim() ?? string.Empty;
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)
            || uri.Scheme != Uri.UriSchemeHttps
            || !string.IsNullOrEmpty(uri.UserInfo)
            || url.Length > 2048)
        {
            throw AppException.BadRequest("INVALID_WEBHOOK_URL", "La URL del webhook debe ser HTTPS y no puede contener credenciales.");
        }

        var events = request.SubscribedEvents?.Distinct(StringComparer.Ordinal).ToArray() ?? [];
        if (events.Length == 0 || events.Any(item => !AllowedWebhookEvents.Contains(item, StringComparer.Ordinal)))
        {
            throw AppException.BadRequest(
                "INVALID_WEBHOOK_EVENTS",
                "Selecciona uno o más eventos válidos: receipt.accepted, receipt.rejected, payment.confirmed.");
        }

        var signingSecret = CreateSecret("whsec_");
        var endpoint = new WebhookEndpoint
        {
            Id = EntityBase.NewId(),
            CompanyId = companyId,
            Url = uri.AbsoluteUri,
            SigningSecretEncrypted = _secretProtector.Protect("webhook-signing-secret", signingSecret),
            SubscribedEventsJson = JsonSerializer.Serialize(events, JsonDefaults.Options),
            IsActive = true
        };
        _db.WebhookEndpoints.Add(endpoint);
        await _db.SaveChangesAsync(ct);
        return new CreateWebhookResponse(ToWebhookDto(endpoint, null), signingSecret);
    }

    public async Task<WebhookTestResponse> QueueWebhookTestAsync(Guid id, CancellationToken ct)
    {
        var companyId = GetCompanyId();
        var endpoint = await _db.WebhookEndpoints
            .FirstOrDefaultAsync(item => item.Id == id && item.CompanyId == companyId && item.IsActive, ct)
            ?? throw AppException.NotFound("No se encontró el webhook activo solicitado.");
        var delivery = new WebhookDelivery
        {
            Id = EntityBase.NewId(),
            CompanyId = companyId,
            WebhookEndpointId = endpoint.Id,
            EventKey = $"test:{EntityBase.NewId():N}",
            EventType = "test",
            PayloadJson = JsonSerializer.Serialize(new
            {
                id = EntityBase.NewId(),
                type = "test",
                occurredAtUtc = _clock.UtcNow,
                data = new { message = "Prueba de conexión de Factura-P." }
            }, JsonDefaults.Options),
            Status = WebhookDeliveryStatus.PENDIENTE,
            NextAttemptAtUtc = _clock.UtcNow
        };
        _db.WebhookDeliveries.Add(delivery);
        await _db.SaveChangesAsync(ct);
        return new WebhookTestResponse(delivery.Id, delivery.Status.ToString());
    }

    private Guid GetCompanyId() =>
        _currentUser.CompanyId
        ?? throw AppException.Unauthorized("TENANT_REQUIRED", "No se pudo identificar la empresa activa.");

    private static ApiKeyDto ToApiKeyDto(CompanyApiKey entity)
    {
        var scopes = JsonSerializer.Deserialize<string[]>(entity.ScopesJson, JsonDefaults.Options)
                     ?? Array.Empty<string>();
        return new ApiKeyDto(
            entity.Id,
            entity.Name,
            entity.KeyPrefix,
            scopes,
            entity.RateLimitPerMinute,
            entity.LastUsedAtUtc,
            entity.ExpiresAtUtc,
            entity.IsActive);
    }

    private static WebhookEndpointDto ToWebhookDto(WebhookEndpoint entity, WebhookDelivery? latest) =>
        new(
            entity.Id,
            entity.Url,
            JsonSerializer.Deserialize<string[]>(entity.SubscribedEventsJson, JsonDefaults.Options) ?? [],
            entity.IsActive,
            entity.CreatedAtUtc,
            latest?.Status.ToString(),
            latest?.HttpStatusCode);

    private static string CreateSecret(string prefix)
    {
        var random = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
            .TrimEnd('=')
            .Replace('+', '-')
            .Replace('/', '_');
        return prefix + random;
    }
}
