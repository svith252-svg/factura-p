using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.IO.Compression;
using System.Text;
using System.Xml.Linq;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Quotes.Api.Auth;
using Quotes.Api.Services;
using Quotes.Application.Common;
using Quotes.Application.Features.Integrations;
using Quotes.Application.Features.Receipts;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Entities.Integrations;
using Quotes.Domain.Enums;
using Quotes.Infrastructure.Persistence;

namespace Quotes.Tests.Integration;

[Collection(SqlServerIntegrationCollection.Name)]
public sealed class Stage8IntegrationsTests
{
    private readonly ApiTestFactory _factory;

    public Stage8IntegrationsTests(ApiTestFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task ApiKey_SoloPuedeConsultarComprobantesDeSuEmpresa()
    {
        var (adminA, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        var (adminB, _) = await _factory.CreateAuthenticatedClientAsync("admin@beta.pe");

        await using (var scope = _factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.DocumentSeries.Add(new DocumentSeries
            {
                Id = EntityBase.NewId(),
                CompanyId = ApiTestFactory.CompanyBId,
                DocumentType = DocumentType.BOLETA,
                SeriesCode = "B001",
                LastCorrelative = 0,
                IsDefault = true,
                IsElectronic = true,
                IsActive = true
            });
            await db.SaveChangesAsync();
        }

        var receiptA = await EmitCreditReceiptAsync(adminA, "Comprobante de Empresa Alfa");
        var receiptB = await EmitCreditReceiptAsync(adminB, "Comprobante de Empresa Beta");

        var createKey = await adminA.PostAsJsonAsync(
            "/api/v1/integrations/api-keys",
            new CreateApiKeyRequest("Prueba de aislamiento", ["receipts:read"], null),
            JsonDefaults.Options);
        createKey.StatusCode.Should().Be(HttpStatusCode.Created, await createKey.Content.ReadAsStringAsync());
        var apiKey = (await createKey.Content.ReadFromJsonAsync<CreateApiKeyResponse>(JsonDefaults.Options))!;

        using var integrationClient = _factory.CreateClient();
        integrationClient.DefaultRequestHeaders.Add(ApiKeyAuthenticationHandler.HeaderName, apiKey.Secret);
        var ownReceipt = await integrationClient.GetAsync($"/api/v1/public/receipts/{receiptA.Id}");
        ownReceipt.StatusCode.Should().Be(HttpStatusCode.OK);

        var otherCompanyReceipt = await integrationClient.GetAsync($"/api/v1/public/receipts/{receiptB.Id}");
        otherCompanyReceipt.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task WebhookDispatcher_FirmaPayloadExactoYReintentaErrores5xx()
    {
        _factory.WebhookProbe.Clear();
        _factory.WebhookProbe.ResponseStatusCode = HttpStatusCode.ServiceUnavailable;
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        var createWebhook = await admin.PostAsJsonAsync(
            "/api/v1/integrations/webhooks",
            new CreateWebhookRequest("https://webhook.test/events", ["receipt.accepted"]),
            JsonDefaults.Options);
        createWebhook.StatusCode.Should().Be(HttpStatusCode.Created, await createWebhook.Content.ReadAsStringAsync());
        var webhook = (await createWebhook.Content.ReadFromJsonAsync<CreateWebhookResponse>(JsonDefaults.Options))!;
        const string payload = """{"id":"test-event-1","type":"receipt.accepted","data":{"receiptId":"receipt-1"}}""";

        Guid deliveryId;
        await using (var scope = _factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var delivery = new WebhookDelivery
            {
                Id = EntityBase.NewId(),
                CompanyId = ApiTestFactory.CompanyAId,
                WebhookEndpointId = webhook.Endpoint.Id,
                EventKey = $"test:{Guid.NewGuid():N}",
                EventType = "receipt.accepted",
                PayloadJson = payload,
                Status = WebhookDeliveryStatus.PENDIENTE,
                NextAttemptAtUtc = DateTime.UtcNow
            };
            db.WebhookDeliveries.Add(delivery);
            await db.SaveChangesAsync();
            deliveryId = delivery.Id;
        }

        await using (var dispatchScope = _factory.Services.CreateAsyncScope())
        {
            var dispatcher = dispatchScope.ServiceProvider.GetRequiredService<WebhookDispatcher>();
            (await dispatcher.DispatchOneAsync(CancellationToken.None)).Should().BeTrue();
        }

        var firstAttempt = _factory.WebhookProbe.Requests.Should().ContainSingle().Subject;
        firstAttempt.Url.Should().Be("https://webhook.test/events");
        firstAttempt.Payload.Should().Be(payload);
        firstAttempt.EventType.Should().Be("receipt.accepted");
        firstAttempt.Signature.Should().Be(WebhookDispatcher.CreateSignature(webhook.SigningSecret, payload));

        await using (var retryScope = _factory.Services.CreateAsyncScope())
        {
            var db = retryScope.ServiceProvider.GetRequiredService<AppDbContext>();
            var delivery = await db.WebhookDeliveries.IgnoreQueryFilters()
                .SingleAsync(item => item.Id == deliveryId);
            delivery.Status.Should().Be(WebhookDeliveryStatus.PENDIENTE);
            delivery.Attempts.Should().Be(1);
            delivery.NextAttemptAtUtc.Should().BeAfter(DateTime.UtcNow);
            delivery.NextAttemptAtUtc = DateTime.UtcNow;
            await db.SaveChangesAsync();
        }

        _factory.WebhookProbe.ResponseStatusCode = HttpStatusCode.Accepted;
        await using (var retryDispatchScope = _factory.Services.CreateAsyncScope())
        {
            var dispatcher = retryDispatchScope.ServiceProvider.GetRequiredService<WebhookDispatcher>();
            (await dispatcher.DispatchOneAsync(CancellationToken.None)).Should().BeTrue();
        }

        _factory.WebhookProbe.Requests.Should().HaveCount(2);
        var sent = _factory.WebhookProbe.Requests.Last();
        sent.Url.Should().Be("https://webhook.test/events");
        sent.Payload.Should().Be(payload);
        sent.EventType.Should().Be("receipt.accepted");
        sent.Signature.Should().Be(WebhookDispatcher.CreateSignature(webhook.SigningSecret, payload));

        await using var verifyScope = _factory.Services.CreateAsyncScope();
        var verifyDb = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var persisted = await verifyDb.WebhookDeliveries.IgnoreQueryFilters()
            .SingleAsync(delivery => delivery.Id == deliveryId);
        persisted.Status.Should().Be(WebhookDeliveryStatus.ENTREGADO);
        persisted.HttpStatusCode.Should().Be((int)HttpStatusCode.Accepted);
        persisted.Attempts.Should().Be(2);
    }

    [Fact]
    public async Task BatchImport_EncolaFilasValidasYReportaErroresPorFila()
    {
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        const string csv =
            "documentType,series,currency,client.documentType,client.documentNumber,client.name,item.description,item.unitCode,item.quantity,item.unitPrice,item.taxAffectation,payment.condition,payment.dueDateUtc\n" +
            "BOLETA,B001,PEN,DNI,12345678,Cliente Importado,Servicio,NIU,1,80.00,GRAVADO,CREDITO,2030-01-01T00:00:00Z\n" +
            "BOLETA,B001,PEN,DNI,12345679,Cliente Inválido,Servicio,NIU,no-es-numero,80.00,GRAVADO,CREDITO,2030-01-01T00:00:00Z\n";
        using var multipart = new MultipartFormDataContent();
        using var file = new ByteArrayContent(Encoding.UTF8.GetBytes(csv));
        file.Headers.ContentType = new MediaTypeHeaderValue("text/csv");
        multipart.Add(file, "file", "import.csv");

        var response = await admin.PostAsync("/api/v1/receipts/batch-import", multipart);
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var result = (await response.Content.ReadFromJsonAsync<BatchImportResponse>(JsonDefaults.Options))!;
        result.TotalRows.Should().Be(2);
        result.EnqueuedRows.Should().Be(1);
        result.FailedRows.Should().Be(1);
        result.Rows.Should().ContainSingle(row => row.Status == "QUEUED" && row.ReceiptId.HasValue);
        result.Rows.Should().ContainSingle(row => row.Status == "REJECTED" && row.RowNumber == 3);
    }

    [Fact]
    public async Task BatchImport_LeePrimeraHojaXlsx()
    {
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        string[] headers =
        [
            "documentType", "series", "currency", "client.documentType", "client.documentNumber",
            "client.name", "item.description", "item.unitCode", "item.quantity", "item.unitPrice",
            "item.taxAffectation", "payment.condition", "payment.dueDateUtc"
        ];
        string[] data =
        [
            "BOLETA", "B001", "PEN", "DNI", "12345670", "Cliente XLSX",
            "Servicio", "NIU", "1", "80.00", "GRAVADO", "CREDITO", "2030-01-01T00:00:00Z"
        ];
        using var multipart = new MultipartFormDataContent();
        using var file = new ByteArrayContent(CreateXlsx(headers, data));
        file.Headers.ContentType = new MediaTypeHeaderValue("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        multipart.Add(file, "file", "import.xlsx");

        var response = await admin.PostAsync("/api/v1/receipts/batch-import", multipart);
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var result = (await response.Content.ReadFromJsonAsync<BatchImportResponse>(JsonDefaults.Options))!;
        result.TotalRows.Should().Be(1);
        result.EnqueuedRows.Should().Be(1);
        result.FailedRows.Should().Be(0);
    }

    private static async Task<ReceiptDto> EmitCreditReceiptAsync(HttpClient client, string name)
    {
        var request = new EmitReceiptRequest(
            null,
            DocumentType.BOLETA,
            null,
            null,
            null,
            ClientDocumentType.SIN_DOCUMENTO,
            null,
            name,
            null,
            DateTime.UtcNow,
            DateTime.UtcNow.AddDays(30),
            "PEN",
            TaxMode.IMPUESTO_ANADIDO,
            1800,
            PaymentCondition.CREDITO,
            false,
            null,
            false,
            [new ReceiptItemInput(null, null, "Servicio de prueba", "NIU", 1m, 10000, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO)],
            []);
        var response = await client.PostAsJsonAsync("/api/v1/receipts/emit", request, JsonDefaults.Options);
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<ReceiptDto>(JsonDefaults.Options))!;
    }

    private static byte[] CreateXlsx(string[] headers, string[] data)
    {
        const string mainNamespace = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
        const string relationshipNamespace = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
        const string packageRelationshipNamespace = "http://schemas.openxmlformats.org/package/2006/relationships";
        XNamespace main = mainNamespace;
        XNamespace relationship = relationshipNamespace;
        XNamespace packageRelationship = packageRelationshipNamespace;
        using var output = new MemoryStream();
        using (var archive = new ZipArchive(output, ZipArchiveMode.Create, leaveOpen: true))
        {
            WriteEntry(archive, "xl/workbook.xml", new XDocument(
                new XElement(main + "workbook",
                    new XAttribute(XNamespace.Xmlns + "r", relationshipNamespace),
                    new XElement(main + "sheets",
                        new XElement(main + "sheet",
                            new XAttribute("name", "Datos"),
                            new XAttribute("sheetId", "1"),
                            new XAttribute(relationship + "id", "rId1"))))));
            WriteEntry(archive, "xl/_rels/workbook.xml.rels", new XDocument(
                new XElement(packageRelationship + "Relationships",
                    new XElement(packageRelationship + "Relationship",
                        new XAttribute("Id", "rId1"),
                        new XAttribute("Type", $"{relationshipNamespace}/worksheet"),
                        new XAttribute("Target", "worksheets/sheet1.xml")))));
            WriteEntry(archive, "xl/worksheets/sheet1.xml", new XDocument(
                new XElement(main + "worksheet",
                    new XElement(main + "sheetData",
                        CreateRow(headers, 1),
                        CreateRow(data, 2)))));
        }

        return output.ToArray();

        static XElement CreateRow(string[] values, int rowNumber) =>
            new("row",
                new XAttribute("r", rowNumber),
                values.Select((value, index) =>
                {
                    var reference = $"{ColumnName(index)}{rowNumber}";
                    if (index is 8 or 9)
                    {
                        return new XElement("c", new XAttribute("r", reference), new XElement("v", value));
                    }

                    return new XElement("c",
                        new XAttribute("r", reference),
                        new XAttribute("t", "inlineStr"),
                        new XElement("is", new XElement("t", new XAttribute(XNamespace.Xml + "space", "preserve"), value)));
                }));

        static string ColumnName(int zeroBasedIndex)
        {
            var name = string.Empty;
            for (var index = zeroBasedIndex + 1; index > 0; index = (index - 1) / 26)
            {
                name = (char)('A' + (index - 1) % 26) + name;
            }

            return name;
        }

        static void WriteEntry(ZipArchive archive, string path, XDocument document)
        {
            var entry = archive.CreateEntry(path, CompressionLevel.Optimal);
            using var stream = entry.Open();
            document.Save(stream);
        }
    }
}
