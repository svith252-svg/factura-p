using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Quotes.Application.Common;
using Quotes.Application.Features.Catalog;
using Quotes.Application.Features.Clients;
using Quotes.Application.Features.Media;
using Quotes.Application.Features.Sync;
using Quotes.Domain.Common;
using Quotes.Domain.Enums;
using Quotes.Infrastructure.Persistence;

namespace Quotes.Tests.Integration;

[Collection(SqlServerIntegrationCollection.Name)]
public sealed class SyncAndMediaTests
{
    private readonly ApiTestFactory _factory;

    public SyncAndMediaTests(ApiTestFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task SyncPush_ReenviarTresVecesMismaIdempotencyKey_DebeProcesarUnaSolaVez()
    {
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");

        var deviceId = Guid.NewGuid();
        var idempotencyKey = EntityBase.NewId();
        var clientId = EntityBase.NewId();
        var payload = JsonSerializer.SerializeToElement(
            new ClientUpsertRequest(ClientDocumentType.DNI, "71234568", "Cliente Offline Idempotente", "999111222", null, "Lima", null),
            JsonDefaults.Options);

        var request = new SyncPushRequest(deviceId, DateTime.UtcNow,
        [
            new SyncPushOperation(idempotencyKey, "Client", clientId, "UPSERT", 0, DateTime.UtcNow, payload)
        ]);

        // 1er envio: APPLIED
        var r1 = await admin.PostAsJsonAsync("/api/v1/sync/push", request, JsonDefaults.Options);
        r1.StatusCode.Should().Be(HttpStatusCode.OK);
        var body1 = (await r1.Content.ReadFromJsonAsync<SyncPushResponse>(JsonDefaults.Options))!;
        body1.Results.Should().ContainSingle();
        body1.Results[0].Status.Should().Be("APPLIED");
        body1.Results[0].ServerVersion.Should().Be(1);

        // 2do y 3er envio con la misma idempotencyKey: ALREADY_PROCESSED sin duplicar
        var r2 = await admin.PostAsJsonAsync("/api/v1/sync/push", request, JsonDefaults.Options);
        var body2 = (await r2.Content.ReadFromJsonAsync<SyncPushResponse>(JsonDefaults.Options))!;
        body2.Results[0].Status.Should().Be("ALREADY_PROCESSED");
        body2.Results[0].ServerVersion.Should().Be(1);

        var r3 = await admin.PostAsJsonAsync("/api/v1/sync/push", request, JsonDefaults.Options);
        var body3 = (await r3.Content.ReadFromJsonAsync<SyncPushResponse>(JsonDefaults.Options))!;
        body3.Results[0].Status.Should().Be("ALREADY_PROCESSED");

        await using var scope = _factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var count = await db.Clients.IgnoreQueryFilters().CountAsync(c => c.Id == clientId);
        count.Should().Be(1);
    }

    [Fact]
    public async Task SyncPush_ConBaseVersionDesactualizada_DebeRetornarConflict()
    {
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");

        // Crear cliente online (version 1)
        var createResp = await admin.PostAsJsonAsync("/api/v1/clients",
            new ClientUpsertRequest(ClientDocumentType.SIN_DOCUMENTO, null, "Cliente Conflicto", null, null, null, null),
            JsonDefaults.Options);
        createResp.EnsureSuccessStatusCode();
        var cliente = (await createResp.Content.ReadFromJsonAsync<ClientDto>(JsonDefaults.Options))!;

        // Editar online (version 2)
        var updateResp = await admin.PutAsJsonAsync($"/api/v1/clients/{cliente.Id}?expectedVersion={cliente.Version}",
            new ClientUpsertRequest(ClientDocumentType.SIN_DOCUMENTO, null, "Cliente Editado Servidor", null, null, null, null),
            JsonDefaults.Options);
        updateResp.EnsureSuccessStatusCode();

        // Push offline enviando baseVersion = 1
        var payload = JsonSerializer.SerializeToElement(
            new ClientUpsertRequest(ClientDocumentType.SIN_DOCUMENTO, null, "Cliente Editado Offline", null, null, null, null),
            JsonDefaults.Options);
        var pushResp = await admin.PostAsJsonAsync("/api/v1/sync/push",
            new SyncPushRequest(Guid.NewGuid(), DateTime.UtcNow,
                [new SyncPushOperation(EntityBase.NewId(), "Client", cliente.Id, "UPSERT", 1, DateTime.UtcNow, payload)]),
            JsonDefaults.Options);

        var body = (await pushResp.Content.ReadFromJsonAsync<SyncPushResponse>(JsonDefaults.Options))!;
        body.Results[0].Status.Should().Be("CONFLICT");
        body.Results[0].ErrorCode.Should().Be("VERSION_CONFLICT");
    }

    [Fact]
    public async Task SyncPull_DebeRetornarDeltasIncluyendoBorradoLogico()
    {
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");

        var cursorInicial = Uri.EscapeDataString(DateTime.UtcNow.AddSeconds(-1).ToString("O"));

        var p1 = await (await admin.PostAsJsonAsync("/api/v1/products",
            new ProductUpsertRequest(null, "PROD-PULL-1", "Plancha UPVC", null, "und", 4500, 6200, TaxAffectation.GRAVADO, 500, null, null, true),
            JsonDefaults.Options)).Content.ReadFromJsonAsync<ProductDto>(JsonDefaults.Options);

        var p2 = await (await admin.PostAsJsonAsync("/api/v1/products",
            new ProductUpsertRequest(null, "PROD-PULL-2", "Perfil Galvanizado", null, "m", 1200, 1800, TaxAffectation.GRAVADO, 0, null, null, true),
            JsonDefaults.Options)).Content.ReadFromJsonAsync<ProductDto>(JsonDefaults.Options);

        (await admin.DeleteAsync($"/api/v1/products/{p2!.Id}")).StatusCode.Should().Be(HttpStatusCode.NoContent);

        var pullResp = await admin.GetAsync($"/api/v1/sync/pull?cursor={cursorInicial}&limit=200");
        pullResp.StatusCode.Should().Be(HttpStatusCode.OK);
        var pull = (await pullResp.Content.ReadFromJsonAsync<SyncPullResponse>(JsonDefaults.Options))!;

        pull.Changes.Products.Should().Contain(p => p.Id == p1!.Id && p.DeletedAtUtc == null);
        pull.Changes.Products.Should().Contain(p => p.Id == p2.Id && p.DeletedAtUtc != null);
    }

    [Fact]
    public async Task MediaUpload_DebeRechazarMagicBytesFalsosYAceptarPngValido()
    {
        var (admin, _) = await _factory.CreateAuthenticatedClientAsync("admin@alfa.pe");

        // Archivo .png falso (texto plano)
        using var fakeForm = new MultipartFormDataContent();
        fakeForm.Add(new ByteArrayContent("no soy png"u8.ToArray()), "file", "falso.png");
        fakeForm.Add(new StringContent("vouchers"), "folder");
        var fakeResp = await admin.PostAsync("/api/v1/media/upload", fakeForm);
        fakeResp.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        // Archivo PNG valido (magic bytes 89 50 4E 47 0D 0A 1A 0A)
        byte[] pngMinimo = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D];
        using var okForm = new MultipartFormDataContent();
        var fileContent = new ByteArrayContent(pngMinimo);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        okForm.Add(fileContent, "file", "voucher.png");
        okForm.Add(new StringContent("vouchers"), "folder");

        var okResp = await admin.PostAsync("/api/v1/media/upload", okForm);
        okResp.StatusCode.Should().Be(HttpStatusCode.OK);
        var media = (await okResp.Content.ReadFromJsonAsync<MediaUploadResponse>(JsonDefaults.Options))!;
        media.Url.Should().StartWith("/uploads/").And.EndWith(".png");
        media.ContentType.Should().Be("image/png");

        var download = await admin.GetAsync(media.Url);
        download.StatusCode.Should().Be(HttpStatusCode.OK);
        download.Content.Headers.ContentType!.MediaType.Should().Be("image/png");
        (await download.Content.ReadAsByteArrayAsync()).Should().Equal(pngMinimo);

        var (adminBeta, _) = await _factory.CreateAuthenticatedClientAsync("admin@beta.pe");
        (await adminBeta.GetAsync(media.Url)).StatusCode.Should().Be(HttpStatusCode.Forbidden);

        var apiFileUrl = media.Url.Replace("/uploads/", "/api/v1/media/files/", StringComparison.Ordinal);
        (await admin.GetAsync(apiFileUrl)).StatusCode.Should().Be(HttpStatusCode.OK);
        (await adminBeta.GetAsync(apiFileUrl)).StatusCode.Should().Be(HttpStatusCode.Forbidden);

        var anonymous = _factory.CreateClient();
        (await anonymous.GetAsync(media.Url)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await anonymous.GetAsync(apiFileUrl)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }
}
