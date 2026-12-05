using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Quotes.Api.Services;

namespace Quotes.Api.Workers;

public sealed class WebhookDispatcherWorker(
    IServiceScopeFactory scopeFactory,
    ILogger<WebhookDispatcherWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = scopeFactory.CreateScope();
                var dispatcher = scope.ServiceProvider.GetRequiredService<WebhookDispatcher>();
                if (await dispatcher.DispatchOneAsync(stoppingToken))
                {
                    continue;
                }
            }
            catch (DbUpdateConcurrencyException exception)
            {
                logger.LogInformation(exception, "Otro proceso tomó el webhook.");
            }
            catch (DbUpdateException exception)
            {
                logger.LogError(exception, "No se pudo guardar el resultado de un webhook.");
            }
            catch (HttpRequestException exception)
            {
                logger.LogWarning(exception, "Falló una solicitud webhook.");
            }

            await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
        }
    }
}
