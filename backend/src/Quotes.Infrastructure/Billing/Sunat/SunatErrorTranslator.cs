using Quotes.Domain.Enums;

namespace Quotes.Infrastructure.Billing.Sunat;

public sealed record SunatErrorTranslation(TaxStatus TaxStatus, string HumanMessage, bool IsRetryable);

public static class SunatErrorTranslator
{
    private static readonly Dictionary<string, string> KnownMessages = new(StringComparer.OrdinalIgnoreCase)
    {
        ["0"] = "El comprobante fue aceptado por SUNAT.",
        ["98"] = "El resumen sigue en proceso en SUNAT.",
        ["0100"] = "SUNAT rechazo el comprobante por inconsistencias en los datos enviados.",
        ["HTTP_401"] = "SUNAT no acepto las credenciales SOL configuradas.",
        ["HTTP_403"] = "SUNAT denego la operacion para las credenciales configuradas.",
        ["HTTP_429"] = "SUNAT limito temporalmente las solicitudes. El envio se reintentara.",
        ["HTTP_500"] = "SUNAT presenta una falla temporal. El envio se reintentara.",
        ["HTTP_502"] = "SUNAT no esta disponible temporalmente. El envio se reintentara.",
        ["HTTP_503"] = "SUNAT no esta disponible temporalmente. El envio se reintentara.",
        ["HTTP_504"] = "SUNAT no respondio a tiempo. El envio se reintentara.",
        ["SOAP_FAULT"] = "SUNAT devolvio un error en el servicio de facturacion."
    };

    public static SunatErrorTranslation Translate(string? code, string? technicalMessage = null)
    {
        var normalizedCode = string.IsNullOrWhiteSpace(code) ? "UNKNOWN" : code.Trim();
        if (normalizedCode == "0")
        {
            return new SunatErrorTranslation(TaxStatus.ACEPTADO_FISCAL, KnownMessages[normalizedCode], false);
        }

        if (normalizedCode == "98")
        {
            return new SunatErrorTranslation(TaxStatus.PENDIENTE_ENVIO, KnownMessages[normalizedCode], true);
        }

        if (normalizedCode.StartsWith("HTTP_5", StringComparison.OrdinalIgnoreCase)
            || normalizedCode is "HTTP_429" or "TIMEOUT" or "NETWORK_ERROR")
        {
            return new SunatErrorTranslation(
                TaxStatus.PENDIENTE_ENVIO,
                KnownMessages.TryGetValue(normalizedCode, out var retryMessage)
                    ? retryMessage
                    : "No se pudo contactar temporalmente con SUNAT. El envio se reintentara.",
                true);
        }

        if (normalizedCode.StartsWith("HTTP_4", StringComparison.OrdinalIgnoreCase)
            || normalizedCode == "SOAP_FAULT")
        {
            return new SunatErrorTranslation(
                TaxStatus.RECHAZADO_FISCAL,
                KnownMessages.TryGetValue(normalizedCode, out var clientErrorMessage)
                    ? clientErrorMessage
                    : "SUNAT rechazo la solicitud. Revisa las credenciales y los datos fiscales.",
                false);
        }

        var safeMessage = KnownMessages.TryGetValue(normalizedCode, out var mapped)
            ? mapped
            : $"SUNAT rechazo el comprobante con el codigo {normalizedCode}.";
        return new SunatErrorTranslation(TaxStatus.RECHAZADO_FISCAL, safeMessage, false);
    }
}
