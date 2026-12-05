using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;

namespace Quotes.Application.Features.FiscalConfig;

public sealed record SunatQueueItemDto(
    Guid MessageId,
    Guid CompanyId,
    string CompanyName,
    string AggregateType,
    Guid AggregateId,
    string Action,
    string Status,
    int Attempts,
    int MaxAttempts,
    DateTime? NextAttemptAtUtc,
    string? LastErrorCode,
    string? LastErrorMessage);

public sealed record ExpiringCertificateDto(
    Guid CompanyId,
    string CompanyName,
    string Ruc,
    DateTime ExpiresAtUtc,
    int DaysRemaining,
    string Environment);

public sealed class SunatAdminService(IAppDbContext db, IDateTimeProvider clock)
{
    public async Task<IReadOnlyList<SunatQueueItemDto>> GetQueueAsync(CancellationToken ct)
    {
        return await (
            from message in db.FiscalOutboxMessages.IgnoreQueryFilters().AsNoTracking()
            join company in db.Companies.IgnoreQueryFilters().AsNoTracking() on message.CompanyId equals company.Id
            orderby message.CreatedAtUtc descending
            select new SunatQueueItemDto(
                message.Id,
                message.CompanyId,
                company.Name,
                message.AggregateType,
                message.AggregateId,
                message.Action,
                message.Status.ToString(),
                message.Attempts,
                message.MaxAttempts,
                message.NextAttemptAtUtc,
                message.LastErrorCode,
                message.LastErrorMessage))
            .Take(200)
            .ToListAsync(ct);
    }

    public async Task<IReadOnlyList<ExpiringCertificateDto>> GetExpiringCertificatesAsync(CancellationToken ct)
    {
        var now = clock.UtcNow;
        var certificates = await (
            from config in db.CompanyFiscalConfigs.IgnoreQueryFilters().AsNoTracking()
            join company in db.Companies.IgnoreQueryFilters().AsNoTracking() on config.CompanyId equals company.Id
            where config.CertificateExpiresAtUtc.HasValue
                && config.CertificateExpiresAtUtc.Value <= now.AddDays(30)
            orderby config.CertificateExpiresAtUtc
            select new
            {
                config.CompanyId,
                company.Name,
                config.Ruc,
                ExpiresAtUtc = config.CertificateExpiresAtUtc!.Value,
                config.Environment
            })
            .ToListAsync(ct);

        return certificates
            .Select(certificate => new ExpiringCertificateDto(
                certificate.CompanyId,
                certificate.Name,
                certificate.Ruc,
                certificate.ExpiresAtUtc,
                (int)Math.Ceiling((certificate.ExpiresAtUtc - now).TotalDays),
                certificate.Environment.ToString()))
            .ToList();
    }
}
