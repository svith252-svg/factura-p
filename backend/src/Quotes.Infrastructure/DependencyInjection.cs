using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Quotes.Application.Abstractions;
using Quotes.Infrastructure.Auth;
using Quotes.Infrastructure.Billing;
using Quotes.Infrastructure.Billing.Sunat;
using Quotes.Infrastructure.Persistence;
using Quotes.Infrastructure.Security;
using Quotes.Infrastructure.Storage;
using Quotes.Infrastructure.Messaging;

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
        var dataProtection = services.AddDataProtection().SetApplicationName("QuotesSystem");
        var keyRingPath = configuration["DataProtection:KeyRingPath"];
        if (!string.IsNullOrWhiteSpace(keyRingPath))
        {
            var fullKeyRingPath = Path.GetFullPath(keyRingPath);
            Directory.CreateDirectory(fullKeyRingPath);
            dataProtection.PersistKeysToFileSystem(new DirectoryInfo(fullKeyRingPath));
        }

        services.AddSingleton<ISecretProtector, DataProtectionSecretProtector>();
        services.AddScoped<ISqlQuoteNumberGenerator, SqlQuoteNumberGenerator>();
        services.AddScoped<ISqlSeriesGenerator, SqlSeriesGenerator>();
        services.AddScoped<IElectronicBillingProvider, InternalDocumentProvider>();
        services.AddHttpClient<ISunatSoapClient, SunatSoapClient>(client =>
            client.Timeout = TimeSpan.FromSeconds(30));

        services.Configure<JwtOptions>(configuration.GetSection(JwtOptions.SectionName));
        services.AddScoped<ITokenService, JwtTokenService>();
        services.AddSingleton<IPasswordHasher, BcryptPasswordHasher>();
        services.AddSingleton<IDateTimeProvider, SystemDateTimeProvider>();
        services.AddScoped<IFileStorageService, LocalFileStorageService>();
        services.AddScoped<IEmailSender, SmtpEmailSender>();
        services.AddScoped<DevDataSeeder>();

        return services;
    }
}
