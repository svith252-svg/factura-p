using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Quotes.Domain.Enums;
using Quotes.Domain.Services.Validation;

namespace Quotes.Domain.Services.Billing;

/// <summary>
/// Generador determinista de Hash SHA-256 y cadena QR separada por '|'.
/// </summary>
public static class QrPayloadBuilder
{
    public static string GetStandardDocumentCode(DocumentType type) => type switch
    {
        DocumentType.BOLETA => "03",
        DocumentType.FACTURA => "01",
        DocumentType.NOTA_CREDITO => "07",
        DocumentType.NOTA_VENTA => "NV",
        DocumentType.RECIBO_ADELANTO => "RA",
        _ => "00"
    };

    public static string GetClientDocumentTypeCode(ClientDocumentType type) => type switch
    {
        ClientDocumentType.DNI => "1",
        ClientDocumentType.RUC => "6",
        ClientDocumentType.CARNET_EXTRANJERIA => "4",
        ClientDocumentType.PASAPORTE => "7",
        _ => "0"
    };

    public static string ComputeHashSha256(
        string issuerTaxId,
        DocumentType documentType,
        string seriesCode,
        long correlative,
        DateTime issuedAtUtc,
        string currencyIso,
        long totalAmountMinor,
        string? clientDocumentNumber)
    {
        var docCode = GetStandardDocumentCode(documentType);
        var dateIso = issuedAtUtc.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var clientDoc = string.IsNullOrWhiteSpace(clientDocumentNumber) ? "00000000" : clientDocumentNumber.Trim();
        var raw = $"{issuerTaxId}|{docCode}|{seriesCode}|{correlative}|{dateIso}|{currencyIso}|{totalAmountMinor}|{clientDoc}";
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(raw));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }

    public static string BuildQrPayload(
        string issuerTaxId,
        DocumentType documentType,
        string seriesCode,
        long correlative,
        string currencyIso,
        long taxAmountMinor,
        long totalAmountMinor,
        DateTime issuedAtUtc,
        ClientDocumentType clientDocType,
        string? clientDocumentNumber,
        string hashCode)
    {
        var decimals = CurrencyCatalog.GetDecimals(currencyIso);
        var scale = decimals == 0 ? 1m : (decimal)Math.Pow(10, decimals);
        var format = decimals == 0 ? "0" : "0.00";

        var docCode = GetStandardDocumentCode(documentType);
        var correlativePadded = correlative.ToString("D8", CultureInfo.InvariantCulture);
        var taxStr = (taxAmountMinor / scale).ToString(format, CultureInfo.InvariantCulture);
        var totalStr = (totalAmountMinor / scale).ToString(format, CultureInfo.InvariantCulture);
        var dateStr = issuedAtUtc.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var clientTypeCode = GetClientDocumentTypeCode(clientDocType);
        var clientDoc = string.IsNullOrWhiteSpace(clientDocumentNumber) ? "00000000" : clientDocumentNumber.Trim();
        var hashShort = hashCode.Length > 12 ? hashCode[..12] : hashCode;

        return $"{issuerTaxId}|{docCode}|{seriesCode}|{correlativePadded}|{taxStr}|{totalStr}|{dateStr}|{clientTypeCode}|{clientDoc}|{hashShort}";
    }
}
