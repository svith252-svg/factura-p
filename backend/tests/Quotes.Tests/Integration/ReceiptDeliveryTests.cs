using System.Net;
using System.Net.Http.Json;
using System.Text;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Quotes.Api.Controllers;
using Quotes.Api.Services;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Application.Features.Receipts;
using Quotes.Infrastructure.Messaging;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Clients;
using Quotes.Domain.Enums;
using Quotes.Infrastructure.Persistence;

namespace Quotes.Tests.Integration;

[Collection(SqlServerIntegrationCollection.Name)]
public sealed class ReceiptDeliveryTests
{
    private readonly ApiTestFactory _factory;

    public ReceiptDeliveryTests(ApiTestFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task ReceiptDelivery_CreatesTemporaryWhatsAppAndEmailLinksAndSharesPrivateXml()
    {
        _factory.EmailSender.Clear();
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        var clientId = EntityBase.NewId();
        await using (var scope = _factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Clients.Add(new Client
            {
                Id = clientId,
                CompanyId = ApiTestFactory.CompanyAId,
                Name = "Cliente entrega",
                Phone = "+51 987654321",
                Email = "cliente@example.test"
            });
            await db.SaveChangesAsync();
        }

        var emission = new EmitReceiptRequest(
            null,
            DocumentType.NOTA_VENTA,
            null,
            null,
            clientId,
            ClientDocumentType.SIN_DOCUMENTO,
            null,
            "Cliente entrega",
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
            [new ReceiptItemInput(null, null, "Servicio de prueba", "und", 1m, 10000, DiscountType.NONE, 0, 0, TaxAffectation.GRAVADO)],
            [new ReceiptPaymentInput(ApiTestFactory.BancoPenId, null, PaymentMethod.TRANSFERENCIA, 11800, 11800, null)]);
        var emittedResponse = await admin.PostAsJsonAsync("/api/v1/receipts/emit", emission, JsonDefaults.Options);
        emittedResponse.StatusCode.Should().Be(HttpStatusCode.OK, await emittedResponse.Content.ReadAsStringAsync());
        var receipt = (await emittedResponse.Content.ReadFromJsonAsync<ReceiptDto>(JsonDefaults.Options))!;

        var whatsappResponse = await admin.PostAsJsonAsync(
            $"/api/v1/receipts/{receipt.Id}/deliver",
            new DeliverReceiptRequest { Channel = "WHATSAPP" },
            JsonDefaults.Options);
        whatsappResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var whatsapp = (await whatsappResponse.Content.ReadFromJsonAsync<ReceiptDeliveryResponse>(JsonDefaults.Options))!;
        whatsapp.WhatsAppUrl.Should().StartWith("https://wa.me/51987654321?text=");
        whatsapp.ExpiresAtUtc.Should().BeAfter(DateTimeOffset.UtcNow.AddDays(6));
        whatsapp.ExpiresAtUtc.Should().BeBefore(DateTimeOffset.UtcNow.AddDays(8));

        using var anonymous = _factory.CreateClient();
        var sharePath = new Uri(whatsapp.ShareUrl).PathAndQuery;
        var viewResponse = await anonymous.GetAsync(sharePath);
        viewResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        viewResponse.Content.Headers.ContentType!.MediaType.Should().Be("text/html");
        viewResponse.Headers.Should().ContainKey("Content-Security-Policy");
        var html = await viewResponse.Content.ReadAsStringAsync();
        html.Should().Contain("Cliente entrega");
        html.Should().Contain("data:image/svg+xml;base64");
        html.Should().Contain("Imprimir o guardar como PDF");

        var fileStorage = _factory.Services.GetRequiredService<IFileStorageService>();
        await using var xmlInput = new MemoryStream(Encoding.UTF8.GetBytes("<Invoice>private fiscal xml</Invoice>"));
        var xmlFileName = await fileStorage.SavePrivateAsync(xmlInput, ApiTestFactory.CompanyAId, "fiscal", ".xml", CancellationToken.None);
        await using (var scope = _factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var storedReceipt = await db.Receipts.IgnoreQueryFilters().SingleAsync(item => item.Id == receipt.Id);
            storedReceipt.XmlUrl = xmlFileName;
            await db.SaveChangesAsync();
        }

        var emailResponse = await admin.PostAsJsonAsync(
            $"/api/v1/receipts/{receipt.Id}/deliver",
            new DeliverReceiptRequest { Channel = "EMAIL" },
            JsonDefaults.Options);
        emailResponse.StatusCode.Should().Be(HttpStatusCode.OK, await emailResponse.Content.ReadAsStringAsync());
        var email = (await emailResponse.Content.ReadFromJsonAsync<ReceiptDeliveryResponse>(JsonDefaults.Options))!;
        var sent = _factory.EmailSender.Messages.Should().ContainSingle().Subject;
        sent.Recipient.Should().Be("cliente@example.test");
        sent.Body.Should().Contain(email.ShareUrl);
        sent.Attachments.Should().ContainSingle();
        Encoding.UTF8.GetString(sent.Attachments[0].Content).Should().Be("<Invoice>private fiscal xml</Invoice>");

        var xmlPath = new Uri(email.ShareUrl).PathAndQuery + "/xml";
        var xmlResponse = await anonymous.GetAsync(xmlPath);
        xmlResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        xmlResponse.Headers.CacheControl!.NoStore.Should().BeTrue();
        (await xmlResponse.Content.ReadAsStringAsync()).Should().Be("<Invoice>private fiscal xml</Invoice>");
    }

    [Fact]
    public async Task SmtpEmailSender_WithoutHost_ReturnsExplicitConfigurationError()
    {
        var sender = new SmtpEmailSender(new ConfigurationBuilder().Build());

        var error = await Assert.ThrowsAsync<AppException>(() => sender.SendAsync(
            new EmailMessage("cliente@example.test", "Comprobante", "Consulta el enlace", []),
            CancellationToken.None));

        error.ErrorCode.Should().Be("SMTP_NOT_CONFIGURED");
    }

    [Fact]
    public async Task ReceiptDelivery_InvalidShareToken_IsNotFound()
    {
        using var anonymous = _factory.CreateClient();

        var response = await anonymous.GetAsync("/api/v1/public/receipts/share/not-a-valid-token");

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}
