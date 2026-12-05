using Microsoft.EntityFrameworkCore;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Quotes.Application.Abstractions;
using Quotes.Domain.Entities.Settings;

namespace Quotes.Infrastructure.Billing.Sunat;

public sealed class CertificateExpirationJob(
    IServiceScopeFactory scopeFactory,
    IDateTimeProvider clock,
    ILogger<CertificateExpirationJob> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await CreateExpirationAlertsAsync(stoppingToken);
            }
            catch (DbUpdateException exception)
            {
                logger.LogError(exception, "No se pudieron guardar las alertas de vencimiento de certificados.");
            }
            catch (SqlException exception)
            {
                logger.LogError(exception, "No se pudieron consultar las configuraciones fiscales para alertas.");
            }

            await Task.Delay(TimeSpan.FromHours(24), stoppingToken);
        }
    }

    private async Task CreateExpirationAlertsAsync(CancellationToken ct)
    {
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<IAppDbContext>();
        var now = clock.UtcNow;
        var configs = await db.CompanyFiscalConfigs.IgnoreQueryFilters()
            .Where(config => config.CertificateExpiresAtUtc.HasValue
                && config.CertificateExpiresAtUtc.Value <= now.AddDays(30))
            .AsNoTracking()
            .ToListAsync(ct);

        foreach (var config in configs)
        {
            var daysRemaining = (int)Math.Ceiling((config.CertificateExpiresAtUtc!.Value - now).TotalDays);
            var thresholds = new[] { 30, 15, 7 }.Where(threshold => daysRemaining <= threshold);
            foreach (var threshold in thresholds)
            {
                var alertType = $"PFX_EXPIRING_{threshold}D";
                var exists = await db.SystemAlerts.IgnoreQueryFilters()
                    .AnyAsync(alert => alert.CompanyId == config.CompanyId
                        && alert.AlertType == alertType
                        && alert.ResolvedAtUtc == null, ct);
                if (exists)
                {
                    continue;
                }

                db.SystemAlerts.Add(new SystemAlert
                {
                    Id = Guid.NewGuid(),
                    CompanyId = config.CompanyId,
                    AlertType = alertType,
                    Severity = threshold == 7 ? "CRITICAL" : "WARNING",
                    Title = "Certificado digital por vencer",
                    Message = daysRemaining <= 0
                        ? "El certificado digital ha vencido. Renuevalo para restablecer los envios a SUNAT."
                        : $"El certificado digital vence en {daysRemaining} dias. Renuevalo para evitar interrupciones.",
                    ActionUrl = "/configuracion/sunat",
                    IsRead = false
                });
            }
        }

        await db.SaveChangesAsync(ct);
    }
}
