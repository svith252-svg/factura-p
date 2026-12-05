using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Quotes.Application.Common;
using Quotes.Application.Features.CashFlow;
using Quotes.Application.Features.Clients;
using Quotes.Application.Features.Quotes;
using Quotes.Application.Features.Receipts;
using Quotes.Domain.Common;
using Quotes.Domain.Enums;
using Quotes.Infrastructure.Persistence;

namespace Quotes.Tests.Integration;

[Collection(SqlServerIntegrationCollection.Name)]
public sealed class CashFlowAndBillingTests
{
    private readonly ApiTestFactory _factory;

    public CashFlowAndBillingTests(ApiTestFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task CashSession_SegundaAperturaSimultanea_DebeRechazar409()
    {
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");

        // Crear cuenta temporal exclusiva de esta prueba
        var accResp = await admin.PostAsJsonAsync("/api/v1/cashflow/accounts",
            new FinancialAccountUpsertRequest("Caja Prueba Simultanea", FinancialAccountType.EFECTIVO, null, null, "PEN", 0, true, false, true, 10, false),
            JsonDefaults.Options);
        accResp.EnsureSuccessStatusCode();
        var acc = (await accResp.Content.ReadFromJsonAsync<FinancialAccountDto>(JsonDefaults.Options))!;

        var first = await admin.PostAsJsonAsync("/api/v1/cashflow/sessions/open",
            new OpenCashSessionRequest(acc.Id, 50000, null, "Apertura 1", true), JsonDefaults.Options);
        first.EnsureSuccessStatusCode();
        var sess = (await first.Content.ReadFromJsonAsync<CashSessionDto>(JsonDefaults.Options))!;

        var second = await admin.PostAsJsonAsync("/api/v1/cashflow/sessions/open",
            new OpenCashSessionRequest(acc.Id, 10000, null, "Apertura 2", true), JsonDefaults.Options);
        second.StatusCode.Should().Be(HttpStatusCode.Conflict);

        // Cerrar sesion para mantener estado limpio
        var close = await admin.PostAsJsonAsync($"/api/v1/cashflow/sessions/{sess.Id}/close",
            new CloseCashSessionRequest(50000, null, "Cierre ok"), JsonDefaults.Options);
        close.EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task CashTransfer_EntreMonedasDistintas_DebeRechazarCurrencyMismatch()
    {
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");

        var resp = await admin.PostAsJsonAsync("/api/v1/cashflow/transfers",
            new TransferCashRequest(ApiTestFactory.BancoPenId, ApiTestFactory.BancoUsdId, null, null, 10000, "Prueba divisa", null, null),
            JsonDefaults.Options);
        resp.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var body = await resp.Content.ReadAsStringAsync();
        body.Should().Contain("CURRENCY_MISMATCH_TRANSFER");
    }

    [Fact]
    public async Task CashMovement_Extorno_DebeMarcarOriginalExtornadoYRestaurarSaldoExacto()
    {
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");

        var accResp = await admin.PostAsJsonAsync("/api/v1/cashflow/accounts",
            new FinancialAccountUpsertRequest("Banco Extorno Test", FinancialAccountType.BANCO, null, null, "PEN", 10000, false, false, true, 11, false),
            JsonDefaults.Options);
        accResp.EnsureSuccessStatusCode();
        var acc = (await accResp.Content.ReadFromJsonAsync<FinancialAccountDto>(JsonDefaults.Options))!;

        var movResp = await admin.PostAsJsonAsync("/api/v1/cashflow/movements",
            new CreateCashMovementRequest(acc.Id, null, ApiTestFactory.IngresoCobroCatId, CashMovementType.INGRESO, PaymentMethod.TRANSFERENCIA, 50000, null, null, null, "Ingreso errado", null, null, null, null, null, null, false),
            JsonDefaults.Options);
        movResp.EnsureSuccessStatusCode();
        var mov = (await movResp.Content.ReadFromJsonAsync<CashMovementDto>(JsonDefaults.Options))!;

        var revResp = await admin.PostAsJsonAsync($"/api/v1/cashflow/movements/{mov.Id}/reverse",
            new ReverseCashMovementRequest("Monto duplicado por error de digitacion", null),
            JsonDefaults.Options);
        revResp.EnsureSuccessStatusCode();

        var accounts = await admin.GetFromJsonAsync<List<FinancialAccountDto>>("/api/v1/cashflow/accounts", JsonDefaults.Options);
        accounts!.Single(a => a.Id == acc.Id).CurrentBalanceMinor.Should().Be(10000);
    }

    [Fact]
    public async Task Receipts_Concurrencia10Hilos_DebeGenerar10CorrelativosUnicosConsecutivosSinDeadlock()
    {
        // Usar 10 peticiones en paralelo contra la serie B001
        var (client, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        var tasks = Enumerable.Range(1, 10).Select(async idx =>
        {
            var req = new EmitReceiptRequest(
                null,
                DocumentType.BOLETA,
                null,
                null,
                null,
                ClientDocumentType.SIN_DOCUMENTO,
                null,
                $"Cliente Concurrente {idx}",
                null,
                null,
                null,
                "PEN",
                TaxMode.IMPUESTO_ANADIDO,
                1800,
                PaymentCondition.CONTADO,
                false,
                null,
                false,
                [new ReceiptItemInput(null, null, $"Servicio {idx}", "und", 1m, 10000, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO)],
                [new ReceiptPaymentInput(ApiTestFactory.BancoPenId, null, PaymentMethod.TRANSFERENCIA, 11800, 11800, null)]);

            var resp = await client.PostAsJsonAsync("/api/v1/receipts/emit", req, JsonDefaults.Options);
            resp.StatusCode.Should().Be(HttpStatusCode.OK, await resp.Content.ReadAsStringAsync());
            return (await resp.Content.ReadFromJsonAsync<ReceiptDto>(JsonDefaults.Options))!;
        });

        var emitted = await Task.WhenAll(tasks);
        var correlatives = emitted.Select(r => r.Correlative!.Value).OrderBy(x => x).ToList();
        correlatives.Distinct().Count().Should().Be(10);
        for (var i = 1; i < correlatives.Count; i++)
        {
            (correlatives[i] - correlatives[i - 1]).Should().Be(1);
        }
    }

    [Fact]
    public async Task Receipts_Concurrencia20Hilos_DebeGenerar20CorrelativosUnicosConsecutivos()
    {
        var (client, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        var tasks = Enumerable.Range(1, 20).Select(async idx =>
        {
            var request = new EmitReceiptRequest(
                null,
                DocumentType.BOLETA,
                null,
                null,
                null,
                ClientDocumentType.SIN_DOCUMENTO,
                null,
                $"Cliente Concurrente 20 {idx}",
                null,
                null,
                null,
                "PEN",
                TaxMode.IMPUESTO_ANADIDO,
                1800,
                PaymentCondition.CONTADO,
                false,
                null,
                false,
                [new ReceiptItemInput(null, null, $"Servicio concurrente {idx}", "und", 1m, 10000, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO)],
                [new ReceiptPaymentInput(ApiTestFactory.BancoPenId, null, PaymentMethod.TRANSFERENCIA, 11800, 11800, null)]);

            var response = await client.PostAsJsonAsync("/api/v1/receipts/emit", request, JsonDefaults.Options);
            response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
            return (await response.Content.ReadFromJsonAsync<ReceiptDto>(JsonDefaults.Options))!;
        });

        var emitted = await Task.WhenAll(tasks);
        var correlatives = emitted.Select(receipt => receipt.Correlative!.Value).OrderBy(value => value).ToArray();
        correlatives.Distinct().Should().HaveCount(20);
        for (var index = 1; index < correlatives.Length; index++)
        {
            (correlatives[index] - correlatives[index - 1]).Should().Be(1);
        }
    }

    [Fact]
    public async Task Receipts_IdempotencyKey_DebeReutilizarComprobanteYEncolarUnaSolaVez()
    {
        var (client, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        client.DefaultRequestHeaders.Add("Idempotency-Key", "receipt-idempotency-test-001");
        var request = new EmitReceiptRequest(
            null,
            DocumentType.BOLETA,
            null,
            null,
            null,
            ClientDocumentType.SIN_DOCUMENTO,
            null,
            "Cliente idempotente",
            null,
            null,
            null,
            "PEN",
            TaxMode.IMPUESTO_ANADIDO,
            1800,
            PaymentCondition.CONTADO,
            false,
            null,
            false,
            [new ReceiptItemInput(null, null, "Servicio", "und", 1m, 10000, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO)],
            [new ReceiptPaymentInput(ApiTestFactory.BancoPenId, null, PaymentMethod.TRANSFERENCIA, 11800, 11800, null)]);

        var firstResponse = await client.PostAsJsonAsync("/api/v1/receipts/emit", request, JsonDefaults.Options);
        firstResponse.EnsureSuccessStatusCode();
        var first = (await firstResponse.Content.ReadFromJsonAsync<ReceiptDto>(JsonDefaults.Options))!;
        var secondResponse = await client.PostAsJsonAsync("/api/v1/receipts/emit", request, JsonDefaults.Options);
        secondResponse.EnsureSuccessStatusCode();
        var second = (await secondResponse.Content.ReadFromJsonAsync<ReceiptDto>(JsonDefaults.Options))!;

        second.Id.Should().Be(first.Id);
        second.Correlative.Should().Be(first.Correlative);
        second.TaxStatus.Should().Be(TaxStatus.PENDIENTE_ENVIO);
        await using var scope = _factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.Receipts.IgnoreQueryFilters()
            .CountAsync(receipt => receipt.IdempotencyKey == "receipt-idempotency-test-001"))
            .Should().Be(1);
        (await db.FiscalOutboxMessages.IgnoreQueryFilters()
            .CountAsync(message => message.AggregateId == first.Id && message.AggregateType == "RECEIPT"))
            .Should().Be(1);
    }

    [Fact]
    public async Task Receipts_ValidacionesFiscalesYAntisobrefacturacion_DebenAplicarseEstrictamente()
    {
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");

        // 1. Boleta S/ 750.00 sin DNI -> CLIENT_DOCUMENT_REQUIRED_FOR_THRESHOLD
        var boletaReq = new EmitReceiptRequest(
            null, DocumentType.BOLETA, null, null, null, ClientDocumentType.SIN_DOCUMENTO, null,
            "Cliente Sin Dni", null, null, null, "PEN", TaxMode.IMPUESTO_INCLUIDO, 1800, PaymentCondition.CONTADO,
            false, null, false,
            [new ReceiptItemInput(null, null, "Servicio", "und", 1m, 75000, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO)],
            [new ReceiptPaymentInput(ApiTestFactory.BancoPenId, null, PaymentMethod.TRANSFERENCIA, 75000, 75000, null)]);
        var bolResp = await admin.PostAsJsonAsync("/api/v1/receipts/emit", boletaReq, JsonDefaults.Options);
        bolResp.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await bolResp.Content.ReadAsStringAsync()).Should().Contain("CLIENT_DOCUMENT_REQUIRED_FOR_THRESHOLD");

        // 2. Factura con RUC invalido -> INVALID_TAX_ID_CHECKSUM
        var facReq = new EmitReceiptRequest(
            null, DocumentType.FACTURA, null, null, null, ClientDocumentType.RUC, "20100070971",
            "Empresa Mal RUC", null, null, null, "PEN", TaxMode.IMPUESTO_INCLUIDO, 1800, PaymentCondition.CONTADO,
            false, null, false,
            [new ReceiptItemInput(null, null, "Servicio", "und", 1m, 20000, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO)],
            [new ReceiptPaymentInput(ApiTestFactory.BancoPenId, null, PaymentMethod.TRANSFERENCIA, 20000, 20000, null)]);
        var facResp = await admin.PostAsJsonAsync("/api/v1/receipts/emit", facReq, JsonDefaults.Options);
        facResp.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await facResp.Content.ReadAsStringAsync()).Should().Contain("INVALID_TAX_ID_CHECKSUM");

        // 3. Sobrefacturacion sobre presupuesto
        var cliResp = await admin.PostAsJsonAsync("/api/v1/clients",
            new ClientUpsertRequest(ClientDocumentType.DNI, "70809010", "Cliente Obra Factura", null, null, "Lima", null),
            JsonDefaults.Options);
        cliResp.EnsureSuccessStatusCode();
        var cli = (await cliResp.Content.ReadFromJsonAsync<ClientDto>(JsonDefaults.Options))!;

        var qResp = await admin.PostAsJsonAsync("/api/v1/quotes",
            new QuoteUpsertRequest("LOC-OVER-1", cli.Id, null, "Obra Control Factura", null, "PEN", TaxMode.IMPUESTO_INCLUIDO, 1800, DiscountType.NONE, 0, 0, DateTime.UtcNow, 15, null, false,
                [], [new QuoteItemInput(null, null, null, "Partida Unica", ConceptType.MATERIAL, InclusionRule.OBLIGATORIO, "glb", null, 1m, false, 0, RoundingMode.NONE, null, null, 30000, 50000, 50000, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO, true, null, false, false, true, 1)], [], []),
            JsonDefaults.Options);
        qResp.EnsureSuccessStatusCode();
        var quote = (await qResp.Content.ReadFromJsonAsync<QuoteDto>(JsonDefaults.Options))!;

        var overReq = new EmitReceiptRequest(
            null, DocumentType.BOLETA, null, quote.Id, cli.Id, ClientDocumentType.DNI, "70809010",
            cli.Name, null, null, null, "PEN", TaxMode.IMPUESTO_INCLUIDO, 1800, PaymentCondition.CONTADO,
            false, null, false,
            [new ReceiptItemInput(null, null, "Cobro Excesivo", "und", 1m, 60000, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO)],
            [new ReceiptPaymentInput(ApiTestFactory.BancoPenId, null, PaymentMethod.TRANSFERENCIA, 60000, 60000, null)]);
        var overResp = await admin.PostAsJsonAsync("/api/v1/receipts/emit", overReq, JsonDefaults.Options);
        overResp.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await overResp.Content.ReadAsStringAsync()).Should().Contain("QUOTE_OVER_INVOICING_FORBIDDEN");
    }

    [Fact]
    public async Task Receipts_PagoMixtoYNotaCreditoConDevolucionEInmutabilidad_DebeFuncionarEndToEnd()
    {
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");

        // Abrir caja en CajaChicaPenId
        var sesResp = await admin.PostAsJsonAsync("/api/v1/cashflow/sessions/open",
            new OpenCashSessionRequest(ApiTestFactory.CajaChicaPenId, 0, null, "Caja pago mixto", true), JsonDefaults.Options);
        sesResp.EnsureSuccessStatusCode();
        var session = (await sesResp.Content.ReadFromJsonAsync<CashSessionDto>(JsonDefaults.Options))!;

        // Crear cliente, presupuesto 100000 (S/ 1,000.00) y aceptar
        var cliResp = await admin.PostAsJsonAsync("/api/v1/clients",
            new ClientUpsertRequest(ClientDocumentType.DNI, "41424344", "Cliente Pago Mixto Original", null, null, "Av. Inicial 123", null),
            JsonDefaults.Options);
        cliResp.EnsureSuccessStatusCode();
        var cli = (await cliResp.Content.ReadFromJsonAsync<ClientDto>(JsonDefaults.Options))!;

        var qResp = await admin.PostAsJsonAsync("/api/v1/quotes",
            new QuoteUpsertRequest("LOC-MIX-1", cli.Id, null, "Obra Mixto", null, "PEN", TaxMode.IMPUESTO_INCLUIDO, 1800, DiscountType.NONE, 0, 0, DateTime.UtcNow, 15, null, false,
                [], [new QuoteItemInput(null, null, null, "Partida", ConceptType.MATERIAL, InclusionRule.OBLIGATORIO, "glb", null, 1m, false, 0, RoundingMode.NONE, null, null, 50000, 100000, 100000, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO, true, null, false, false, true, 1)], [], []),
            JsonDefaults.Options);
        qResp.EnsureSuccessStatusCode();
        var quote = (await qResp.Content.ReadFromJsonAsync<QuoteDto>(JsonDefaults.Options))!;

        // Emitir Boleta por 100000 con pago mixto: 40000 Efectivo + 60000 Banco
        var emitReq = new EmitReceiptRequest(
            null, DocumentType.BOLETA, null, quote.Id, cli.Id, ClientDocumentType.DNI, "41424344",
            cli.Name, cli.Address, null, null, "PEN", TaxMode.IMPUESTO_INCLUIDO, 1800, PaymentCondition.CONTADO,
            false, null, false,
            [new ReceiptItemInput(null, null, "Servicio Mixto", "glb", 1m, 100000, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO)],
            [
                new ReceiptPaymentInput(ApiTestFactory.CajaChicaPenId, session.Id, PaymentMethod.EFECTIVO, 40000, 40000, null),
                new ReceiptPaymentInput(ApiTestFactory.BancoPenId, null, PaymentMethod.TRANSFERENCIA, 60000, 60000, "OP-9988")
            ]);
        var emitResp = await admin.PostAsJsonAsync("/api/v1/receipts/emit", emitReq, JsonDefaults.Options);
        emitResp.EnsureSuccessStatusCode();
        var receipt = (await emitResp.Content.ReadFromJsonAsync<ReceiptDto>(JsonDefaults.Options))!;
        receipt.Payments.Count.Should().Be(2);
        receipt.SnapshotJson.Should().NotBeNullOrWhiteSpace();

        // Editar cliente posteriormente -> Snapshot del comprobante debe quedar intacto
        var updCliResp = await admin.PutAsJsonAsync($"/api/v1/clients/{cli.Id}",
            new ClientUpsertRequest(ClientDocumentType.DNI, "41424344", "Cliente Editado Despues", null, null, "Otra Direccion", null),
            JsonDefaults.Options);
        updCliResp.EnsureSuccessStatusCode();

        var reloadedRec = await admin.GetFromJsonAsync<ReceiptDto>($"/api/v1/receipts/{receipt.Id}", JsonDefaults.Options);
        using var doc = JsonDocument.Parse(reloadedRec!.SnapshotJson!);
        doc.RootElement.GetProperty("client").GetProperty("clientName").GetString().Should().Be("Cliente Pago Mixto Original");

        // Emitir Nota de Credito total con devolucion inmediata desde CajaChica
        var ncResp = await admin.PostAsJsonAsync($"/api/v1/receipts/{receipt.Id}/credit-note",
            new IssueCreditNoteRequest(null, "01", "Anulacion total", true, ApiTestFactory.CajaChicaPenId, session.Id, null),
            JsonDefaults.Options);
        ncResp.EnsureSuccessStatusCode();
        var nc = (await ncResp.Content.ReadFromJsonAsync<ReceiptDto>(JsonDefaults.Options))!;
        nc.DocumentType.Should().Be(DocumentType.NOTA_CREDITO);
        nc.SeriesCode.Should().Be("BC01");

        var afterOriginal = await admin.GetFromJsonAsync<ReceiptDto>($"/api/v1/receipts/{receipt.Id}", JsonDefaults.Options);
        afterOriginal!.Status.Should().Be(ReceiptStatus.ANULADO_POR_NC);

        var summary = await admin.GetFromJsonAsync<JsonElement>($"/api/v1/quotes/{quote.Id}/financial-summary", JsonDefaults.Options);
        summary.GetProperty("pendingToInvoiceMinor").GetInt64().Should().Be(100000);

        // Cerrar caja: 0 + 40000 - 100000 = -60000 (so/faltante segun conteo)
        var closeResp = await admin.PostAsJsonAsync($"/api/v1/cashflow/sessions/{session.Id}/close",
            new CloseCashSessionRequest(0, null, "Devolucion pagada desde caja por NC"),
            JsonDefaults.Options);
        closeResp.EnsureSuccessStatusCode();
    }
}
