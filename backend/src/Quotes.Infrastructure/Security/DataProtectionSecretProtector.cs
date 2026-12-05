using Microsoft.AspNetCore.DataProtection;
using Quotes.Application.Abstractions;

namespace Quotes.Infrastructure.Security;

public sealed class DataProtectionSecretProtector(IDataProtectionProvider provider) : ISecretProtector
{
    private const string PurposeRoot = "QuotesSystem.FiscalSecrets.v1";

    public string Protect(string purpose, string value)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(purpose);
        ArgumentNullException.ThrowIfNull(value);

        return provider.CreateProtector($"{PurposeRoot}.{purpose}").Protect(value);
    }

    public string Unprotect(string purpose, string protectedValue)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(purpose);
        ArgumentException.ThrowIfNullOrWhiteSpace(protectedValue);

        return provider.CreateProtector($"{PurposeRoot}.{purpose}").Unprotect(protectedValue);
    }
}
