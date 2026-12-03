using System.Text.Json;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Entities.Settings;
using Quotes.Domain.Enums;
using Quotes.Domain.Services.Billing;

namespace Quotes.Infrastructure.Billing;

/// <summary>
/// Implementacion interna inmediata de emision de comprobantes (extensible a SUNAT/OSE, CFDI, DIAN).
/// </summary>
public sealed class InternalDocumentProvider : IElectronicBillingProvider
{
    public string ProviderCode => "INTERNAL";

    public Task<ElectronicBillingResult> SubmitAsync(Receipt receipt, BusinessProfile issuer, CancellationToken ct)
    {
        var correlative = receipt.Correlative ?? 0;
        var hash = QrPayloadBuilder.ComputeHashSha256(
            issuer.TaxIdNumber,
            receipt.DocumentType,
            receipt.SeriesCode,
            correlative,
            receipt.IssuedAtUtc,
            receipt.CurrencyIso,
            receipt.TotalAmountMinor,
            receipt.ClientDocumentNumber);

        var qr = QrPayloadBuilder.BuildQrPayload(
            issuer.TaxIdNumber,
            receipt.DocumentType,
            receipt.SeriesCode,
            correlative,
            receipt.CurrencyIso,
            receipt.TaxAmountMinor,
            receipt.TotalAmountMinor,
            receipt.IssuedAtUtc,
            receipt.ClientDocumentType,
            receipt.ClientDocumentNumber,
            hash);

        var taxStatus = receipt.DocumentType is DocumentType.NOTA_VENTA or DocumentType.RECIBO_ADELANTO
            ? TaxStatus.NO_APLICA
            : TaxStatus.EMITIDO_INTERNO;

        var reqJson = JsonSerializer.Serialize(new
        {
            receipt.DocumentType,
            receipt.FullNumber,
            receipt.TotalAmountMinor,
            receipt.CurrencyIso
        }, JsonDefaults.Options);

        var resJson = JsonSerializer.Serialize(new
        {
            taxStatus,
            hashCode = hash,
            qrPayload = qr
        }, JsonDefaults.Options);

        return Task.FromResult(new ElectronicBillingResult(
            true,
            taxStatus,
            hash,
            qr,
            null,
            null,
            null,
            reqJson,
            resJson));
    }

    public Task<ElectronicBillingResult> SubmitCreditNoteAsync(
        Receipt creditNote,
        Receipt referenceReceipt,
        BusinessProfile issuer,
        CancellationToken ct) =>
        SubmitAsync(creditNote, issuer, ct);

    public Task<ElectronicBillingStatusResult> QueryStatusAsync(Guid receiptId, CancellationToken ct) =>
        Task.FromResult(new ElectronicBillingStatusResult(TaxStatus.EMITIDO_INTERNO, "Emitido internamente."));
}
