using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Enums;

namespace Quotes.Application.Features.FiscalConfig;

public sealed record CreateDailySummaryRequest(DateTime ReferenceDateUtc);
public sealed record CreateVoidCommunicationRequest(IReadOnlyList<Guid> ReceiptIds, string Reason);
public sealed record SunatDailySummaryDto(
    Guid Id,
    string SummaryType,
    DateTime ReferenceDate,
    string Identifier,
    string? TicketNumber,
    TaxStatus TaxStatus,
    string? XmlUrl,
    string? CdrUrl);

public sealed class FiscalOperationsService(
    IAppDbContext db,
    ICurrentUser currentUser,
    IDateTimeProvider clock)
{
    public async Task<SunatDailySummaryDto> CreateDailySummaryAsync(CreateDailySummaryRequest request, CancellationToken ct)
    {
        var date = DateTime.SpecifyKind(request.ReferenceDateUtc.Date, DateTimeKind.Utc);
        var existing = await db.SunatDailySummaries.FirstOrDefaultAsync(
            summary => summary.SummaryType == "RC" && summary.ReferenceDate == date, ct);
        if (existing is not null)
        {
            return SunatDailySummaryDtoMapping.From(existing);
        }

        var receipts = await db.Receipts
            .Where(receipt => receipt.DocumentType == DocumentType.BOLETA
                && receipt.Status == ReceiptStatus.EMITIDO
                && receipt.IssuedAtUtc >= date
                && receipt.IssuedAtUtc < date.AddDays(1)
                && receipt.TaxStatus == TaxStatus.PENDIENTE_ENVIO)
            .Select(receipt => receipt.Id)
            .ToListAsync(ct);
        if (receipts.Count == 0)
        {
            throw AppException.BadRequest("DAILY_SUMMARY_EMPTY", "No hay boletas pendientes para la fecha indicada.");
        }

        return await CreateSummaryAsync("RC", date, receipts, ct);
    }

    public async Task<SunatDailySummaryDto> CreateVoidCommunicationAsync(
        CreateVoidCommunicationRequest request,
        CancellationToken ct)
    {
        if (request.ReceiptIds.Count == 0 || request.ReceiptIds.Any(id => id == Guid.Empty))
        {
            throw AppException.BadRequest("VOID_RECEIPTS_REQUIRED", "Selecciona al menos un comprobante valido para comunicar la baja.");
        }

        if (string.IsNullOrWhiteSpace(request.Reason) || request.Reason.Trim().Length < 5)
        {
            throw AppException.BadRequest("VOID_REASON_REQUIRED", "El motivo de baja debe tener al menos 5 caracteres.");
        }

        var ids = request.ReceiptIds.Distinct().ToArray();
        var receipts = await db.Receipts
            .Where(receipt => ids.Contains(receipt.Id)
                && receipt.Status == ReceiptStatus.EMITIDO
                && receipt.TaxStatus == TaxStatus.ACEPTADO_FISCAL)
            .ToListAsync(ct);
        if (receipts.Count != ids.Length)
        {
            throw AppException.BadRequest("VOID_RECEIPT_NOT_ELIGIBLE", "Todos los comprobantes deben estar emitidos y aceptados por SUNAT en la empresa activa.");
        }

        foreach (var receipt in receipts)
        {
            receipt.VoidReason = request.Reason.Trim();
            receipt.VoidedAtUtc = clock.UtcNow;
            receipt.VoidedByUserId = currentUser.UserId;
        }

        return await CreateSummaryAsync(
            "RA",
            DateTime.SpecifyKind(clock.UtcNow.Date, DateTimeKind.Utc),
            ids,
            ct);
    }

    private async Task<SunatDailySummaryDto> CreateSummaryAsync(
        string type,
        DateTime date,
        IReadOnlyCollection<Guid> receiptIds,
        CancellationToken ct)
    {
        var companyId = currentUser.CompanyId
            ?? throw AppException.Unauthorized("COMPANY_REQUIRED", "No se pudo identificar la empresa activa.");
        var ownsTransaction = db.Database.CurrentTransaction is null;
        await using var transaction = ownsTransaction ? await db.Database.BeginTransactionAsync(ct) : null;
        var correlative = await db.SunatDailySummaries
            .Where(summary => summary.SummaryType == type && summary.ReferenceDate == date)
            .Select(summary => (int?)summary.Correlative)
            .MaxAsync(ct) ?? 0;
        correlative++;
        var summary = new SunatDailySummary
        {
            Id = EntityBase.NewId(),
            CompanyId = companyId,
            SummaryType = type,
            ReferenceDate = date,
            Correlative = correlative,
            Identifier = $"{type}-{date:yyyyMMdd}-{correlative:000}",
            TaxStatus = TaxStatus.PENDIENTE_ENVIO,
            IncludedReceiptIdsJson = JsonSerializer.Serialize(receiptIds)
        };
        db.SunatDailySummaries.Add(summary);
        db.FiscalOutboxMessages.Add(new FiscalOutboxMessage
        {
            Id = EntityBase.NewId(),
            CompanyId = companyId,
            AggregateType = "DAILY_SUMMARY",
            AggregateId = summary.Id,
            Action = type == "RC" ? "SUBMIT_SUMMARY" : "VOID_COMMUNICATION",
            Status = OutboxStatus.PENDIENTE,
            Attempts = 0,
            MaxAttempts = 8,
            NextAttemptAtUtc = clock.UtcNow
        });

        foreach (var id in receiptIds)
        {
            var existing = await db.FiscalOutboxMessages
                .FirstOrDefaultAsync(message => message.AggregateType == "RECEIPT"
                    && message.AggregateId == id
                    && message.Status == OutboxStatus.PENDIENTE, ct);
            if (existing is not null)
            {
                existing.Status = OutboxStatus.COMPLETADO;
                existing.ProcessedAtUtc = clock.UtcNow;
            }
        }

        await db.SaveChangesAsync(ct);
        if (transaction is not null)
        {
            await transaction.CommitAsync(ct);
        }

        return SunatDailySummaryDtoMapping.From(summary);
    }
}

internal static class SunatDailySummaryDtoMapping
{
    public static SunatDailySummaryDto From(SunatDailySummary summary) =>
        new(summary.Id, summary.SummaryType, summary.ReferenceDate, summary.Identifier,
            summary.TicketNumber, summary.TaxStatus, summary.XmlUrl, summary.CdrUrl);
}
