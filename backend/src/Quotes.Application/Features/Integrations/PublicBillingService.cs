using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Application.Features.Receipts;
using Quotes.Domain.Common;
using Quotes.Domain.Enums;
using Quotes.Domain.Services.Validation;

namespace Quotes.Application.Features.Integrations;

public sealed record PublicBillingClient(string DocumentType, string? DocumentNumber, string Name);

public sealed record PublicBillingItem(
    string Description,
    string UnitCode,
    decimal Quantity,
    decimal UnitPrice,
    string TaxAffectation);

public sealed record PublicBillingPayment(
    string Condition,
    string? Method,
    decimal? PaidAmount,
    DateTime? DueDateUtc);

public sealed record PublicReceiptEmitRequest(
    string DocumentType,
    string? Series,
    string? Currency,
    PublicBillingClient? Client,
    IReadOnlyList<PublicBillingItem>? Items,
    PublicBillingPayment? Payment,
    Guid? ReferenceReceiptId = null,
    string? CreditNoteReasonCode = null,
    string? CreditNoteReasonDescription = null,
    long? PartialAmountMinor = null);

public sealed record PublicReceiptStatusDto(
    Guid Id,
    string DocumentType,
    string? FullNumber,
    string LocalReceiptCode,
    string TaxStatus,
    string? SunatResponseCode,
    string? SunatHumanMessage,
    long TotalAmountMinor,
    string CurrencyIso,
    DateTime IssuedAtUtc);

