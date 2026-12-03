using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Quotes.Application.Common;
using Quotes.Application.Features.CashFlow;
using Quotes.Application.Features.Clients;
using Quotes.Application.Features.Quotes;
using Quotes.Application.Features.Receipts;
using Quotes.Application.Features.Reports;
using Quotes.Application.Features.Sync;
using Quotes.Domain.Common;
using Quotes.Domain.Enums;

namespace Quotes.Tests.Integration;

[Collection(SqlServerIntegrationCollection.Name)]
public sealed class EndToEndFlowTests
{
    private readonly ApiTestFactory _factory;

    public EndToEndFlowTests(ApiTestFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task FlujoCompletoE2E_CotizarAceptarCajaBoletaGastoNotaCreditoArqueoYReportes_DebeCerrarExacto()
    {
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");

        // 1. Crear cliente y presupuesto S/ 2,000.00 (costo catalogo S/ 900.00)
        var cliResp = await admin.PostAsJsonAsync("/api/v1/clients",
            new ClientUpsertRequest(ClientDocumentType.DNI, "76543210", "Constructora Andina E2E", "999000111", "e2e@obra.pe", "Av. E2E 500", null),
            JsonDefaults.Options);
        cliResp.EnsureSuccessStatusCode();
        var client = (await cliResp.Content.ReadFromJsonAsync<ClientDto>(JsonDefaults.Options))!;

        var qResp = await admin.PostAsJsonAsync("/api/v1/quotes",
            new QuoteUpsertRequest(
                "PEND-E2E-001",
                client.Id,
                null,
                "Cobertura Integral E2E",
                "Lima",
                "PEN",
                TaxMode.IMPUESTO_INCLUIDO,
                1800,
                DiscountType.NONE,
                0,
                0,
                DateTime.UtcNow,
                15,
                "Prueba integral E2E",
                false,
                [],
                [
                    new QuoteItemInput(null, null, null, "Cobertura Termoacustica", ConceptType.MATERIAL, InclusionRule.OBLIGATORIO, "glb", null, 1m, false, 0, RoundingMode.NONE, null, null, 90000, 200000, 200000, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO, true, null, false, false, true, 1)
                ],
                [],
                []),
            JsonDefaults.Options);
        qResp.EnsureSuccessStatusCode();
        var quote = (await qResp.Content.ReadFromJsonAsync<QuoteDto>(JsonDefaults.Options))!;

        // 2. Emitir y Aceptar presupuesto
        var emitQ = await admin.PostAsync($"/api/v1/quotes/{quote.Id}/emit", null);
        emitQ.EnsureSuccessStatusCode();
        var emittedQuote = (await emitQ.Content.ReadFromJsonAsync<QuoteDto>(JsonDefaults.Options))!;
        emittedQuote.QuoteNumber.Should().StartWith("COT-");
        emittedQuote.Status.Should().Be(QuoteStatus.EMITIDO);

        var acceptQ = await admin.PostAsJsonAsync($"/api/v1/quotes/{quote.Id}/status",
            new QuoteStatusRequest(QuoteStatus.ACEPTADO), JsonDefaults.Options);
        acceptQ.EnsureSuccessStatusCode();

        // 3. Crear cuenta de caja dedicada E2E con fondo S/ 500.00 (50000) y abrir turno
        var accResp = await admin.PostAsJsonAsync("/api/v1/cashflow/accounts",
            new FinancialAccountUpsertRequest("Caja E2E Obra", FinancialAccountType.EFECTIVO, null, null, "PEN", 50000, true, false, true, 50, false),
            JsonDefaults.Options);
        accResp.EnsureSuccessStatusCode();
        var cashAcc = (await accResp.Content.ReadFromJsonAsync<FinancialAccountDto>(JsonDefaults.Options))!;

        var sesResp = await admin.PostAsJsonAsync("/api/v1/cashflow/sessions/open",
            new OpenCashSessionRequest(cashAcc.Id, 50000, null, "Inicio turno E2E", true),
            JsonDefaults.Options);
        sesResp.EnsureSuccessStatusCode();
        var session = (await sesResp.Content.ReadFromJsonAsync<CashSessionDto>(JsonDefaults.Options))!;

        // 4. Emitir Boleta por adelanto S/ 1,000.00 (100000) al contado en efectivo
        var recResp = await admin.PostAsJsonAsync("/api/v1/receipts/emit",
            new EmitReceiptRequest(
                null,
                DocumentType.BOLETA,
                null,
                quote.Id,
                client.Id,
                ClientDocumentType.DNI,
                "76543210",
                client.Name,
                client.Address,
                null,
                null,
                "PEN",
                TaxMode.IMPUESTO_INCLUIDO,
                1800,
                PaymentCondition.CONTADO,
                false,
                null,
                false,
                [new ReceiptItemInput(null, null, "Adelanto 50% Cobertura E2E", "srv", 1m, 100000, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO)],
                [new ReceiptPaymentInput(cashAcc.Id, session.Id, PaymentMethod.EFECTIVO, 100000, 100000, null)]),
            JsonDefaults.Options);
        recResp.EnsureSuccessStatusCode();
        var boleta = (await recResp.Content.ReadFromJsonAsync<ReceiptDto>(JsonDefaults.Options))!;
        boleta.FullNumber.Should().StartWith("B001-");

        // 5. Registrar gasto de obra S/ 450.00 (45000)
        var expResp = await admin.PostAsJsonAsync("/api/v1/cashflow/movements",
            new CreateCashMovementRequest(cashAcc.Id, session.Id, ApiTestFactory.EgresoObraCatId, CashMovementType.EGRESO, PaymentMethod.EFECTIVO, 45000, null, 45000, null, "Compra de planchas E2E", "F-123", quote.Id, null, null, "Proveedor E2E", "/uploads/vouchers/e2e.jpg", false),
            JsonDefaults.Options);
        expResp.EnsureSuccessStatusCode();

        // 6. Emitir Nota de Credito parcial por S/ 200.00 (20000) con devolucion en efectivo
        var ncResp = await admin.PostAsJsonAsync($"/api/v1/receipts/{boleta.Id}/credit-note",
            new IssueCreditNoteRequest(null, "04", "Descuento acordado en obra", true, cashAcc.Id, session.Id, 20000),
            JsonDefaults.Options);
        ncResp.EnsureSuccessStatusCode();
        var nc = (await ncResp.Content.ReadFromJsonAsync<ReceiptDto>(JsonDefaults.Options))!;
        nc.SeriesCode.Should().Be("BC01");

        // 7. Cerrar arqueo con conteo exacto: 50000 + 100000 - 45000 - 20000 = 85000 (S/ 850.00)
        var denJson = JsonSerializer.Serialize(new
        {
            currencyIso = "PEN",
            items = new[]
            {
                new { denominationMinor = 20000, count = 4, subtotalMinor = 80000 },
                new { denominationMinor = 5000, count = 1, subtotalMinor = 5000 }
            },
            totalCountedMinor = 85000
        });
        var closeResp = await admin.PostAsJsonAsync($"/api/v1/cashflow/sessions/{session.Id}/close",
            new CloseCashSessionRequest(85000, denJson, "Arqueo exacto E2E"),
            JsonDefaults.Options);
        closeResp.EnsureSuccessStatusCode();
        var closedSession = (await closeResp.Content.ReadFromJsonAsync<CashSessionDto>(JsonDefaults.Options))!;
        closedSession.ExpectedClosingAmountMinor.Should().Be(85000);
        closedSession.DiscrepancyMinor.Should().Be(0);

        // 8. Consultar Reportes en SQL Server
        var profList = await admin.GetFromJsonAsync<List<ProjectProfitabilityRowDto>>("/api/v1/reports/project-profitability", JsonDefaults.Options);
        var e2eProf = profList!.Single(p => p.QuoteId == quote.Id);
        e2eProf.Summary.QuotedTotalMinor.Should().Be(200000);
        e2eProf.Summary.NetInvoicedMinor.Should().Be(80000); // 100000 Boleta - 20000 NC
        e2eProf.Summary.RealExpenseMinor.Should().Be(65000); // 45000 gasto + 20000 devolucion NC vinculada a obra

        var ledger = await admin.GetFromJsonAsync<SalesLedgerReportDto>("/api/v1/reports/sales-ledger", JsonDefaults.Options);
        ledger!.Rows.Should().Contain(r => r.ReceiptId == boleta.Id);
        ledger.Rows.Should().Contain(r => r.ReceiptId == nc.Id);

        var dash = await admin.GetFromJsonAsync<DashboardReportDto>("/api/v1/reports/dashboard", JsonDefaults.Options);
        dash!.AccountBalancesByCurrency.Should().Contain(b => b.CurrencyIso == "PEN");
    }

    [Fact]
    public async Task FlujoOfflineSyncPush_DebeReconciliarCotizacionBoletaNotaCreditoYReportes()
    {
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        var now = DateTime.UtcNow;

        var clientId = EntityBase.NewId();
        var quoteId = EntityBase.NewId();
        var accId = EntityBase.NewId();
        var sessionId = EntityBase.NewId();
        var receiptId = EntityBase.NewId();
        var expenseId = EntityBase.NewId();
        var creditNoteId = EntityBase.NewId();

        static JsonElement ToJson<T>(T value) => JsonSerializer.SerializeToElement(value, JsonDefaults.Options);

        var closeDenJson = JsonSerializer.Serialize(new
        {
            currencyIso = "PEN",
            items = new[]
            {
                new { denominationMinor = 20000, count = 2, subtotalMinor = 40000 },
                new { denominationMinor = 10000, count = 1, subtotalMinor = 10000 }
            },
            totalCountedMinor = 50000
        });

        // 50000 apertura + 80000 boleta - 50000 gasto - 30000 devolucion NC = 50000
        var operations = new List<SyncPushOperation>
        {
            new(Guid.NewGuid(), "Client", clientId, "UPSERT", 0, now, ToJson(new ClientUpsertRequest(ClientDocumentType.DNI, "48495051", "Cliente Sync E2E", "999111333", null, "Lima", null))),
            new(Guid.NewGuid(), "Quote", quoteId, "EMIT_QUOTE", 0, now, ToJson(new QuoteUpsertRequest("PEND-SYNC-E2E", clientId, null, "Obra Sync E2E", "Lima", "PEN", TaxMode.IMPUESTO_INCLUIDO, 1800, DiscountType.NONE, 0, 0, now, 15, null, false, [], [new QuoteItemInput(null, null, null, "Partida Sync", ConceptType.MATERIAL, InclusionRule.OBLIGATORIO, "glb", null, 1m, false, 0, RoundingMode.NONE, null, null, 70000, 150000, 150000, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO, true, null, false, false, true, 1)], [], []))),
            new(Guid.NewGuid(), "Quote", quoteId, "SET_QUOTE_STATUS", 0, now, ToJson(new QuoteStatusRequest(QuoteStatus.ACEPTADO))),
            new(Guid.NewGuid(), "FinancialAccount", accId, "UPSERT", 0, now, ToJson(new FinancialAccountUpsertRequest("Caja Sync E2E", FinancialAccountType.EFECTIVO, null, null, "PEN", 50000, true, false, true, 60, false))),
            new(Guid.NewGuid(), "CashSession", sessionId, "OPEN_CASH_SESSION", 0, now, ToJson(new OpenCashSessionRequest(accId, 50000, null, "Apertura offline", true))),
            new(Guid.NewGuid(), "Receipt", receiptId, "EMIT_RECEIPT", 0, now, ToJson(new EmitReceiptRequest(null, DocumentType.BOLETA, "PEND-B001-SYNC", quoteId, clientId, ClientDocumentType.DNI, "48495051", "Cliente Sync E2E", "Lima", now, null, "PEN", TaxMode.IMPUESTO_INCLUIDO, 1800, PaymentCondition.CONTADO, false, null, false, [new ReceiptItemInput(null, null, "Adelanto Sync", "srv", 1m, 80000, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO)], [new ReceiptPaymentInput(accId, sessionId, PaymentMethod.EFECTIVO, 80000, 80000, null)]))),
            new(Guid.NewGuid(), "CashMovement", expenseId, "CREATE_CASH_MOVEMENT", 0, now, ToJson(new CreateCashMovementRequest(accId, sessionId, ApiTestFactory.EgresoObraCatId, CashMovementType.EGRESO, PaymentMethod.EFECTIVO, 50000, null, 50000, now, "Gasto Sync E2E", null, quoteId, null, null, "Ferreteria", "/uploads/vouchers/sync.jpg", false))),
            new(Guid.NewGuid(), "Receipt", creditNoteId, "ISSUE_CREDIT_NOTE", 0, now, ToJson(new { referenceReceiptId = receiptId, request = new IssueCreditNoteRequest(null, "04", "Rebaja sync", true, accId, sessionId, 30000) })),
            new(Guid.NewGuid(), "CashSession", sessionId, "CLOSE_CASH_SESSION", 0, now, ToJson(new CloseCashSessionRequest(50000, closeDenJson, "Cierre exacto offline")))
        };

        var pushResp = await admin.PostAsJsonAsync("/api/v1/sync/push",
            new SyncPushRequest(Guid.NewGuid(), now, operations), JsonDefaults.Options);
        pushResp.EnsureSuccessStatusCode();
        var pushResult = (await pushResp.Content.ReadFromJsonAsync<SyncPushResponse>(JsonDefaults.Options))!;
        pushResult.Results.Should().OnlyContain(r => r.Status == "APPLIED");

        var quoteReconcile = pushResult.Results[1].Reconciliation!;
        quoteReconcile.QuoteNumber.Should().StartWith("COT-");

        var receiptReconcile = pushResult.Results[5].Reconciliation!;
        receiptReconcile.FullNumber.Should().StartWith("B001-");
        receiptReconcile.QrPayload.Should().Contain("|B001|");

        var ledger = await admin.GetFromJsonAsync<SalesLedgerReportDto>("/api/v1/reports/sales-ledger", JsonDefaults.Options);
        ledger!.Rows.Should().Contain(r => r.ReceiptId == receiptId);
        ledger.Rows.Should().Contain(r => r.ReceiptId == creditNoteId);
    }
}
