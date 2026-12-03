using FluentValidation;
using Microsoft.Extensions.DependencyInjection;
using Quotes.Application.Features.Auth;
using Quotes.Application.Features.CashFlow;
using Quotes.Application.Features.Catalog;
using Quotes.Application.Features.Clients;
using Quotes.Application.Features.Media;
using Quotes.Application.Features.Quotes;
using Quotes.Application.Features.Receipts;
using Quotes.Application.Features.Reports;
using Quotes.Application.Features.Settings;
using Quotes.Application.Features.Sync;
using Quotes.Application.Features.Templates;

namespace Quotes.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);

        services.AddScoped<AuthService>();
        services.AddScoped<ClientsService>();
        services.AddScoped<CategoriesService>();
        services.AddScoped<ProductsService>();
        services.AddScoped<BusinessProfileService>();
        services.AddScoped<CommercialConditionsService>();
        services.AddScoped<DocumentSeriesService>();
        services.AddScoped<TemplatesService>();
        services.AddScoped<QuotesService>();
        services.AddScoped<CashFlowService>();
        services.AddScoped<ReceiptsService>();
        services.AddScoped<ReportsService>();
        services.AddScoped<SyncService>();
        services.AddScoped<MediaUploadService>();

        return services;
    }
}
