using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Quotes.Application.Common;
using Quotes.Application.Features.Catalog;
using Quotes.Application.Features.Clients;
using Quotes.Application.Features.Quotes;
using Quotes.Application.Features.Sync;
using Quotes.Application.Features.Templates;
using Quotes.Domain.Common;
using Quotes.Domain.Enums;

namespace Quotes.Tests.Integration;

[Collection(SqlServerIntegrationCollection.Name)]
public sealed class QuotesPhase2Tests
{
    private readonly ApiTestFactory _factory;

    public QuotesPhase2Tests(ApiTestFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task Templates_ConDependenciaCircular_DebeRechazarConCodigoCircularDependencyDetected()
    {
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");

        var itemA = EntityBase.NewId();
        var itemB = EntityBase.NewId();
        var itemC = EntityBase.NewId();

        var req = new ServiceTemplateUpsertRequest(
            "Plantilla Ciclo",
            null,
            null,
            true,
            false,
            [],
            [
                new TemplateItemInput(itemA, null, "A", ConceptType.MATERIAL, InclusionRule.OBLIGATORIO, "und", null, 1, false, 0, RoundingMode.NONE, null, null, 1000, TaxAffectation.GRAVADO, true, 1),
                new TemplateItemInput(itemB, null, "B", ConceptType.MATERIAL, InclusionRule.OBLIGATORIO, "und", null, 1, false, 0, RoundingMode.NONE, null, null, 1000, TaxAffectation.GRAVADO, true, 2),
                new TemplateItemInput(itemC, null, "C", ConceptType.MATERIAL, InclusionRule.OBLIGATORIO, "und", null, 1, false, 0, RoundingMode.NONE, null, null, 1000, TaxAffectation.GRAVADO, true, 3)
            ],
            [
                new TemplateDependencyInput(null, itemA, itemB, "OBLIGATORIA", null, true, "AUTO_EXCLUDE"),
                new TemplateDependencyInput(null, itemB, itemC, "OBLIGATORIA", null, true, "AUTO_EXCLUDE"),
                new TemplateDependencyInput(null, itemC, itemA, "OBLIGATORIA", null, true, "AUTO_EXCLUDE")
            ],
            []);

        var resp = await admin.PostAsJsonAsync("/api/v1/templates", req, JsonDefaults.Options);
        resp.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var body = await resp.Content.ReadAsStringAsync();
        body.Should().Contain("CIRCULAR_DEPENDENCY_DETECTED");
    }

    [Fact]
    public async Task QuoteSnapshot_EmitirOfflineYEditarClienteYProducto_DebeMantenerSnapshotHistoricoIntacto()
    {
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");

        // Crear cliente y producto en catalogo
        var clienteResp = await admin.PostAsJsonAsync("/api/v1/clients",
            new ClientUpsertRequest(ClientDocumentType.DNI, "44556677", "Cliente Original Obra", "999888777", null, "Av. Original 100", null),
            JsonDefaults.Options);
        clienteResp.EnsureSuccessStatusCode();
        var cliente = (await clienteResp.Content.ReadFromJsonAsync<ClientDto>(JsonDefaults.Options))!;

        var prodResp = await admin.PostAsJsonAsync("/api/v1/products",
            new ProductUpsertRequest(null, "CEM-SNAP", "Cemento Tipo I", null, "bls", 2200, 3000, TaxAffectation.GRAVADO, 0, null, null, true),
            JsonDefaults.Options);
        prodResp.EnsureSuccessStatusCode();
        var prod = (await prodResp.Content.ReadFromJsonAsync<ProductDto>(JsonDefaults.Options))!;

        // Emitir presupuesto offline via sync/push (EMIT_QUOTE)
        var quoteId = EntityBase.NewId();
        var quoteReq = new QuoteUpsertRequest(
            "PEND-COT-SNAP01",
            cliente.Id,
            null,
            "Obra Techado Snapshot",
            "Lima",
            "PEN",
            TaxMode.IMPUESTO_ANADIDO,
            1800,
            DiscountType.NONE,
            0,
            0,
            DateTime.UtcNow,
            15,
            null,
            false,
            [],
            [
                new QuoteItemInput(null, null, prod.Id, prod.Name, ConceptType.MATERIAL, InclusionRule.OBLIGATORIO, prod.Unit, null, 10m, false, 0, RoundingMode.NONE, null, null, prod.PurchasePriceMinor, prod.SalePriceMinor, prod.SalePriceMinor, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO, true, null, false, false, true, 1)
            ],
            [],
            []);

        var pushResp = await admin.PostAsJsonAsync("/api/v1/sync/push",
            new SyncPushRequest(Guid.NewGuid(), DateTime.UtcNow,
            [
                new SyncPushOperation(EntityBase.NewId(), "Quote", quoteId, "EMIT_QUOTE", 0, DateTime.UtcNow,
                    JsonSerializer.SerializeToElement(quoteReq, JsonDefaults.Options))
            ]),
            JsonDefaults.Options);
        pushResp.EnsureSuccessStatusCode();
        var pushBody = (await pushResp.Content.ReadFromJsonAsync<SyncPushResponse>(JsonDefaults.Options))!;
        pushBody.Results[0].Status.Should().Be("APPLIED");
        pushBody.Results[0].Reconciliation!.QuoteNumber.Should().StartWith($"COT-{DateTime.UtcNow.Year}-");

        // Editar cliente (nombre y telefono) y producto (nuevo precio)
        (await admin.PutAsJsonAsync($"/api/v1/clients/{cliente.Id}?expectedVersion={cliente.Version}",
            new ClientUpsertRequest(ClientDocumentType.DNI, "44556677", "Cliente Renombrado Despues", "911222333", null, "Av. Nueva 200", null),
            JsonDefaults.Options)).EnsureSuccessStatusCode();

        (await admin.PutAsJsonAsync($"/api/v1/products/{prod.Id}?expectedVersion={prod.Version}",
            new ProductUpsertRequest(null, "CEM-SNAP", "Cemento Tipo I Subido", null, "bls", 2500, 4500, TaxAffectation.GRAVADO, 0, null, null, true),
            JsonDefaults.Options)).EnsureSuccessStatusCode();

        // Reabrir presupuesto emitido: snapshot historico conserva datos originales
        var reopened = await (await admin.GetAsync($"/api/v1/quotes/{quoteId}")).Content.ReadFromJsonAsync<QuoteDto>(JsonDefaults.Options);
        reopened!.SnapshotJson.Should().NotBeNullOrWhiteSpace();
        reopened.SnapshotJson.Should().Contain("Cliente Original Obra");
        reopened.SnapshotJson.Should().Contain("999888777");
        reopened.SnapshotJson.Should().NotContain("Cliente Renombrado Despues");
        reopened.Items[0].AppliedUnitPriceMinor.Should().Be(3000);
        reopened.TotalFinalMinor.Should().Be(35400); // 30000 + 18% IGV
    }
}
