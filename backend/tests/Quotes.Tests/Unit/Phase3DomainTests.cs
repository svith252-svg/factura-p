using FluentAssertions;
using Quotes.Domain.Common;
using Quotes.Domain.Enums;
using Quotes.Domain.Services.Billing;
using Quotes.Domain.Services.CashFlow;

namespace Quotes.Tests.Unit;

public sealed class Phase3DomainTests
{
    [Fact]
    public void CashArqueoService_DebeCalcularEsperadoYDiferenciaConNotaObligatoria()
    {
        var ok = CashArqueoService.CalculateArqueo(50000, 120000, 35000, 134000, "Faltante de sencillo S/ 10.00");
        ok.ExpectedClosingAmountMinor.Should().Be(135000);
        ok.DeclaredClosingAmountMinor.Should().Be(134000);
        ok.DiscrepancyMinor.Should().Be(-1000);

        Action actWithoutNote = () => CashArqueoService.CalculateArqueo(50000, 120000, 35000, 134000, null);
        actWithoutNote.Should().Throw<DomainException>().Which.ErrorCode.Should().Be("CLOSING_NOTES_REQUIRED_ON_DISCREPANCY");
    }

    [Fact]
    public void ProjectProfitabilityService_DebeCalcularMetricasYMargenExactos()
    {
        var summary = ProjectProfitabilityService.Calculate(
            quotedTotalMinor: 1_000_000,
            estimatedCatalogCostMinor: 450_000,
            totalCollectedMinor: 600_000,
            netInvoicedMinor: 600_000,
            realExpenseMinor: 420_000);

        summary.ReceivableMinor.Should().Be(400_000);
        summary.PendingToInvoiceMinor.Should().Be(400_000);
        summary.ProjectCashFlowMinor.Should().Be(180_000);
        summary.ProjectedProfitMinor.Should().Be(580_000);
        summary.RealMarginPercent.Should().Be(58.00m);
        summary.CostDeviationMinor.Should().Be(-30_000);
    }

    [Theory]
    [InlineData(1320700, "PEN", "SON: TRECE MIL DOSCIENTOS SIETE CON 00/100 SOLES")]
    [InlineData(150, "PEN", "SON: UNO CON 50/100 SOL")]
    [InlineData(10000, "USD", "SON: CIEN CON 00/100 DOLARES AMERICANOS")]
    [InlineData(45000, "CLP", "SON: CUARENTA Y CINCO MIL PESOS CHILENOS")]
    public void AmountToWordsService_DebeConvertirMontosSegunMoneda(long amountMinor, string currencyIso, string expected)
    {
        AmountToWordsService.Convert(amountMinor, currencyIso).Should().Be(expected);
    }

    [Fact]
    public void QrPayloadBuilder_DebeGenerarCadenaEstandarPipeDelimited()
    {
        var payload = QrPayloadBuilder.BuildQrPayload(
            "20100070970",
            DocumentType.BOLETA,
            "B001",
            143,
            "PEN",
            18000,
            118000,
            new DateTime(2026, 12, 3, 15, 0, 0, DateTimeKind.Utc),
            ClientDocumentType.DNI,
            "44556677",
            "ABCDEF1234567890");

        payload.Should().Be("20100070970|03|B001|00000143|180.00|1180.00|2026-12-03|1|44556677|ABCDEF123456");
    }
}
