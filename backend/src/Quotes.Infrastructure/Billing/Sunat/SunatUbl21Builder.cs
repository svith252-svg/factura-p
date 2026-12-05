using System.Globalization;
using System.Text.Json;
using System.Xml.Linq;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Entities.Settings;
using Quotes.Domain.Enums;

namespace Quotes.Infrastructure.Billing.Sunat;

public static class SunatUbl21Builder
{
    private static readonly XNamespace InvoiceNs = "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2";
    private static readonly XNamespace CreditNoteNs = "urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2";
    private static readonly XNamespace DebitNoteNs = "urn:oasis:names:specification:ubl:schema:xsd:DebitNote-2";
    private static readonly XNamespace SummaryNs = "urn:sunat:names:specification:ubl:peru:schema:xsd:SummaryDocuments-1";
    private static readonly XNamespace VoidedNs = "urn:sunat:names:specification:ubl:peru:schema:xsd:VoidedDocuments-1";
    private static readonly XNamespace AggregateNs = "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2";
    private static readonly XNamespace BasicNs = "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2";
    private static readonly XNamespace ExtensionNs = "urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2";

    public static XDocument BuildReceiptXml(Receipt receipt, BusinessProfile issuer, Receipt? referenceReceipt = null)
    {
        var (rootName, rootNamespace, typeCode) = receipt.DocumentType switch
        {
            DocumentType.FACTURA => ("Invoice", InvoiceNs, "01"),
            DocumentType.BOLETA => ("Invoice", InvoiceNs, "03"),
            DocumentType.NOTA_VENTA or DocumentType.RECIBO_ADELANTO => ("Invoice", InvoiceNs, "03"),
            DocumentType.NOTA_CREDITO => ("CreditNote", CreditNoteNs, "07"),
            DocumentType.NOTA_DEBITO => ("DebitNote", DebitNoteNs, "08"),
            _ => throw new ArgumentOutOfRangeException(nameof(receipt), "El tipo de comprobante no tiene formato UBL SUNAT habilitado.")
        };

        var document = new XDocument(
            new XDeclaration("1.0", "UTF-8", "standalone"),
            new XElement(rootNamespace + rootName,
                new XAttribute(XNamespace.Xmlns + "cac", AggregateNs),
                new XAttribute(XNamespace.Xmlns + "cbc", BasicNs),
                new XAttribute(XNamespace.Xmlns + "ext", ExtensionNs),
                SignatureExtension(),
                new XElement(BasicNs + "UBLVersionID", "2.1"),
                new XElement(BasicNs + "CustomizationID", "2.0"),
                new XElement(BasicNs + "ID", receipt.FullNumber ?? $"{receipt.SeriesCode}-{receipt.Correlative ?? 0:D8}"),
                new XElement(BasicNs + "IssueDate", receipt.IssuedAtUtc.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)),
                new XElement(BasicNs + "IssueTime", receipt.IssuedAtUtc.ToString("HH:mm:ss", CultureInfo.InvariantCulture)),
                new XElement(BasicNs + (rootName == "Invoice" ? "InvoiceTypeCode" : rootName + "TypeCode"), typeCode),
                referenceReceipt is null ? null : ReferenceDocument(receipt, referenceReceipt),
                new XElement(BasicNs + "DocumentCurrencyCode", receipt.CurrencyIso),
                new XElement(AggregateNs + "Signature",
                    new XElement(BasicNs + "ID", "SIGN"),
                    new XElement(AggregateNs + "SignatoryParty",
                        new XElement(AggregateNs + "PartyIdentification",
                            new XElement(BasicNs + "ID", new XAttribute("schemeID", "6"), issuer.TaxIdNumber)),
                        new XElement(AggregateNs + "PartyName", new XElement(BasicNs + "Name", issuer.TradeName))),
                    new XElement(AggregateNs + "DigitalSignatureAttachment",
                        new XElement(AggregateNs + "ExternalReference", new XElement(BasicNs + "URI", "#SIGN")))),
                SupplierParty(issuer),
                CustomerParty(receipt),
                TaxTotal(receipt),
                MonetaryTotal(receipt),
                receipt.Items.OrderBy(item => item.LineOrder).Select(item => BuildReceiptLine(item, receipt, rootNamespace)),
                ReceiptPaymentTerms(receipt)));