public sealed class PublicBillingService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _currentUser;
    private readonly IDateTimeProvider _clock;
    private readonly ReceiptsService _receipts;

    public PublicBillingService(
        IAppDbContext db,
        ICurrentUser currentUser,
        IDateTimeProvider clock,
        ReceiptsService receipts)
    {
        _db = db;
        _currentUser = currentUser;
        _clock = clock;
        _receipts = receipts;
    }

    public async Task<PublicReceiptStatusDto> EmitAsync(
        PublicReceiptEmitRequest request,
        string? idempotencyKey,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(idempotencyKey))
        {
            throw AppException.BadRequest("IDEMPOTENCY_KEY_REQUIRED", "Envía el encabezado Idempotency-Key para emitir el comprobante.");
        }

        var documentType = ParseEnum<DocumentType>(request.DocumentType, "INVALID_DOCUMENT_TYPE");
        Guid? seriesId = null;
        if (!string.IsNullOrWhiteSpace(request.Series))
        {
            var seriesCode = request.Series.Trim().ToUpperInvariant();
            seriesId = await _db.DocumentSeries.AsNoTracking()
                .Where(series => series.DocumentType == documentType && series.SeriesCode == seriesCode && series.IsActive)
                .Select(series => (Guid?)series.Id)
                .FirstOrDefaultAsync(ct)
                ?? throw AppException.BadRequest("DOCUMENT_SERIES_NOT_FOUND", "La serie indicada no está activa para el tipo de comprobante.");
        }

        if (documentType == DocumentType.NOTA_CREDITO)
        {
            if (!request.ReferenceReceiptId.HasValue)
            {
                throw AppException.BadRequest("CREDIT_NOTE_REFERENCE_REQUIRED", "La Nota de Crédito requiere el comprobante de referencia.");
            }

            var creditNote = await _receipts.IssueCreditNoteAsync(
                request.ReferenceReceiptId.Value,
                null,
                new IssueCreditNoteRequest(
                    seriesId,
                    request.CreditNoteReasonCode ?? string.Empty,
                    request.CreditNoteReasonDescription ?? string.Empty,
                    false,
                    null,
                    null,
                    request.PartialAmountMinor),
                ct,
                idempotencyKey);
            return ToStatus(creditNote);
        }

        if (documentType is not (DocumentType.BOLETA or DocumentType.FACTURA))
        {
            throw AppException.BadRequest("PUBLIC_DOCUMENT_TYPE_UNSUPPORTED", "La API pública admite boletas, facturas y notas de crédito.");
        }

        var client = request.Client
                     ?? throw AppException.BadRequest("CLIENT_REQUIRED", "Completa los datos del cliente.");
        if (string.IsNullOrWhiteSpace(client.Name))
        {
            throw AppException.BadRequest("CLIENT_NAME_REQUIRED", "El nombre del cliente es obligatorio.");
        }

        var profile = await _db.BusinessProfiles.AsNoTracking().FirstOrDefaultAsync(ct)
                      ?? throw AppException.BadRequest("BUSINESS_PROFILE_REQUIRED", "Configura el perfil de negocio antes de emitir comprobantes.");
        var currency = string.IsNullOrWhiteSpace(request.Currency)
            ? profile.CurrencyIso
            : request.Currency.Trim().ToUpperInvariant();
        if (!CurrencyCatalog.IsSupported(currency))
        {
            throw AppException.BadRequest("CURRENCY_UNSUPPORTED", "La moneda indicada no está soportada.");
        }

        var items = request.Items;
        if (items is null || items.Count == 0)
        {
            throw AppException.BadRequest("RECEIPT_EMPTY_ITEMS", "El comprobante debe incluir al menos un detalle.");
        }

        var itemInputs = items.Select(item =>
        {
            if (string.IsNullOrWhiteSpace(item.Description) ||
                string.IsNullOrWhiteSpace(item.UnitCode) ||
                item.Quantity <= 0 ||
                item.UnitPrice <= 0)
            {
                throw AppException.BadRequest("INVALID_RECEIPT_ITEM", "Cada detalle requiere descripción, unidad, cantidad y precio mayores a cero.");
            }

            return new ReceiptItemInput(
                null,
                null,
                item.Description.Trim(),
                item.UnitCode.Trim(),
                item.Quantity,
                ToMinor(item.UnitPrice, currency),
                DiscountType.NONE,
                0,
                0,
                ParseEnum<TaxAffectation>(item.TaxAffectation, "INVALID_TAX_AFFECTATION"));
        }).ToArray();

        var payment = request.Payment
                      ?? throw AppException.BadRequest("PAYMENT_REQUIRED", "Completa la condición de pago.");
        var condition = ParseEnum<PaymentCondition>(payment.Condition, "INVALID_PAYMENT_CONDITION");
        var payments = Array.Empty<ReceiptPaymentInput>();
        if (condition == PaymentCondition.CONTADO)
        {
            if (!payment.PaidAmount.HasValue || payment.PaidAmount.Value <= 0 || string.IsNullOrWhiteSpace(payment.Method))
            {
                throw AppException.BadRequest("PAYMENT_REQUIRED", "Para ventas al contado indica el medio y monto pagado.");
            }

            var method = ParseEnum<PaymentMethod>(payment.Method, "INVALID_PAYMENT_METHOD");
            var account = await _db.FinancialAccounts.AsNoTracking()
                .Where(item => item.IsActive && item.CurrencyIso == currency)
                .OrderBy(item => item.DisplayOrder)
                .ThenBy(item => item.Name)
                .FirstOrDefaultAsync(ct)
                ?? throw AppException.BadRequest("FINANCIAL_ACCOUNT_REQUIRED", "No hay una cuenta activa para recibir pagos en la moneda indicada.");
            Guid? sessionId = null;
            if (account.RequiresCashSession)
            {
                sessionId = await _db.CashSessions.AsNoTracking()
                    .Where(session => session.FinancialAccountId == account.Id &&
                                      (session.Status == CashSessionStatus.ABIERTA || session.Status == CashSessionStatus.EN_ARQUEO))
                    .OrderByDescending(session => session.OpenedAtUtc)
                    .Select(session => (Guid?)session.Id)
                    .FirstOrDefaultAsync(ct)
                    ?? throw AppException.BadRequest("CASH_SESSION_REQUIRED", "Abre una sesión de caja antes de recibir pagos para esta empresa.");
            }

            var paidAmountMinor = ToMinor(payment.PaidAmount.Value, currency);
            payments =
            [
                new ReceiptPaymentInput(account.Id, sessionId, method, paidAmountMinor, paidAmountMinor, null)
            ];
        }

        var receipt = await _receipts.EmitAsync(
            null,
            new EmitReceiptRequest(
                seriesId,
                documentType,
                null,
                null,
                null,
                ParseEnum<ClientDocumentType>(client.DocumentType, "INVALID_CLIENT_DOCUMENT_TYPE"),
                client.DocumentNumber,
                client.Name,
                null,
                _clock.UtcNow,
                condition == PaymentCondition.CREDITO ? payment.DueDateUtc : null,
                currency,
                null,
                null,
                condition,
                false,
                null,
                false,
                itemInputs,
                payments),
            ct,
            idempotencyKey);
        return ToStatus(receipt);
    }

    public async Task<PublicReceiptStatusDto> GetAsync(Guid id, CancellationToken ct)
    {
        var companyId = _currentUser.CompanyId
                        ?? throw AppException.Unauthorized("TENANT_REQUIRED", "No se pudo identificar la empresa.");
        var receipt = await _db.Receipts.AsNoTracking()
            .FirstOrDefaultAsync(item => item.CompanyId == companyId && item.Id == id, ct)
            ?? throw AppException.NotFound("No se encontró el comprobante solicitado.");
        return new PublicReceiptStatusDto(
            receipt.Id,
            receipt.DocumentType.ToString(),
            receipt.FullNumber,
            receipt.LocalReceiptCode,
            receipt.TaxStatus.ToString(),
            receipt.SunatResponseCode,
            receipt.SunatHumanMessage,
            receipt.TotalAmountMinor,
            receipt.CurrencyIso,
            receipt.IssuedAtUtc);
    }

    private static PublicReceiptStatusDto ToStatus(ReceiptDto receipt) =>
        new(
            receipt.Id,
            receipt.DocumentType.ToString(),
            receipt.FullNumber,
            receipt.LocalReceiptCode,
            receipt.TaxStatus.ToString(),
            receipt.SunatResponseCode,
            receipt.SunatHumanMessage,
            receipt.TotalAmountMinor,
            receipt.CurrencyIso,
            receipt.IssuedAtUtc);

    private static long ToMinor(decimal amount, string currencyIso)
    {
        var factor = (decimal)Math.Pow(10, CurrencyCatalog.GetDecimals(currencyIso));
        try
        {
            return checked((long)Math.Round(amount * factor, 0, MidpointRounding.AwayFromZero));
        }
        catch (OverflowException)
        {
            throw AppException.BadRequest("AMOUNT_OUT_OF_RANGE", "El importe supera el límite permitido.");
        }
    }

    private static TEnum ParseEnum<TEnum>(string? value, string errorCode)
        where TEnum : struct, Enum =>
        Enum.TryParse<TEnum>(value, true, out var parsed) && Enum.IsDefined(parsed)
            ? parsed
            : throw AppException.BadRequest(errorCode, $"El valor '{value}' no es válido.");
}
