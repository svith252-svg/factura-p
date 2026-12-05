using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json;
using System.Xml.Linq;
using Microsoft.EntityFrameworkCore;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Quotes.Application.Abstractions;
using Quotes.Application.Features.Integrations;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Enums;
using Quotes.Domain.Services.Billing;

namespace Quotes.Infrastructure.Billing.Sunat;

public sealed class FiscalOutboxWorker(
    IServiceScopeFactory scopeFactory,
    ILogger<FiscalOutboxWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                var processed = await ProcessOneAsync(stoppingToken);
                if (processed)
                {
                    continue;
                }
            }
            catch (DbUpdateConcurrencyException exception)
            {
                logger.LogInformation(exception, "Otro proceso tomo el mensaje fiscal.");
            }
            catch (DbUpdateException exception)
            {
                logger.LogError(exception, "No se pudo persistir el resultado de la cola fiscal; el mensaje se recuperara al vencer su lease.");
            }
            catch (SqlException exception)
            {
                logger.LogError(exception, "No se pudo consultar la cola fiscal; se reintentara.");
            }
            catch (HttpRequestException exception)
            {
                logger.LogWarning(exception, "No se pudo contactar con SUNAT; el mensaje permanecera pendiente.");
            }

            await Task.Delay(TimeSpan.FromSeconds(3), stoppingToken);
        }
    }

    private async Task<bool> ProcessOneAsync(CancellationToken ct)
    {
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<IAppDbContext>();
        var now = DateTime.UtcNow;
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var message = await db.FiscalOutboxMessages.IgnoreQueryFilters()
            .Where(item => (item.Status == OutboxStatus.PENDIENTE
                    && (item.NextAttemptAtUtc == null || item.NextAttemptAtUtc <= now))
                || (item.Status == OutboxStatus.PROCESANDO && item.UpdatedAtUtc <= now.AddMinutes(-5)))
            .OrderBy(item => item.CreatedAtUtc)
            .FirstOrDefaultAsync(ct);
        if (message is null)
        {
            await transaction.RollbackAsync(ct);
            return false;
        }

        message.Status = OutboxStatus.PROCESANDO;
        if (message.AggregateType == "RECEIPT")
        {
            var receipt = await db.Receipts.IgnoreQueryFilters()
                .FirstOrDefaultAsync(item => item.CompanyId == message.CompanyId && item.Id == message.AggregateId, ct);
            if (receipt is not null)
            {
                receipt.TaxStatus = TaxStatus.ENVIANDO;
            }
        }
        else if (message.AggregateType == "DAILY_SUMMARY")
        {
            var summary = await db.SunatDailySummaries.IgnoreQueryFilters()
                .FirstOrDefaultAsync(item => item.CompanyId == message.CompanyId && item.Id == message.AggregateId, ct);
            if (summary is not null)
            {
                summary.TaxStatus = TaxStatus.ENVIANDO;
            }
        }

        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);

        try
        {
            await ProcessMessageAsync(scope.ServiceProvider, message.Id, ct);
        }
        catch (HttpRequestException exception)
        {
            await ScheduleRetryAsync(scope.ServiceProvider, message.Id, "NETWORK_ERROR", exception.Message, ct);
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            await ScheduleRetryAsync(scope.ServiceProvider, message.Id, "TIMEOUT", "La solicitud a SUNAT excedio el tiempo permitido.", ct);
        }
        catch (CryptographicException)
        {
            await MarkFailedAsync(scope.ServiceProvider, message.Id, "CERTIFICATE_INVALID", "No se pudo abrir o usar el certificado fiscal configurado.", ct);
        }
        catch (InvalidDataException exception)
        {
            await MarkFailedAsync(scope.ServiceProvider, message.Id, "INVALID_FISCAL_DATA", exception.Message, ct);
        }
        catch (System.Xml.XmlException)
        {
            await MarkFailedAsync(scope.ServiceProvider, message.Id, "INVALID_FISCAL_XML", "No se pudo interpretar el XML fiscal generado.", ct);
        }
        catch (FormatException)
        {
            await MarkFailedAsync(scope.ServiceProvider, message.Id, "INVALID_FISCAL_DATA", "Los datos fiscales almacenados no tienen un formato valido.", ct);
        }
        catch (IOException)
        {
            await ScheduleRetryAsync(scope.ServiceProvider, message.Id, "STORAGE_IO_ERROR", "No se pudo leer o guardar el archivo fiscal. El envio se reintentara.", ct);
        }

        return true;
    }

    private async Task ProcessMessageAsync(IServiceProvider services, Guid messageId, CancellationToken ct)
    {
        var db = services.GetRequiredService<IAppDbContext>();
        var message = await db.FiscalOutboxMessages.IgnoreQueryFilters()
            .AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == messageId, ct);
        if (message?.AggregateType == "RECEIPT")
        {
            await ProcessReceiptAsync(services, messageId, ct);
        }
        else if (message?.AggregateType == "DAILY_SUMMARY")
        {
            await ProcessSummaryAsync(services, messageId, ct);
        }
        else if (message is not null)
        {
            await MarkFailedAsync(services, messageId, "UNSUPPORTED_AGGREGATE", "El tipo de mensaje fiscal no esta habilitado.", ct);
        }
    }

    private async Task ProcessReceiptAsync(IServiceProvider services, Guid messageId, CancellationToken ct)
    {
        var db = services.GetRequiredService<IAppDbContext>();
        var message = await db.FiscalOutboxMessages.IgnoreQueryFilters()
            .FirstOrDefaultAsync(item => item.Id == messageId, ct);
        if (message is null)
        {
            return;
        }

        var receipt = await db.Receipts.IgnoreQueryFilters()
            .Include(item => item.Items)
            .Include(item => item.TaxLogs)
            .FirstOrDefaultAsync(item => item.CompanyId == message.CompanyId && item.Id == message.AggregateId, ct);
        if (receipt is null)
        {
            await MarkFailedAsync(services, messageId, "RECEIPT_NOT_FOUND", "No se encontro el comprobante asociado al envio.", ct);
            return;
        }

        var config = await db.CompanyFiscalConfigs.IgnoreQueryFilters()
            .FirstOrDefaultAsync(item => item.CompanyId == message.CompanyId, ct);
        var profile = await db.BusinessProfiles.IgnoreQueryFilters()
            .FirstOrDefaultAsync(item => item.CompanyId == message.CompanyId, ct);
        if (config is null || profile is null
            || string.IsNullOrWhiteSpace(config.PfxBlobEncrypted)
            || string.IsNullOrWhiteSpace(config.PfxPasswordEncrypted)
            || string.IsNullOrWhiteSpace(config.SolUserEncrypted)
            || string.IsNullOrWhiteSpace(config.SolPasswordEncrypted))
        {
            await MarkFailedAsync(services, messageId, "FISCAL_CONFIG_INCOMPLETE", "Completa las credenciales SOL y el certificado PFX para enviar a SUNAT.", ct);
            return;
        }

        var secrets = services.GetRequiredService<ISecretProtector>();
        var pfx = Convert.FromBase64String(secrets.Unprotect("pfx-blob", config.PfxBlobEncrypted));
        var pfxPassword = secrets.Unprotect("pfx-password", config.PfxPasswordEncrypted);
        using var certificate = X509CertificateLoader.LoadPkcs12(pfx, pfxPassword, X509KeyStorageFlags.EphemeralKeySet);
        var reference = receipt.ReferenceReceiptId.HasValue
            ? await db.Receipts.IgnoreQueryFilters()
                .Include(item => item.Items)
                .FirstOrDefaultAsync(item => item.CompanyId == message.CompanyId && item.Id == receipt.ReferenceReceiptId.Value, ct)
            : null;
        var unsignedDocument = SunatUbl21Builder.BuildReceiptXml(receipt, profile, reference);
        var signedXml = XmlDsigSigner.Sign(unsignedDocument.ToString(), certificate);
        var signedBytes = Encoding.UTF8.GetBytes(signedXml);
        var fileName = $"R-{config.Ruc}-{receipt.SeriesCode}-{receipt.Correlative.GetValueOrDefault():D8}.xml";
        var storage = services.GetRequiredService<IFileStorageService>();
        await using (var xmlStream = new MemoryStream(signedBytes, writable: false))
        {
            receipt.XmlUrl = await storage.SavePrivateAsync(xmlStream, message.CompanyId, "fiscal", ".xml", ct);
        }

        var soapClient = services.GetRequiredService<ISunatSoapClient>();
        var result = await soapClient.SendBillAsync(config, message.CompanyId, fileName, signedBytes, ct);
        receipt.SunatResponseCode = result.ResponseCode;
        receipt.SunatHumanMessage = result.HumanMessage;
        receipt.ExternalTaxId = result.ExternalId;
        receipt.CdrUrl = result.CdrFileName;
        var signatureValue = XDocument.Parse(signedXml).Descendants()
            .FirstOrDefault(element => element.Name.LocalName == "SignatureValue")?.Value
            ?? throw new InvalidDataException("La firma XMLDSig no contiene SignatureValue.");
        receipt.HashCode = signatureValue;
        receipt.QrPayload = QrPayloadBuilder.BuildQrPayload(
            config.Ruc,
            receipt.DocumentType,
            receipt.SeriesCode,
            receipt.Correlative.GetValueOrDefault(),
            receipt.CurrencyIso,
            receipt.TaxAmountMinor,
            receipt.TotalAmountMinor,
            receipt.IssuedAtUtc,
            receipt.ClientDocumentType,
            receipt.ClientDocumentNumber,
            signatureValue);
        receipt.TaxStatus = result.TaxStatus;
        receipt.RetryCount = message.Attempts;
        receipt.NextRetryAtUtc = null;
        receipt.TaxLogs.Add(new ReceiptTaxLog
        {
            Id = Guid.NewGuid(),
            ReceiptId = receipt.Id,
            ProviderCode = "SUNAT_DIRECT",
            Action = message.Action,
            RequestPayloadJson = result.RequestPayloadJson,
            ResponsePayloadJson = result.ResponsePayloadJson,
            IsSuccess = result.IsSuccess
        });

        if (result.IsSuccess)
        {
            message.Status = OutboxStatus.COMPLETADO;
            message.ProcessedAtUtc = DateTime.UtcNow;
            message.LastErrorCode = null;
            message.LastErrorMessage = null;
        }
        else if (SunatErrorTranslator.Translate(result.ResponseCode, result.HumanMessage).IsRetryable)
        {
            ScheduleRetry(message, receipt, result.ResponseCode ?? "SUNAT_RETRY", result.HumanMessage ?? "SUNAT solicito reintentar el envio.");
        }
        else
        {
            message.Status = OutboxStatus.FALLIDO;
            message.ProcessedAtUtc = DateTime.UtcNow;
            message.LastErrorCode = result.ResponseCode;
            message.LastErrorMessage = result.HumanMessage;
            receipt.TaxStatus = TaxStatus.RECHAZADO_FISCAL;
        }

        if (receipt.TaxStatus == TaxStatus.ACEPTADO_FISCAL)
        {
            await WebhookEventQueue.QueueAsync(
                db,
                message.CompanyId,
                "receipt.accepted",
                $"receipt.accepted:{receipt.Id}",
                new
                {
                    receiptId = receipt.Id,
                    receipt.FullNumber,
                    receipt.TotalAmountMinor,
                    receipt.CurrencyIso,
                    receipt.SunatResponseCode,
                    receipt.SunatHumanMessage
                },
                DateTime.UtcNow,
                ct);
        }
        else if (receipt.TaxStatus == TaxStatus.RECHAZADO_FISCAL)
        {
            await WebhookEventQueue.QueueAsync(
                db,
                message.CompanyId,
                "receipt.rejected",
                $"receipt.rejected:{receipt.Id}",
                new
                {
                    receiptId = receipt.Id,
                    receipt.FullNumber,
                    receipt.SunatResponseCode,
                    receipt.SunatHumanMessage
                },
                DateTime.UtcNow,
                ct);
        }

        await db.SaveChangesAsync(ct);
    }

    private async Task ProcessSummaryAsync(IServiceProvider services, Guid messageId, CancellationToken ct)
    {
        var db = services.GetRequiredService<IAppDbContext>();
        var message = await db.FiscalOutboxMessages.IgnoreQueryFilters()
            .FirstOrDefaultAsync(item => item.Id == messageId, ct);
        if (message is null)
        {
            return;
        }

        var summary = await db.SunatDailySummaries.IgnoreQueryFilters()
            .FirstOrDefaultAsync(item => item.CompanyId == message.CompanyId && item.Id == message.AggregateId, ct);
        if (summary is null)
        {
            await MarkFailedAsync(services, messageId, "SUMMARY_NOT_FOUND", "No se encontro el resumen fiscal asociado al envio.", ct);
            return;
        }

        var config = await db.CompanyFiscalConfigs.IgnoreQueryFilters()
            .FirstOrDefaultAsync(item => item.CompanyId == message.CompanyId, ct);
        var profile = await db.BusinessProfiles.IgnoreQueryFilters()
            .FirstOrDefaultAsync(item => item.CompanyId == message.CompanyId, ct);
        if (config is null || profile is null
            || string.IsNullOrWhiteSpace(config.PfxBlobEncrypted)
            || string.IsNullOrWhiteSpace(config.PfxPasswordEncrypted)
            || string.IsNullOrWhiteSpace(config.SolUserEncrypted)
            || string.IsNullOrWhiteSpace(config.SolPasswordEncrypted))
        {
            await MarkFailedAsync(services, messageId, "FISCAL_CONFIG_INCOMPLETE", "Completa las credenciales SOL y el certificado PFX para enviar a SUNAT.", ct);
            return;
        }

        var receiptIds = DeserializeReceiptIds(summary.IncludedReceiptIdsJson);
        var receipts = await db.Receipts.IgnoreQueryFilters()
            .Include(item => item.Items)
            .Where(item => item.CompanyId == message.CompanyId && receiptIds.Contains(item.Id))
            .ToListAsync(ct);
        if (receipts.Count != receiptIds.Count)
        {
            await MarkFailedAsync(services, messageId, "SUMMARY_RECEIPT_MISSING", "El resumen contiene comprobantes que no pertenecen a la empresa activa.", ct);
            return;
        }

        var soapClient = services.GetRequiredService<ISunatSoapClient>();
        SunatSubmissionResult result;
        if (message.Action == "QUERY_TICKET")
        {
            if (string.IsNullOrWhiteSpace(summary.TicketNumber))
            {
                await MarkFailedAsync(services, messageId, "SUMMARY_TICKET_MISSING", "No se encontro el ticket SUNAT del resumen.", ct);
                return;
            }

            result = await soapClient.GetStatusAsync(config, message.CompanyId, summary.TicketNumber, ct);
            summary.CdrUrl = result.CdrFileName ?? summary.CdrUrl;
            if (result.ResponseCode == "98")
            {
                ScheduleRetry(message, null, result.ResponseCode, result.HumanMessage ?? "SUNAT continua procesando el resumen.");
                await db.SaveChangesAsync(ct);
                return;
            }

            if (!result.IsSuccess && SunatErrorTranslator.Translate(result.ResponseCode, result.HumanMessage).IsRetryable)
            {
                ScheduleRetry(message, null, result.ResponseCode ?? "SUNAT_RETRY", result.HumanMessage ?? "SUNAT solicito reintentar la consulta del ticket.");
                if (message.Status == OutboxStatus.FALLIDO)
                {
                    summary.TaxStatus = TaxStatus.OBSERVADO_FISCAL;
                }

                await db.SaveChangesAsync(ct);
                return;
            }

            summary.TaxStatus = result.TaxStatus;
            message.Status = result.IsSuccess ? OutboxStatus.COMPLETADO : OutboxStatus.FALLIDO;
            message.ProcessedAtUtc = DateTime.UtcNow;
            message.LastErrorCode = result.IsSuccess ? null : result.ResponseCode;
            message.LastErrorMessage = result.IsSuccess ? null : result.HumanMessage;
            if (result.IsSuccess)
            {
                foreach (var receipt in receipts)
                {
                    receipt.TaxStatus = TaxStatus.ACEPTADO_FISCAL;
                    receipt.SunatHumanMessage = summary.SummaryType == "RA"
                        ? "La comunicacion de baja fue aceptada por SUNAT."
                        : "El resumen diario fue aceptado por SUNAT.";
                    if (summary.SummaryType == "RA")
                    {
                        receipt.Status = ReceiptStatus.ANULADO;
                    }
                }
            }
            else if (!result.IsSuccess)
            {
                foreach (var receipt in receipts)
                {
                    receipt.TaxStatus = TaxStatus.OBSERVADO_FISCAL;
                    receipt.SunatHumanMessage = result.HumanMessage;
                }
            }

            await db.SaveChangesAsync(ct);
            return;
        }

        var secrets = services.GetRequiredService<ISecretProtector>();
        var pfx = Convert.FromBase64String(secrets.Unprotect("pfx-blob", config.PfxBlobEncrypted));
        var password = secrets.Unprotect("pfx-password", config.PfxPasswordEncrypted);
        using var certificate = X509CertificateLoader.LoadPkcs12(pfx, password, X509KeyStorageFlags.EphemeralKeySet);
        var document = SunatUbl21Builder.BuildSummaryXml(summary, profile, receipts);
        var signedXml = XmlDsigSigner.Sign(document.ToString(), certificate);
        var signedBytes = Encoding.UTF8.GetBytes(signedXml);
        var fileName = $"{config.Ruc}-{summary.Identifier}.xml";
        var storage = services.GetRequiredService<IFileStorageService>();
        await using (var stream = new MemoryStream(signedBytes, writable: false))
        {
            summary.XmlUrl = await storage.SavePrivateAsync(stream, message.CompanyId, "fiscal", ".xml", ct);
        }

        result = await soapClient.SendSummaryAsync(config, message.CompanyId, fileName, signedBytes, ct);
        if (result.IsSuccess)
        {
            summary.TicketNumber = result.ExternalId;
            summary.TaxStatus = TaxStatus.PENDIENTE_ENVIO;
            message.Status = OutboxStatus.COMPLETADO;
            message.ProcessedAtUtc = DateTime.UtcNow;
            db.FiscalOutboxMessages.Add(new FiscalOutboxMessage
            {
                Id = Guid.NewGuid(),
                CompanyId = message.CompanyId,
                AggregateType = "DAILY_SUMMARY",
                AggregateId = summary.Id,
                Action = "QUERY_TICKET",
                Status = OutboxStatus.PENDIENTE,
                Attempts = 0,
                MaxAttempts = message.MaxAttempts,
                NextAttemptAtUtc = DateTime.UtcNow.AddSeconds(15)
            });
        }
        else if (SunatErrorTranslator.Translate(result.ResponseCode, result.HumanMessage).IsRetryable)
        {
            ScheduleRetry(message, null, result.ResponseCode ?? "SUNAT_RETRY", result.HumanMessage ?? "SUNAT solicito reintentar el resumen.");
        }
        else
        {
            summary.TaxStatus = TaxStatus.RECHAZADO_FISCAL;
            message.Status = OutboxStatus.FALLIDO;
            message.ProcessedAtUtc = DateTime.UtcNow;
            message.LastErrorCode = result.ResponseCode;
            message.LastErrorMessage = result.HumanMessage;
        }

        await db.SaveChangesAsync(ct);
    }

    private async Task ScheduleRetryAsync(IServiceProvider services, Guid messageId, string code, string error, CancellationToken ct)
    {
        var db = services.GetRequiredService<IAppDbContext>();
        var message = await db.FiscalOutboxMessages.IgnoreQueryFilters()
            .FirstOrDefaultAsync(item => item.Id == messageId, ct);
        if (message is null)
        {
            return;
        }

        var receipt = message.AggregateType == "RECEIPT"
            ? await db.Receipts.IgnoreQueryFilters().Include(item => item.TaxLogs)
                .FirstOrDefaultAsync(item => item.CompanyId == message.CompanyId && item.Id == message.AggregateId, ct)
            : null;
        ScheduleRetry(message, receipt, code, error);
        if (receipt is not null)
        {
            receipt.TaxLogs.Add(CreateTaxLog(receipt.Id, message.Action, code, error));
        }

        await db.SaveChangesAsync(ct);
    }

    private async Task MarkFailedAsync(IServiceProvider services, Guid messageId, string code, string error, CancellationToken ct)
    {
        var db = services.GetRequiredService<IAppDbContext>();
        var message = await db.FiscalOutboxMessages.IgnoreQueryFilters()
            .FirstOrDefaultAsync(item => item.Id == messageId, ct);
        if (message is null)
        {
            return;
        }

        message.Status = OutboxStatus.FALLIDO;
        message.ProcessedAtUtc = DateTime.UtcNow;
        message.LastErrorCode = code;
        message.LastErrorMessage = error;
        if (message.AggregateType == "RECEIPT")
        {
            var receipt = await db.Receipts.IgnoreQueryFilters()
                .Include(item => item.TaxLogs)
                .FirstOrDefaultAsync(item => item.CompanyId == message.CompanyId && item.Id == message.AggregateId, ct);
            if (receipt is not null)
            {
                receipt.TaxStatus = TaxStatus.OBSERVADO_FISCAL;
                receipt.SunatResponseCode = code;
                receipt.SunatHumanMessage = error;
                receipt.NextRetryAtUtc = null;
                receipt.TaxLogs.Add(CreateTaxLog(receipt.Id, message.Action, code, error));
            }
        }
        else if (message.AggregateType == "DAILY_SUMMARY")
        {
            var summary = await db.SunatDailySummaries.IgnoreQueryFilters()
                .FirstOrDefaultAsync(item => item.CompanyId == message.CompanyId && item.Id == message.AggregateId, ct);
            if (summary is not null)
            {
                summary.TaxStatus = TaxStatus.OBSERVADO_FISCAL;
            }
        }

        await db.SaveChangesAsync(ct);
    }

    private static void ScheduleRetry(FiscalOutboxMessage message, Receipt? receipt, string code, string error)
    {
        message.Attempts++;
        message.LastErrorCode = code;
        message.LastErrorMessage = error;
        if (message.Attempts >= message.MaxAttempts)
        {
            message.Status = OutboxStatus.FALLIDO;
            message.ProcessedAtUtc = DateTime.UtcNow;
            if (receipt is not null)
            {
                receipt.TaxStatus = TaxStatus.OBSERVADO_FISCAL;
                receipt.SunatResponseCode = code;
                receipt.SunatHumanMessage = "Se agotaron los reintentos automaticos. Revisa la configuracion y reintenta el envio.";
                receipt.NextRetryAtUtc = null;
            }

            return;
        }

        var delaySeconds = Math.Min(3600, 30 * Math.Pow(2, message.Attempts - 1));
        var nextAttemptAt = DateTime.UtcNow.AddSeconds(delaySeconds);
        message.Status = OutboxStatus.PENDIENTE;
        message.NextAttemptAtUtc = nextAttemptAt;
        if (receipt is not null)
        {
            receipt.TaxStatus = TaxStatus.PENDIENTE_ENVIO;
            receipt.SunatResponseCode = code;
            receipt.SunatHumanMessage = error;
            receipt.RetryCount = message.Attempts;
            receipt.NextRetryAtUtc = nextAttemptAt;
        }
    }

    private static List<Guid> DeserializeReceiptIds(string json)
    {
        try
        {
            return JsonSerializer.Deserialize<List<Guid>>(json)
                ?? throw new InvalidDataException("La lista de comprobantes del resumen esta vacia.");
        }
        catch (JsonException exception)
        {
            throw new InvalidDataException("La lista de comprobantes del resumen tiene un formato invalido.", exception);
        }
    }

    private static ReceiptTaxLog CreateTaxLog(Guid receiptId, string action, string code, string message) =>
        new()
        {
            Id = Guid.NewGuid(),
            ReceiptId = receiptId,
            ProviderCode = "SUNAT_DIRECT",
            Action = action,
            RequestPayloadJson = JsonSerializer.Serialize(new { operation = action }),
            ResponsePayloadJson = JsonSerializer.Serialize(new { responseCode = code, message }),
            IsSuccess = false
        };
}
