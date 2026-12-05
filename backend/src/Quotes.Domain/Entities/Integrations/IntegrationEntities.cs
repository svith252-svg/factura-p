using Quotes.Domain.Common;
using Quotes.Domain.Enums;

namespace Quotes.Domain.Entities.Integrations;

public sealed class CompanyApiKey : SyncEntityBase
{
    public Guid CreatedByUserId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string KeyPrefix { get; set; } = string.Empty;
    public string KeyHash { get; set; } = string.Empty;
    public string ScopesJson { get; set; } = "[]";
    public int RateLimitPerMinute { get; set; } = 60;
    public DateTime? LastUsedAtUtc { get; set; }
    public DateTime? ExpiresAtUtc { get; set; }
    public bool IsActive { get; set; } = true;
}

public sealed class WebhookEndpoint : SyncEntityBase
{
    public string Url { get; set; } = string.Empty;
    public string SigningSecretEncrypted { get; set; } = string.Empty;
    public string SubscribedEventsJson { get; set; } = "[]";
    public bool IsActive { get; set; } = true;
}

public sealed class WebhookDelivery : SyncEntityBase
{
    public Guid WebhookEndpointId { get; set; }
    public string EventKey { get; set; } = string.Empty;
    public string EventType { get; set; } = string.Empty;
    public string PayloadJson { get; set; } = "{}";
    public int? HttpStatusCode { get; set; }
    public int Attempts { get; set; }
    public DateTime? NextAttemptAtUtc { get; set; }
    public DateTime? DeliveredAtUtc { get; set; }
    public DateTime? ProcessingAtUtc { get; set; }
    public string? LastErrorMessage { get; set; }
    public WebhookDeliveryStatus Status { get; set; } = WebhookDeliveryStatus.PENDIENTE;
}
