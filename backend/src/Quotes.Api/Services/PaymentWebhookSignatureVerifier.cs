using System.Security.Cryptography;
using System.Text;

namespace Quotes.Api.Services;

public static class PaymentWebhookSignatureVerifier
{
    public static bool IsValid(string secret, ReadOnlySpan<byte> payload, string signature)
    {
        var normalizedSignature = signature.Trim();
        if (normalizedSignature.StartsWith("sha256=", StringComparison.OrdinalIgnoreCase))
        {
            normalizedSignature = normalizedSignature["sha256=".Length..];
        }

        if (normalizedSignature.Length != 64)
        {
            return false;
        }

        byte[] suppliedSignature;
        try
        {
            suppliedSignature = Convert.FromHexString(normalizedSignature);
        }
        catch (FormatException)
        {
            return false;
        }

        var expectedSignature = HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), payload);
        return CryptographicOperations.FixedTimeEquals(expectedSignature, suppliedSignature);
    }
}