        return document;
    }

    public static XDocument BuildSummaryXml(
        SunatDailySummary summary,
        BusinessProfile issuer,
        IReadOnlyCollection<Receipt> receipts)
    {
        var isVoided = string.Equals(summary.SummaryType, "RA", StringComparison.OrdinalIgnoreCase);
        var rootNamespace = isVoided ? VoidedNs : SummaryNs;
        var rootName = isVoided ? "VoidedDocuments" : "SummaryDocuments";
        var lines = receipts.OrderBy(receipt => receipt.FullNumber, StringComparer.Ordinal)
            .Select((receipt, index) => isVoided
                ? new XElement(AggregateNs + "VoidedDocumentsLine",
                    new XElement(BasicNs + "LineID", index + 1),
                    new XElement(BasicNs + "DocumentTypeCode", DocumentTypeCode(receipt.DocumentType)),
                    new XElement(BasicNs + "DocumentSerialID", receipt.SeriesCode),
                    new XElement(BasicNs + "DocumentNumberID", receipt.Correlative),
                    new XElement(BasicNs + "VoidReasonDescription", receipt.VoidReason ?? "Anulacion comunicada"))
                : new XElement(AggregateNs + "SummaryDocumentsLine",
                    new XElement(BasicNs + "LineID", index + 1),
                    new XElement(BasicNs + "DocumentTypeCode", DocumentTypeCode(receipt.DocumentType)),
                    new XElement(BasicNs + "ID", receipt.FullNumber),
                    new XElement(BasicNs + "Status",
                        new XElement(BasicNs + "ConditionCode", "1")),
                    new XElement(AggregateNs + "AccountingCustomerParty",
                        new XElement(BasicNs + "CustomerAssignedAccountID", receipt.ClientDocumentNumber ?? "-"),
                        new XElement(BasicNs + "AdditionalAccountID", DocumentSchemeId(receipt.ClientDocumentType))),
                    new XElement(AggregateNs + "TotalAmount", new XAttribute("currencyID", receipt.CurrencyIso),
                        FormatAmount(receipt.TotalAmountMinor, receipt.CurrencyDecimals)),
                    SummaryPayment(receipt),
                    SummaryTaxTotal(receipt),
                    AmountElement("PayableAmount", receipt.TotalAmountMinor, receipt)));

        return new XDocument(
            new XDeclaration("1.0", "UTF-8", "standalone"),
            new XElement(rootNamespace + rootName,
                new XAttribute(XNamespace.Xmlns + "cac", AggregateNs),
                new XAttribute(XNamespace.Xmlns + "cbc", BasicNs),
                new XAttribute(XNamespace.Xmlns + "ext", ExtensionNs),
                SignatureExtension(),
                new XElement(BasicNs + "UBLVersionID", "2.0"),
                new XElement(BasicNs + "CustomizationID", "1.1"),
                new XElement(BasicNs + "ID", summary.Identifier),
                new XElement(BasicNs + "ReferenceDate", summary.ReferenceDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)),
                new XElement(BasicNs + "IssueDate", summary.CreatedAtUtc.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)),
                SupplierParty(issuer),
                lines));
    }

    private static XElement SignatureExtension() =>
        new(ExtensionNs + "UBLExtensions",
            new XElement(ExtensionNs + "UBLExtension",
                new XElement(ExtensionNs + "ExtensionContent")));

    private static XElement SupplierParty(BusinessProfile issuer) =>
        new(AggregateNs + "AccountingSupplierParty",
            new XElement(BasicNs + "CustomerAssignedAccountID", issuer.TaxIdNumber),
            new XElement(BasicNs + "AdditionalAccountID", "6"),
            new XElement(AggregateNs + "Party",
                new XElement(AggregateNs + "PartyIdentification",
                    new XElement(BasicNs + "ID", new XAttribute("schemeID", "6"), issuer.TaxIdNumber)),
                new XElement(AggregateNs + "PartyName", new XElement(BasicNs + "Name", issuer.TradeName)),
                new XElement(AggregateNs + "PartyLegalEntity",
                    new XElement(BasicNs + "RegistrationName", issuer.LegalName),
                    new XElement(AggregateNs + "RegistrationAddress",
                        issuer.Ubigeo is null ? null : new XElement(BasicNs + "ID", issuer.Ubigeo),
                        issuer.Address is null ? null : new XElement(BasicNs + "AddressLine", new XElement(BasicNs + "Line", issuer.Address))))));

    private static XElement CustomerParty(Receipt receipt) =>
        new(AggregateNs + "AccountingCustomerParty",
            new XElement(BasicNs + "CustomerAssignedAccountID", receipt.ClientDocumentNumber ?? "-"),
            new XElement(BasicNs + "AdditionalAccountID", DocumentSchemeId(receipt.ClientDocumentType)),
            new XElement(AggregateNs + "Party",
                new XElement(AggregateNs + "PartyIdentification",
                    new XElement(BasicNs + "ID",
                        new XAttribute("schemeID", DocumentSchemeId(receipt.ClientDocumentType)),
                        receipt.ClientDocumentNumber ?? "-")),
                new XElement(AggregateNs + "PartyLegalEntity",
                    new XElement(BasicNs + "RegistrationName", receipt.ClientName))));

    private static XElement ReferenceDocument(Receipt receipt, Receipt referenceReceipt)
    {
        var reasonCode = receipt.CreditNoteReasonCode ?? "01";
        var reason = receipt.CreditNoteReasonDescription ?? "Ajuste de comprobante";
        return new XElement(AggregateNs + "DiscrepancyResponse",
            new XElement(BasicNs + "ReferenceID", referenceReceipt.FullNumber),
            new XElement(BasicNs + "ResponseCode", reasonCode),
            new XElement(BasicNs + "Description", reason),
            new XElement(AggregateNs + "BillingReference",
                new XElement(AggregateNs + "InvoiceDocumentReference",
                    new XElement(BasicNs + "ID", referenceReceipt.FullNumber),
                    new XElement(BasicNs + "DocumentTypeCode", DocumentTypeCode(referenceReceipt.DocumentType)))));
    }

    private static XElement BuildReceiptLine(ReceiptItem item, Receipt receipt, XNamespace rootNamespace)
    {
        var lineName = rootNamespace == CreditNoteNs
            ? "CreditNoteLine"
            : rootNamespace == DebitNoteNs ? "DebitNoteLine" : "InvoiceLine";
        var quantityName = rootNamespace == CreditNoteNs
            ? "CreditedQuantity"
            : rootNamespace == DebitNoteNs ? "DebitedQuantity" : "InvoicedQuantity";
        var quantity = new XElement(BasicNs + quantityName,
            new XAttribute("unitCode", item.UnitSunatCode),
            item.Quantity.ToString("0.####", CultureInfo.InvariantCulture));
        var taxableMinor = Math.Max(0, item.LineTotalMinor - item.TaxAmountMinor);
        var (taxSchemeId, taxSchemeName) = TaxScheme(item.TaxAffectationSunatCode);

        return new XElement(AggregateNs + lineName,
            new XElement(BasicNs + "ID", item.LineOrder),
            quantity,
            AmountElement("LineExtensionAmount", taxableMinor, receipt),
            new XElement(AggregateNs + "PricingReference",
                new XElement(AggregateNs + "AlternativeConditionPrice",
                    AmountElement("PriceAmount", item.UnitPriceMinor + item.TaxAmountMinor, receipt),
                    new XElement(BasicNs + "PriceTypeCode", "01"))),
            new XElement(AggregateNs + "TaxTotal",
                AmountElement("TaxAmount", item.TaxAmountMinor, receipt),
                new XElement(AggregateNs + "TaxSubtotal",
                    AmountElement("TaxableAmount", taxableMinor, receipt),
                    AmountElement("TaxAmount", item.TaxAmountMinor, receipt),
                    new XElement(AggregateNs + "TaxCategory",
                        new XElement(BasicNs + "Percent", item.TaxAffectationSunatCode == "10" ? receipt.TaxRateBps / 100m : 0m),
                        new XElement(BasicNs + "TaxExemptionReasonCode", item.TaxAffectationSunatCode),
                        new XElement(AggregateNs + "TaxScheme",
                            new XElement(BasicNs + "ID", taxSchemeId),
                            new XElement(BasicNs + "Name", taxSchemeName),
                            new XElement(BasicNs + "TaxTypeCode", "VAT"))))),
            new XElement(AggregateNs + "Item",
                new XElement(BasicNs + "Description", item.Description),
                new XElement(AggregateNs + "SellersItemIdentification", new XElement(BasicNs + "ID", item.ProductId?.ToString("N") ?? item.LineOrder.ToString(CultureInfo.InvariantCulture)))),
            new XElement(AggregateNs + "Price", AmountElement("PriceAmount", item.UnitPriceMinor, receipt)));
    }

    private static XElement TaxTotal(Receipt receipt) =>
        new(AggregateNs + "TaxTotal",
            AmountElement("TaxAmount", receipt.TaxAmountMinor, receipt),
            receipt.Items
                .GroupBy(item => item.TaxAffectationSunatCode)
                .OrderBy(group => group.Key, StringComparer.Ordinal)
                .Select(group =>
                {
                    var taxableMinor = group.Sum(item => Math.Max(0, item.LineTotalMinor - item.TaxAmountMinor));
                    var taxMinor = group.Sum(item => item.TaxAmountMinor);
                    var (schemeId, schemeName) = TaxScheme(group.Key);
                    return new XElement(AggregateNs + "TaxSubtotal",
                        AmountElement("TaxableAmount", taxableMinor, receipt),
                        AmountElement("TaxAmount", taxMinor, receipt),
                        new XElement(AggregateNs + "TaxCategory",
                            new XElement(BasicNs + "Percent", group.Key == "10" ? receipt.TaxRateBps / 100m : 0m),
                            new XElement(BasicNs + "TaxExemptionReasonCode", group.Key),
                            new XElement(AggregateNs + "TaxScheme",
                                new XElement(BasicNs + "ID", schemeId),
                                new XElement(BasicNs + "Name", schemeName),
                                new XElement(BasicNs + "TaxTypeCode", "VAT"))));
                }));

    private static XElement SummaryPayment(Receipt receipt) =>
        new(AggregateNs + "BillingPayment",
            AmountElement("PaidAmount", receipt.TotalAmountMinor, receipt),
            new XElement(BasicNs + "InstructionID", "01"));

    private static XElement SummaryTaxTotal(Receipt receipt) =>
        new(AggregateNs + "TaxTotal",
            AmountElement("TaxAmount", receipt.TaxAmountMinor, receipt),
            receipt.Items
                .GroupBy(item => item.TaxAffectationSunatCode)
                .OrderBy(group => group.Key, StringComparer.Ordinal)
                .Select(group =>
                {
                    var (schemeId, schemeName) = TaxScheme(group.Key);
                    return new XElement(AggregateNs + "TaxSubtotal",
                        AmountElement("TaxableAmount", group.Sum(item => Math.Max(0, item.LineTotalMinor - item.TaxAmountMinor)), receipt),
                        AmountElement("TaxAmount", group.Sum(item => item.TaxAmountMinor), receipt),
                        new XElement(AggregateNs + "TaxCategory",
                            new XElement(BasicNs + "TaxExemptionReasonCode", group.Key),
                            new XElement(AggregateNs + "TaxScheme",
                                new XElement(BasicNs + "ID", schemeId),
                                new XElement(BasicNs + "Name", schemeName),
                                new XElement(BasicNs + "TaxTypeCode", "VAT"))));
                }));

    private static (string Id, string Name) TaxScheme(string affectationCode) => affectationCode switch
    {
        "20" => ("9997", "EXO"),
        "30" => ("9998", "INA"),
        _ => ("1000", "IGV")
    };

    private static XElement MonetaryTotal(Receipt receipt) =>
        new(AggregateNs + "LegalMonetaryTotal",
            AmountElement("LineExtensionAmount", receipt.TaxableAmountMinor + receipt.ExemptAmountMinor + receipt.UnaffectedAmountMinor, receipt),
            AmountElement("TaxInclusiveAmount", receipt.TotalAmountMinor, receipt),
            AmountElement("PayableAmount", receipt.TotalAmountMinor, receipt));

    private static XElement ReceiptPaymentTerms(Receipt receipt)
    {
        var terms = new XElement(AggregateNs + "PaymentTerms",
            new XElement(BasicNs + "ID", "FormaPago"),
            new XElement(BasicNs + "PaymentMeansID", receipt.PaymentCondition == PaymentCondition.CREDITO ? "Credito" : "Contado"),
            AmountElement("Amount", receipt.TotalAmountMinor, receipt));

        if (receipt.PaymentCondition == PaymentCondition.CREDITO
            && !string.IsNullOrWhiteSpace(receipt.CreditInstallmentsJson))
        {
            JsonDocument installments;
            try
            {
                installments = JsonDocument.Parse(receipt.CreditInstallmentsJson);
            }
            catch (JsonException exception)
            {
                throw new InvalidDataException("Las cuotas de credito guardadas tienen un formato JSON invalido.", exception);
            }

            using (installments)
            {
                if (installments.RootElement.ValueKind != JsonValueKind.Array)
                {
                    throw new InvalidDataException("Las cuotas de credito deben almacenarse como una lista JSON.");
                }

                var installmentIndex = 0;
                foreach (var installment in installments.RootElement.EnumerateArray())
                {
                    if (!installment.TryGetProperty("amountMinor", out var amountElement)
                        || !amountElement.TryGetInt64(out var amount)
                        || amount <= 0
                        || !installment.TryGetProperty("dueDate", out var dueDate)
                        || !DateTime.TryParse(dueDate.ToString(), CultureInfo.InvariantCulture, DateTimeStyles.None, out var dueDateValue))
                    {
                        throw new InvalidDataException("Cada cuota debe tener un monto positivo y una fecha de vencimiento valida.");
                    }

                    installmentIndex++;
                    terms.Add(new XElement(AggregateNs + "PaymentTerms",
                        new XElement(BasicNs + "ID", "FormaPago"),
                        new XElement(BasicNs + "PaymentMeansID", $"Cuota{installmentIndex:D3}"),
                        AmountElement("Amount", amount, receipt),
                        new XElement(BasicNs + "PaymentDueDate", dueDateValue.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture))));
                }
            }
        }

        return terms;
    }

    private static XElement AmountElement(string name, long amountMinor, Receipt receipt, string? currencyOverride = null)
    {
        return new XElement(BasicNs + name,
            new XAttribute("currencyID", currencyOverride ?? receipt.CurrencyIso),
            FormatAmount(amountMinor, receipt.CurrencyDecimals));
    }

    private static string FormatAmount(long amountMinor, int currencyDecimals)
    {
        var decimals = Math.Clamp(currencyDecimals, 0, 4);
        var scale = (decimal)Math.Pow(10, decimals);
        return (amountMinor / scale).ToString($"F{decimals}", CultureInfo.InvariantCulture);
    }

    private static string DocumentTypeCode(DocumentType type) => type switch
    {
        DocumentType.FACTURA => "01",
        DocumentType.BOLETA => "03",
        DocumentType.NOTA_CREDITO => "07",
        DocumentType.NOTA_DEBITO => "08",
        _ => "03"
    };

    private static string DocumentSchemeId(ClientDocumentType type) => type switch
    {
        ClientDocumentType.DNI => "1",
        ClientDocumentType.RUC => "6",
        ClientDocumentType.CARNET_EXTRANJERIA => "4",
        ClientDocumentType.PASAPORTE => "7",
        _ => "0"
    };
}
