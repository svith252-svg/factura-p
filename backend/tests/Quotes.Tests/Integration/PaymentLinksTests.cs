using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Quotes.Api.Auth;
using Quotes.Application.Common;
using Quotes.Application.Features.Clients;
using Quotes.Application.Features.Integrations;
using Quotes.Application.Features.Payments;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Enums;
using Quotes.Infrastructure.Persistence;

namespace Quotes.Tests.Integration;

[Collection(SqlServerIntegrationCollection.Name)]
public sealed class PaymentLinksTests
{
    private readonly ApiTestFactory _factory;

    public PaymentLinksTests(ApiTestFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task PaymentWebhook_ValidaHmac_EmiteUnaVezYRegistraElCobro()
    {
        _factory.EmailSender.Clear();
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        var client = await CreateClientAsync(admin, "Cliente Link Webhook");
        var link = await CreateLinkAsync(admin, client.Id, "CULQI", "https://checkout.culqi.com/session/test");

        using var anonymous = _factory.CreateClient();
        var publicDetails = await anonymous.GetFromJsonAsync<PublicPaymentLinkResponse>(
            $"/api/v1/public/pay/{link.Code}",
            JsonDefaults.Options);
        publicDetails!.AmountMinor.Should().Be(link.AmountMinor);
        publicDetails.CheckoutUrl.Should().Be("https://checkout.culqi.com/session/test");

        var webhookEvent = new PaymentWebhookRequest(
            link.Code,
            $"txn-{Guid.NewGuid():N}",
            link.AmountMinor,
            link.CurrencyIso);
        var response = await PostSignedWebhookAsync(anonymous, "CULQI", webhookEvent);
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var paid = (await response.Content.ReadFromJsonAsync<PaymentConfirmationResponse>(JsonDefaults.Options))!;
        paid.Status.Should().Be("PAGADO");
        paid.ReceiptId.Should().NotBeEmpty();
        paid.ShareUrl.Should().StartWith("https://api.quotes.test/api/v1/public/receipts/share/");

        var duplicate = await PostSignedWebhookAsync(anonymous, "CULQI", webhookEvent);
        duplicate.StatusCode.Should().Be(HttpStatusCode.OK, await duplicate.Content.ReadAsStringAsync());
        (await duplicate.Content.ReadFromJsonAsync<PaymentConfirmationResponse>(JsonDefaults.Options))!
            .ReceiptId.Should().Be(paid.ReceiptId);

        await using var scope = _factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var persistedLink = await db.PaymentLinks.IgnoreQueryFilters().SingleAsync(item => item.Id == link.Id);
        persistedLink.Status.Should().Be(PaymentLinkStatus.PAGADO);
        persistedLink.EmittedReceiptId.Should().Be(paid.ReceiptId);
        persistedLink.DraftPayloadJson.Should().BeEmpty();
        (await db.Receipts.IgnoreQueryFilters().CountAsync(item => item.Id == paid.ReceiptId)).Should().Be(1);
        (await db.CashMovements.IgnoreQueryFilters().CountAsync(item => item.ReceiptId == paid.ReceiptId)).Should().Be(1);
        (await db.FiscalOutboxMessages.IgnoreQueryFilters().CountAsync(item => item.AggregateId == paid.ReceiptId)).Should().Be(1);
        _factory.EmailSender.Messages.Should().ContainSingle();
    }

    [Fact]
    public async Task PaymentLinks_JwtAislaEmpresaYManualYapeRequiereAutenticacion()
    {
        var (adminA, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        var (adminB, _) = await _factory.CreateAuthenticatedClientAsync("admin@beta.pe");
        var client = await CreateClientAsync(adminA, "Cliente Link Manual");
        var link = await CreateLinkAsync(adminA, client.Id, "MANUAL_YAPE", null);

        var companyBLinks = await adminB.GetFromJsonAsync<PagedResult<PaymentLinkResponse>>(
            "/api/v1/payment-links",
            JsonDefaults.Options);
        companyBLinks!.TotalCount.Should().Be(0);

        var confirmation = new ConfirmManualPaymentRequest($"yape-{Guid.NewGuid():N}");
        var crossTenant = await adminB.PostAsJsonAsync(
            $"/api/v1/payment-links/{link.Id}/confirm",
            confirmation,
            JsonDefaults.Options);
        crossTenant.StatusCode.Should().Be(HttpStatusCode.NotFound);

        using var anonymous = _factory.CreateClient();
        var unauthenticated = await anonymous.PostAsJsonAsync(
            $"/api/v1/payment-links/{link.Id}/confirm",
            confirmation,
            JsonDefaults.Options);
        unauthenticated.StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        var confirmed = await adminA.PostAsJsonAsync(
            $"/api/v1/payment-links/{link.Id}/confirm",
            confirmation,
            JsonDefaults.Options);
        confirmed.StatusCode.Should().Be(HttpStatusCode.OK, await confirmed.Content.ReadAsStringAsync());
        var result = (await confirmed.Content.ReadFromJsonAsync<PaymentConfirmationResponse>(JsonDefaults.Options))!;
        result.Status.Should().Be("PAGADO");
        result.ReceiptId.Should().NotBeEmpty();
    }

    [Fact]
    public async Task PaymentLink_RechazaProveedorNuloComoSolicitudInvalida()
    {
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        var request = new CreatePaymentLinkRequest(
            Guid.Empty,
            ApiTestFactory.BancoPenId,
            DocumentType.BOLETA.ToString(),
            null,
            "PEN",
            null!,
            "https://checkout.culqi.com/session/test",
            DateTimeOffset.UtcNow.AddDays(1),
            [new PaymentLinkItemRequest("Servicio de prueba", "NIU", 1m, 100m, "GRAVADO")]);

        var response = await admin.PostAsJsonAsync("/api/v1/payment-links", request, JsonDefaults.Options);

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest, await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task PaymentLink_RechazaDetalleNuloComoSolicitudInvalida()
    {
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        var client = await CreateClientAsync(admin, "Cliente Link Detalle Nulo");
        var request = new CreatePaymentLinkRequest(
            client.Id,
            ApiTestFactory.BancoPenId,
            DocumentType.BOLETA.ToString(),
            null,
            "PEN",
            "CULQI",
            "https://checkout.culqi.com/session/test",
            DateTimeOffset.UtcNow.AddDays(1),
            [null!]);

        var response = await admin.PostAsJsonAsync("/api/v1/payment-links", request, JsonDefaults.Options);

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest, await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task PaymentWebhook_RechazaFirmaInvalidaYReportaSecretoNoConfigurado()
    {
        using var anonymous = _factory.CreateClient();
        var body = Encoding.UTF8.GetBytes("""{"code":"0000000000000000","externalPaymentId":"x","amountMinor":1,"currencyIso":"PEN"}""");
        using var invalidRequest = new HttpRequestMessage(HttpMethod.Post, "/api/v1/webhooks/payments/CULQI")
        {
            Content = new ByteArrayContent(body)
        };
        invalidRequest.Content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("application/json");
        invalidRequest.Headers.Add("X-Payment-Signature", new string('0', 64));
        var invalidSignature = await anonymous.SendAsync(invalidRequest);
        invalidSignature.StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        using var notConfiguredRequest = new HttpRequestMessage(HttpMethod.Post, "/api/v1/webhooks/payments/IZIPAY")
        {
            Content = new StringContent("{}", Encoding.UTF8, "application/json")
        };
        var notConfigured = await anonymous.SendAsync(notConfiguredRequest);
        notConfigured.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
        var error = await notConfigured.Content.ReadFromJsonAsync<Dictionary<string, JsonElement>>(JsonDefaults.Options);
        error!["errorCode"].GetString().Should().Be("PAYMENT_WEBHOOK_NOT_CONFIGURED");
    }

    [Fact]
    public async Task ApiKey_NoPuedeAccederAlSeguimientoJwtDeLinksDePago()
    {
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");
        var createKey = await admin.PostAsJsonAsync(
            "/api/v1/integrations/api-keys",
            new CreateApiKeyRequest("Pago aislamiento", ["receipts:read"], null),
            JsonDefaults.Options);
        createKey.StatusCode.Should().Be(HttpStatusCode.Created, await createKey.Content.ReadAsStringAsync());
        var apiKey = (await createKey.Content.ReadFromJsonAsync<CreateApiKeyResponse>(JsonDefaults.Options))!;

        using var integrationClient = _factory.CreateClient();
        integrationClient.DefaultRequestHeaders.Add(ApiKeyAuthenticationHandler.HeaderName, apiKey.Secret);
        var response = await integrationClient.GetAsync("/api/v1/payment-links");
        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    private async Task<ClientDto> CreateClientAsync(HttpClient client, string name)
    {
        var request = new ClientUpsertRequest(
            ClientDocumentType.DNI,
            Random.Shared.Next(10_000_000, 99_999_999).ToString(),
            name,
            "+51987654321",
            $"{Guid.NewGuid():N}@example.test",
            null,
            null);
        var response = await client.PostAsJsonAsync("/api/v1/clients", request, JsonDefaults.Options);
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<ClientDto>(JsonDefaults.Options))!;
    }

    private static async Task<PaymentLinkResponse> CreateLinkAsync(
        HttpClient client,
        Guid clientId,
        string provider,
        string? checkoutUrl)
    {
        var request = new CreatePaymentLinkRequest(
            clientId,
            ApiTestFactory.BancoPenId,
            DocumentType.BOLETA.ToString(),
            null,
            "PEN",
            provider,
            checkoutUrl,
            DateTimeOffset.UtcNow.AddDays(1),
            [new PaymentLinkItemRequest("Servicio de prueba", "NIU", 1m, 100m, "GRAVADO")]);
        var response = await client.PostAsJsonAsync("/api/v1/payment-links", request, JsonDefaults.Options);
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<PaymentLinkResponse>(JsonDefaults.Options))!;
    }

    private static async Task<HttpResponseMessage> PostSignedWebhookAsync(
        HttpClient client,
        string provider,
        PaymentWebhookRequest request)
    {
        var body = JsonSerializer.SerializeToUtf8Bytes(request, JsonDefaults.Options);
        var signature = Convert.ToHexString(HMACSHA256.HashData(
            Encoding.UTF8.GetBytes(ApiTestFactory.PaymentWebhookTestSecret),
            body));
        using var message = new HttpRequestMessage(HttpMethod.Post, $"/api/v1/webhooks/payments/{provider}")
        {
            Content = new ByteArrayContent(body)
        };
        message.Content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("application/json");
        message.Headers.Add("X-Payment-Signature", $"sha256={signature}");
        return await client.SendAsync(message);
    }

}
