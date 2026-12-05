using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Integrations;
using Quotes.Domain.Enums;

namespace Quotes.Application.Features.Integrations;

public static class WebhookEventQueue
{
    public static async Task QueueAsync(
        IAppDbContext db,
        Guid companyId,
        string eventType,
        string eventKey,
        object data,
        DateTime occurredAtUtc,
        CancellationToken ct)
    {
        var endpoints = await db.WebhookEndpoints.IgnoreQueryFilters()
            .Where(endpoint => endpoint.CompanyId == companyId && endpoint.IsActive)
            .ToListAsync(ct);
        if (endpoints.Count == 0)
        {
            return;
        }

        var eventId = EntityBase.NewId();
        var payload = JsonSerializer.Serialize(new
        {
            id = eventId,
            type = eventType,
            occurredAtUtc,
            data
        });

        foreach (var endpoint in endpoints)
        {
            var subscribedEvents = JsonSerializer.Deserialize<string[]>(endpoint.SubscribedEventsJson)
                                  ?? Array.Empty<string>();
            if (!subscribedEvents.Contains(eventType, StringComparer.Ordinal))
            {
                continue;
            }

            var exists = await db.WebhookDeliveries.IgnoreQueryFilters().AnyAsync(
                delivery => delivery.CompanyId == companyId &&
                            delivery.WebhookEndpointId == endpoint.Id &&
                            delivery.EventKey == eventKey,
                ct);
            if (exists)
            {
                continue;
            }

            db.WebhookDeliveries.Add(new WebhookDelivery
            {
                Id = EntityBase.NewId(),
                CompanyId = companyId,
                WebhookEndpointId = endpoint.Id,
                EventKey = eventKey,
                EventType = eventType,
                PayloadJson = payload,
                Status = WebhookDeliveryStatus.PENDIENTE,
                NextAttemptAtUtc = occurredAtUtc
            });
        }
    }
}
