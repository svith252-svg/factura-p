using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Quotes.Application.Abstractions;
using Quotes.Infrastructure.Auth;
using Quotes.Infrastructure.Billing;
using Quotes.Infrastructure.Persistence;
using Quotes.Infrastructure.Storage;

namespace Quotes.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("DefaultConnection")
                               ?? throw new InvalidOperationException("No se encontro ConnectionStrings:DefaultConnection.");

        services.AddDbContext<AppDbContext>(options =>
            options.UseSqlServer(connectionString, sql =>
                sql.MigrationsAssembly(typeof(AppDbContext).Assembly.FullName)));

        services.AddScoped<IAppDbContext>(sp => sp.GetRequiredService<AppDbContext>());
        services.AddScoped<ISqlQuoteNumberGenerator, SqlQuoteNumberGenerator>();
        services.AddScoped<ISqlSeriesGenerator, SqlSeriesGenerator>();
        services.AddScoped<IElectronicBillingProvider, InternalDocumentProvider>();

        services.Configure<JwtOptions>(configuration.GetSection(JwtOptions.SectionName));
        services.AddScoped<ITokenService, JwtTokenService>();
        services.AddSingleton<IPasswordHasher, BcryptPasswordHasher>();
        services.AddSingleton<IDateTimeProvider, SystemDateTimeProvider>();
        services.AddScoped<IFileStorageService, LocalFileStorageService>();
        services.AddScoped<DevDataSeeder>();

        return services;
    }
}
