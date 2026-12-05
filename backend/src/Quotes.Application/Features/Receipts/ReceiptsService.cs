using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Application.Features.Integrations;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Entities.CashFlow;
using Quotes.Domain.Entities.Settings;
using Quotes.Domain.Enums;
using Quotes.Domain.Services.Billing;
using Quotes.Domain.Services.Financial;
using Quotes.Domain.Services.Validation;

namespace Quotes.Application.Features.Receipts;

public sealed record ReceiptItemInput(
    Guid? ProductId,
    Guid? QuoteItemId,
    string Description,
    string Unit,
    decimal Quantity,
    long UnitPriceMinor,
    DiscountType DiscountType,
    int DiscountBps,
    long DiscountFixedMinor,
    TaxAffectation TaxAffectation);

public sealed record ReceiptPaymentInput(
    Guid FinancialAccountId,
    Guid? CashSessionId,
    PaymentMethod PaymentMethod,
    long AmountMinor,
    long TenderedAmountMinor,
    string? ReferenceNumber);

public sealed record EmitReceiptRequest(
    Guid? DocumentSeriesId,
    DocumentType DocumentType,
    string? LocalReceiptCode,
    Guid? QuoteId,
    Guid? ClientId,
    ClientDocumentType ClientDocumentType,
    string? ClientDocumentNumber,
    string ClientName,
    string? ClientAddress,
    DateTime? IssuedAtUtc,
    DateTime? DueDateUtc,
    string? CurrencyIso,
    TaxMode? TaxMode,
    int? TaxRateBps,
    PaymentCondition PaymentCondition,
    bool AllowOverInvoicingWithReason,
    string? OverInvoicingReason,
    bool IsDemo,
    IReadOnlyList<ReceiptItemInput> Items,
    IReadOnlyList<ReceiptPaymentInput> Payments);

public sealed record IssueCreditNoteRequest(
    Guid? DocumentSeriesId,
    string CreditNoteReasonCode,
    string CreditNoteReasonDescription,
    bool RefundCashNow,
    Guid? RefundAccountId,
    Guid? RefundCashSessionId,
    long? PartialAmountMinor);

public sealed record VoidReceiptRequest(string VoidReason);

public sealed record ReceiptItemDto(Guid Id, Guid? ProductId, Guid? QuoteItemId, int LineOrder, string Description,
    string Unit, decimal Quantity, long UnitPriceMinor, long DiscountMinor, TaxAffectation TaxAffectation,
    long TaxAmountMinor, long LineTotalMinor);

public sealed record ReceiptPaymentDto(Guid Id, Guid FinancialAccountId, Guid? CashMovementId, PaymentMethod PaymentMethod,
    long AmountMinor, long TenderedAmountMinor, long ChangeAmountMinor, string? ReferenceNumber, DateTime PaidAtUtc);

public sealed record ReceiptDto(
    Guid Id,
    Guid DocumentSeriesId,
    DocumentType DocumentType,
    string SeriesCode,
    long? Correlative,
    string? FullNumber,
    string LocalReceiptCode,
    Guid? QuoteId,
    Guid? ClientId,
    ClientDocumentType ClientDocumentType,
    string? ClientDocumentNumber,
    string ClientName,
    string? ClientAddress,
    DateTime IssuedAtUtc,
    DateTime? DueDateUtc,
    string CurrencyIso,
    int CurrencyDecimals,
    TaxMode TaxMode,
    int TaxRateBps,
    long TaxableAmountMinor,
    long ExemptAmountMinor,
    long UnaffectedAmountMinor,
    long DiscountTotalMinor,
    long TaxAmountMinor,
    long TotalAmountMinor,
    string AmountInWords,
    PaymentCondition PaymentCondition,
    ReceiptStatus Status,
    Guid? ReferenceReceiptId,
    string? CreditNoteReasonCode,
    string? CreditNoteReasonDescription,
    string? VoidReason,
    DateTime? VoidedAtUtc,
    TaxStatus TaxStatus,
    string? SunatResponseCode,
    string? SunatHumanMessage,
    string? ExternalTaxId,
    string? XmlUrl,
    string? CdrUrl,
    string? HashCode,
    string? QrPayload,
    string? SnapshotJson,
    Guid IssuedByUserId,
    bool IsDemo,
    IReadOnlyList<ReceiptItemDto> Items,
    IReadOnlyList<ReceiptPaymentDto> Payments,
    int Version,
    DateTime UpdatedAtUtc,
    DateTime? DeletedAtUtc)
{
    public static ReceiptDto From(Receipt r) => new(
        r.Id, r.DocumentSeriesId, r.DocumentType, r.SeriesCode, r.Correlative, r.FullNumber, r.LocalReceiptCode,
        r.QuoteId, r.ClientId, r.ClientDocumentType, r.ClientDocumentNumber, r.ClientName, r.ClientAddress,
        r.IssuedAtUtc, r.DueDateUtc, r.CurrencyIso, r.CurrencyDecimals, r.TaxMode, r.TaxRateBps,
        r.TaxableAmountMinor, r.ExemptAmountMinor, r.UnaffectedAmountMinor, r.DiscountTotalMinor, r.TaxAmountMinor,
        r.TotalAmountMinor, r.AmountInWords, r.PaymentCondition, r.Status, r.ReferenceReceiptId,
        r.CreditNoteReasonCode, r.CreditNoteReasonDescription, r.VoidReason, r.VoidedAtUtc, r.TaxStatus,
        r.SunatResponseCode, r.SunatHumanMessage, r.ExternalTaxId, r.XmlUrl, r.CdrUrl,
        r.HashCode, r.QrPayload, r.SnapshotJson, r.IssuedByUserId, r.IsDemo,
        r.Items.OrderBy(i => i.LineOrder).Select(i => new ReceiptItemDto(i.Id, i.ProductId, i.QuoteItemId, i.LineOrder, i.Description, i.Unit, i.Quantity, i.UnitPriceMinor, i.DiscountMinor, i.TaxAffectation, i.TaxAmountMinor, i.LineTotalMinor)).ToList(),
        r.Payments.Select(p => new ReceiptPaymentDto(p.Id, p.FinancialAccountId, p.CashMovementId, p.PaymentMethod, p.AmountMinor, p.TenderedAmountMinor, p.ChangeAmountMinor, p.ReferenceNumber, p.PaidAtUtc)).ToList(),
        r.Version, r.UpdatedAtUtc, r.DeletedAtUtc);
}

public sealed class ReceiptsService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _currentUser;
    private readonly IDateTimeProvider _clock;
    private readonly ISqlSeriesGenerator _seriesGenerator;
    private readonly IFileStorageService _fileStorage;

    public ReceiptsService(
        IAppDbContext db,
        ICurrentUser currentUser,
        IDateTimeProvider clock,
        ISqlSeriesGenerator seriesGenerator,
        IFileStorageService fileStorage)
    {
        _db = db;
        _currentUser = currentUser;
        _clock = clock;
        _seriesGenerator = seriesGenerator;
        _fileStorage = fileStorage;
    }

    private Guid CompanyId =>
        _currentUser.CompanyId ?? throw AppException.Unauthorized("TENANT_REQUIRED", "No se pudo identificar la empresa.");

    private Guid UserId =>
        _currentUser.UserId ?? throw AppException.Unauthorized("USER_REQUIRED", "No se pudo identificar el usuario.");

    private UserRole Role => _currentUser.Role ?? UserRole.Lectura;

    public async Task<PagedResult<ReceiptDto>> ListAsync(DocumentType? type, ReceiptStatus? status, string? search, int page, int pageSize, CancellationToken ct)
    {
        page = Math.Max(page, 1);
        pageSize = Math.Clamp(pageSize, 1, 200);
        IQueryable<Receipt> q = _db.Receipts.AsNoTracking().Include(r => r.Items).Include(r => r.Payments);

        if (type.HasValue) q = q.Where(r => r.DocumentType == type.Value);
        if (status.HasValue) q = q.Where(r => r.Status == status.Value);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            q = q.Where(r => r.ClientName.Contains(term) || r.LocalReceiptCode.Contains(term)
                             || (r.FullNumber != null && r.FullNumber.Contains(term)));
        }

        var total = await q.CountAsync(ct);
        var rows = await q.OrderByDescending(r => r.IssuedAtUtc).ThenBy(r => r.Id)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return new PagedResult<ReceiptDto>(rows.Select(ReceiptDto.From).ToList(), page, pageSize, total);
    }

    public async Task<ReceiptDto> GetAsync(Guid id, CancellationToken ct)
    {
        var r = await _db.Receipts.AsNoTracking().Include(x => x.Items).Include(x => x.Payments)
                    .FirstOrDefaultAsync(x => x.Id == id, ct)
                ?? throw AppException.NotFound("No se encontro el comprobante solicitado.");
        return ReceiptDto.From(r);
    }

    public async Task<ReceiptDto> EmitAsync(
        Guid? receiptId,
        EmitReceiptRequest r,
        CancellationToken ct,
        string? idempotencyKey = null,
        Guid? companyIdOverride = null,
        Guid? userIdOverride = null)
    {
        var companyId = companyIdOverride ?? CompanyId;
        var userId = userIdOverride ?? UserId;
        idempotencyKey = NormalizeIdempotencyKey(idempotencyKey);
        var existingReceipt = companyIdOverride.HasValue && idempotencyKey is not null
            ? await _db.Receipts.IgnoreQueryFilters().Include(item => item.Items).Include(item => item.Payments)
                .FirstOrDefaultAsync(item =>
                    item.CompanyId == companyId &&
                    item.DeletedAtUtc == null &&
                    item.IdempotencyKey == idempotencyKey, ct)
            : await FindByIdempotencyKeyAsync(idempotencyKey, ct);
        if (existingReceipt is not null)
        {
            return ReceiptDto.From(existingReceipt);
        }

        if (r.DocumentType == DocumentType.NOTA_CREDITO)
            throw AppException.BadRequest("USE_CREDIT_NOTE_ENDPOINT", "Las Notas de Credito deben emitirse mediante la accion dedicada.");
        if (r.Items.Count == 0)
            throw AppException.BadRequest("RECEIPT_EMPTY_ITEMS", "El comprobante debe incluir al menos un item.");
        if (string.IsNullOrWhiteSpace(r.ClientName))
            throw AppException.BadRequest("CLIENT_NAME_REQUIRED", "El nombre del cliente es obligatorio.");

        var profileQuery = _db.BusinessProfiles.AsNoTracking();
        if (companyIdOverride.HasValue)
        {
            profileQuery = profileQuery.IgnoreQueryFilters().Where(item => item.CompanyId == companyId);
        }

        var profile = await profileQuery.FirstOrDefaultAsync(ct)
                      ?? throw AppException.BadRequest("BUSINESS_PROFILE_REQUIRED", "Configura el perfil de negocio antes de emitir comprobantes.");

        var currencyIso = string.IsNullOrWhiteSpace(r.CurrencyIso) ? profile.CurrencyIso : r.CurrencyIso.Trim();
        var taxMode = r.TaxMode ?? profile.TaxMode;
        var taxRateBps = r.TaxRateBps ?? profile.TaxRateBps;
        var issuedAt = r.IssuedAtUtc ?? _clock.UtcNow;

        var calcLines = r.Items.Select(item => new LineCalculationInput(
            EntityBase.NewId(),
            item.Quantity,
            false,
            0,
            RoundingMode.NONE,
            null,
            null,
            item.UnitPriceMinor,
            item.DiscountType,
            item.DiscountBps,
            item.DiscountFixedMinor,
            item.TaxAffectation,
            true,
            true)).ToList();

        var totals = FinancialCalculator.Calculate(new QuoteCalculationInput(
            calcLines, DiscountType.NONE, 0, 0, taxMode, taxRateBps));

        if (totals.TotalFinalMinor <= 0)
            throw AppException.BadRequest("INVALID_RECEIPT_TOTAL", "El monto total del comprobante debe ser mayor a cero.");

        // Validaciones fiscales exactas
        ValidateFiscalDocument(r, profile, totals.TotalFinalMinor);

        // Regla anti sobre-facturacion contra presupuesto
        if (r.QuoteId.HasValue)
        {
            var quote = await _db.Quotes.AsNoTracking().FirstOrDefaultAsync(q => q.Id == r.QuoteId.Value, ct)
                        ?? throw AppException.NotFound("No se encontro el presupuesto vinculado.");

            var prevIssued = await _db.Receipts.AsNoTracking()
                .Where(x => x.QuoteId == quote.Id &&
                            (x.Status == ReceiptStatus.EMITIDO || x.Status == ReceiptStatus.ANULADO_POR_NC))
                .Select(x => new { x.DocumentType, x.TotalAmountMinor })
                .ToListAsync(ct);

            var netInvoiced = prevIssued.Where(x => x.DocumentType is DocumentType.BOLETA or DocumentType.FACTURA or DocumentType.NOTA_VENTA).Sum(x => x.TotalAmountMinor)
                              - prevIssued.Where(x => x.DocumentType == DocumentType.NOTA_CREDITO).Sum(x => x.TotalAmountMinor);

            if (netInvoiced + totals.TotalFinalMinor > quote.TotalFinalMinor)
            {
                if (!r.AllowOverInvoicingWithReason || Role != UserRole.Admin || string.IsNullOrWhiteSpace(r.OverInvoicingReason))
                {
                    throw AppException.BadRequest("QUOTE_OVER_INVOICING_FORBIDDEN",
                        "El monto acumulado facturado supera el total del presupuesto.");
                }
            }
        }
        else if (r.DocumentType == DocumentType.RECIBO_ADELANTO)
        {
            throw AppException.BadRequest("QUOTE_REQUIRED_FOR_ADVANCE", "El Recibo de Adelanto requiere un presupuesto vinculado.");
        }

        // Validacion de condicion de pago CONTADO vs CREDITO
        if (r.PaymentCondition == PaymentCondition.CONTADO)
        {
            if (r.Payments.Count == 0 || r.Payments.Sum(p => p.AmountMinor) != totals.TotalFinalMinor)
            {
                throw AppException.BadRequest("PAYMENT_TOTAL_MISMATCH",
                    "En ventas al contado, la suma de los pagos debe igualar exactamente el total del comprobante.");
            }
            foreach (var p in r.Payments)
            {
                if (p.AmountMinor <= 0)
                    throw AppException.BadRequest("INVALID_PAYMENT_AMOUNT", "Cada pago debe ser mayor a cero.");
                if (p.PaymentMethod == PaymentMethod.EFECTIVO && p.TenderedAmountMinor < p.AmountMinor)
                    throw AppException.BadRequest("INSUFFICIENT_TENDERED_AMOUNT", "El efectivo entregado no puede ser menor al monto cobrado.");
            }
        }
        else
        {
            if (!r.DueDateUtc.HasValue || r.DueDateUtc.Value <= issuedAt)
                throw AppException.BadRequest("CREDIT_DUE_DATE_REQUIRED", "Las ventas a credito requieren una fecha de vencimiento posterior a la emision.");
        }

        var ownsTx = _db.Database.CurrentTransaction is null;
        await using var tx = ownsTx ? await _db.Database.BeginTransactionAsync(ct) : null;

        var series = await _seriesGenerator.NextCorrelativeAsync(companyId, r.DocumentType, r.DocumentSeriesId, ct);
        var id = receiptId is { } rid && rid != Guid.Empty ? rid : EntityBase.NewId();
        var localCode = string.IsNullOrWhiteSpace(r.LocalReceiptCode)
            ? $"PEND-{series.SeriesCode}-{id.ToString("N")[..4].ToUpperInvariant()}"
            : r.LocalReceiptCode.Trim().ToUpperInvariant();

        var amountInWords = AmountToWordsService.Convert(totals.TotalFinalMinor, currencyIso);
        var fiscalConfigQuery = _db.CompanyFiscalConfigs.AsQueryable();
        if (companyIdOverride.HasValue)
        {
            fiscalConfigQuery = fiscalConfigQuery.IgnoreQueryFilters().Where(item => item.CompanyId == companyId);
        }

        var fiscalConfig = await fiscalConfigQuery.FirstOrDefaultAsync(ct);
        var requiresSunat = RequiresSunat(r.DocumentType);
        var receipt = new Receipt
        {
            Id = id,
            CompanyId = companyId,
            DocumentSeriesId = series.DocumentSeriesId,
            DocumentType = r.DocumentType,
            SeriesCode = series.SeriesCode,
            Correlative = series.Correlative,
            FullNumber = series.FullNumber,
            LocalReceiptCode = localCode,
            QuoteId = r.QuoteId,
            ClientId = r.ClientId,
            ClientDocumentType = r.ClientDocumentType,
            ClientDocumentNumber = string.IsNullOrWhiteSpace(r.ClientDocumentNumber) ? null : r.ClientDocumentNumber.Trim(),
            ClientName = r.ClientName.Trim(),
            ClientAddress = string.IsNullOrWhiteSpace(r.ClientAddress) ? null : r.ClientAddress.Trim(),
            IssuedAtUtc = issuedAt,
            DueDateUtc = r.DueDateUtc,
            CurrencyIso = currencyIso,
            CurrencyDecimals = CurrencyCatalog.GetDecimals(currencyIso),
            TaxMode = taxMode,
            TaxRateBps = taxRateBps,
            TaxableAmountMinor = totals.TaxableBaseMinor,
            ExemptAmountMinor = totals.ExemptNetMinor,
            UnaffectedAmountMinor = totals.UnaffectedNetMinor,
            DiscountTotalMinor = totals.LineDiscountTotalMinor,
            TaxAmountMinor = totals.TaxAmountMinor,
            TotalAmountMinor = totals.TotalFinalMinor,
            AmountInWords = amountInWords,
            PaymentCondition = r.PaymentCondition,
            Status = ReceiptStatus.EMITIDO,
            TaxStatus = requiresSunat ? TaxStatus.PENDIENTE_ENVIO : TaxStatus.NO_APLICA,
            IdempotencyKey = idempotencyKey,
            SunatEnvironment = fiscalConfig?.Environment ?? SunatEnvironment.BETA,
            IssuedByUserId = userId,
            IsDemo = r.IsDemo
        };

        for (var idx = 0; idx < r.Items.Count; idx++)
        {
            var src = r.Items[idx];
            var calc = totals.Lines[idx];
            long itemTax = 0;
            if (src.TaxAffectation == TaxAffectation.GRAVADO && taxMode == TaxMode.IMPUESTO_ANADIDO)
                itemTax = (long)Math.Round(calc.LineNetMinor * (taxRateBps / 10000m), 0, MidpointRounding.AwayFromZero);
            else if (src.TaxAffectation == TaxAffectation.GRAVADO && taxMode == TaxMode.IMPUESTO_INCLUIDO)
            {
                var basePart = (long)Math.Round(calc.LineNetMinor * 10000m / (10000m + taxRateBps), 0, MidpointRounding.AwayFromZero);
                itemTax = calc.LineNetMinor - basePart;
            }

            receipt.Items.Add(new ReceiptItem
            {
                Id = EntityBase.NewId(),
                ReceiptId = receipt.Id,
                ProductId = src.ProductId,
                QuoteItemId = src.QuoteItemId,
                LineOrder = idx + 1,
                Description = src.Description.Trim(),
                Unit = src.Unit.Trim(),
                Quantity = src.Quantity,
                UnitPriceMinor = src.UnitPriceMinor,
                DiscountMinor = calc.LineDiscountMinor,
                TaxAffectation = src.TaxAffectation,
                TaxAffectationSunatCode = src.TaxAffectation switch
                {
                    TaxAffectation.GRAVADO => "10",
                    TaxAffectation.EXONERADO => "20",
                    TaxAffectation.INAFECTO => "30",
                    _ => throw new ArgumentOutOfRangeException(nameof(src.TaxAffectation))
                },
                TaxAmountMinor = itemTax,
                LineTotalMinor = taxMode == TaxMode.IMPUESTO_ANADIDO ? calc.LineNetMinor + itemTax : calc.LineNetMinor
            });
        }

        ApplyQrPayload(receipt, profile);

        if (r.PaymentCondition == PaymentCondition.CONTADO)
        {
            var incomeCategoryQuery = _db.CashCategories.AsNoTracking();
            if (companyIdOverride.HasValue)
            {
                incomeCategoryQuery = incomeCategoryQuery.IgnoreQueryFilters().Where(item => item.CompanyId == companyId);
            }

            var incomeCat = await incomeCategoryQuery
                .Where(c => c.MovementType == CashMovementType.INGRESO)
                .OrderBy(c => c.Name)
                .FirstOrDefaultAsync(ct)
                ?? throw AppException.BadRequest("CASH_CATEGORY_REQUIRED", "No existen categorias de ingreso configuradas.");

            foreach (var p in r.Payments)
            {
                var accountQuery = _db.FinancialAccounts.AsQueryable();
                if (companyIdOverride.HasValue)
                {
                    accountQuery = accountQuery.IgnoreQueryFilters().Where(item => item.CompanyId == companyId);
                }

                var account = await accountQuery.FirstOrDefaultAsync(a => a.Id == p.FinancialAccountId && a.IsActive, ct)
                              ?? throw AppException.NotFound("No se encontro la cuenta financiera de cobro.");
                if (account.CurrencyIso != currencyIso)
                    throw AppException.BadRequest("PAYMENT_CURRENCY_MISMATCH", $"La cuenta '{account.Name}' opera en {account.CurrencyIso}, no en {currencyIso}.");

                Guid? validSessionId = p.CashSessionId;
                if (account.RequiresCashSession)
                {
                    if (!validSessionId.HasValue || validSessionId.Value == Guid.Empty)
                        throw AppException.BadRequest("CASH_SESSION_REQUIRED", $"La cuenta '{account.Name}' requiere una sesion de caja abierta.");
                    var sessionQuery = _db.CashSessions.AsNoTracking();
                    if (companyIdOverride.HasValue)
                    {
                        sessionQuery = sessionQuery.IgnoreQueryFilters().Where(item => item.CompanyId == companyId);
                    }

                    var session = await sessionQuery.FirstOrDefaultAsync(s => s.Id == validSessionId.Value && s.FinancialAccountId == account.Id, ct)
                                  ?? throw AppException.NotFound("La sesion de caja indicada no existe.");
                    if (session.Status == CashSessionStatus.CERRADA)
                        throw AppException.Conflict("CASH_SESSION_CLOSED", "La sesion de caja indicada ya fue cerrada.");
                }

                var mov = new CashMovement
                {
                    Id = EntityBase.NewId(),
                    CompanyId = companyId,
                    FinancialAccountId = account.Id,
                    CashSessionId = validSessionId,
                    CategoryId = incomeCat.Id,
                    MovementType = CashMovementType.INGRESO,
                    PaymentMethod = p.PaymentMethod,
                    AmountMinor = p.AmountMinor,
                    CurrencyIso = account.CurrencyIso,
                    OccurredAtUtc = issuedAt,
                    Description = $"Cobro {receipt.FullNumber} ({receipt.ClientName})",
                    ReferenceNumber = p.ReferenceNumber,
                    QuoteId = receipt.QuoteId,
                    ReceiptId = receipt.Id,
                    ClientId = receipt.ClientId,
                    Status = CashMovementStatus.CONFIRMADO,
                    CreatedByUserId = userId,
                    IsDemo = r.IsDemo
                };
                _db.CashMovements.Add(mov);

                var change = p.PaymentMethod == PaymentMethod.EFECTIVO ? p.TenderedAmountMinor - p.AmountMinor : 0;
                receipt.Payments.Add(new ReceiptPayment
                {
                    Id = EntityBase.NewId(),
                    ReceiptId = receipt.Id,
                    FinancialAccountId = account.Id,
                    CashMovementId = mov.Id,
                    PaymentMethod = p.PaymentMethod,
                    AmountMinor = p.AmountMinor,
                    TenderedAmountMinor = p.TenderedAmountMinor > 0 ? p.TenderedAmountMinor : p.AmountMinor,
                    ChangeAmountMinor = change,
                    ReferenceNumber = p.ReferenceNumber,
                    PaidAtUtc = issuedAt
                });
            }
        }

        receipt.SnapshotJson = BuildReceiptSnapshotJson(receipt, profile, null);
        receipt.TaxLogs.Add(new ReceiptTaxLog
        {
            Id = EntityBase.NewId(),
            ReceiptId = receipt.Id,
            ProviderCode = requiresSunat ? "SUNAT_DIRECT" : "INTERNAL",
            Action = requiresSunat ? "ENQUEUE" : "NO_APLICA",
            RequestPayloadJson = JsonSerializer.Serialize(new { operation = "EMIT", receipt.Id }),
            ResponsePayloadJson = JsonSerializer.Serialize(new { status = receipt.TaxStatus.ToString() }),
            IsSuccess = true
        });

        _db.Receipts.Add(receipt);
        if (requiresSunat)
        {
            _db.FiscalOutboxMessages.Add(CreateOutboxMessage(receipt.Id, "EMIT", companyId));
        }
        foreach (var payment in receipt.Payments)
        {
            await WebhookEventQueue.QueueAsync(
                _db,
                companyId,
                "payment.confirmed",
                $"payment:{payment.Id}",
                new
                {
                    receiptId = receipt.Id,
                    paymentId = payment.Id,
                    payment.AmountMinor,
                    receipt.CurrencyIso,
                    payment.PaymentMethod
                },
                payment.PaidAtUtc,
                ct);
        }
        try
        {
            await _db.SaveChangesAsync(ct);
            if (tx is not null) await tx.CommitAsync(ct);
        }
        catch (DbUpdateException) when (idempotencyKey is not null && tx is not null)
        {
            await tx.RollbackAsync(ct);
            _db.ChangeTracker.Clear();
            var duplicate = await FindByIdempotencyKeyAsync(idempotencyKey, ct);
            if (duplicate is not null)
            {
                return ReceiptDto.From(duplicate);
            }

            throw;
        }

        return ReceiptDto.From(receipt);
    }

    public async Task<ReceiptDto> IssueCreditNoteAsync(
        Guid referenceReceiptId,
        Guid? creditNoteId,
        IssueCreditNoteRequest r,
        CancellationToken ct,
        string? idempotencyKey = null)
    {
        idempotencyKey = NormalizeIdempotencyKey(idempotencyKey);
        var existingCreditNote = await FindByIdempotencyKeyAsync(idempotencyKey, ct);
        if (existingCreditNote is not null)
        {
            return ReceiptDto.From(existingCreditNote);
        }

        if (string.IsNullOrWhiteSpace(r.CreditNoteReasonCode) || string.IsNullOrWhiteSpace(r.CreditNoteReasonDescription))
            throw AppException.BadRequest("CREDIT_NOTE_REASON_REQUIRED", "Ingresa el codigo y motivo de la Nota de Credito.");

        var reference = await _db.Receipts.Include(x => x.Items).Include(x => x.Payments)
                            .FirstOrDefaultAsync(x => x.Id == referenceReceiptId, ct)
                        ?? throw AppException.NotFound("No se encontro el comprobante de referencia.");

        if (reference.Status != ReceiptStatus.EMITIDO)
            throw AppException.Conflict("REFERENCE_RECEIPT_NOT_ISSUED", "Solo se pueden emitir Notas de Credito sobre comprobantes en estado EMITIDO.");
        if (reference.DocumentType is not (DocumentType.BOLETA or DocumentType.FACTURA))
            throw AppException.BadRequest("INVALID_REFERENCE_FOR_CREDIT_NOTE", "Solo las Boletas y Facturas admiten Nota de Credito.");

        var previousNcSum = await _db.Receipts.AsNoTracking()
            .Where(x => x.ReferenceReceiptId == reference.Id && x.DocumentType == DocumentType.NOTA_CREDITO && x.Status == ReceiptStatus.EMITIDO)
            .SumAsync(x => x.TotalAmountMinor, ct);

        var available = reference.TotalAmountMinor - previousNcSum;
        var ncTotal = r.PartialAmountMinor ?? available;
        if (ncTotal <= 0 || ncTotal > available)
            throw AppException.BadRequest("CREDIT_NOTE_EXCEEDS_AVAILABLE", $"El monto de la Nota de Credito debe ser positivo y no superar {available}.");

        var profile = await _db.BusinessProfiles.AsNoTracking().FirstAsync(ct);
        var ownsTx = _db.Database.CurrentTransaction is null;
        await using var tx = ownsTx ? await _db.Database.BeginTransactionAsync(ct) : null;

        Guid? preferredSeriesId = r.DocumentSeriesId;
        if (!preferredSeriesId.HasValue || preferredSeriesId.Value == Guid.Empty)
        {
            var expectedPrefix = reference.DocumentType == DocumentType.FACTURA ? "FC" : "BC";
            preferredSeriesId = await _db.DocumentSeries.AsNoTracking()
                .Where(s => s.DocumentType == DocumentType.NOTA_CREDITO && s.IsActive && s.SeriesCode.StartsWith(expectedPrefix))
                .OrderByDescending(s => s.IsDefault)
                .Select(s => (Guid?)s.Id)
                .FirstOrDefaultAsync(ct);
        }

        var series = await _seriesGenerator.NextCorrelativeAsync(CompanyId, DocumentType.NOTA_CREDITO, preferredSeriesId, ct);
        var now = _clock.UtcNow;
        var ratio = reference.TotalAmountMinor > 0 ? (decimal)ncTotal / reference.TotalAmountMinor : 1m;
        var ncTax = (long)Math.Round(reference.TaxAmountMinor * ratio, 0, MidpointRounding.AwayFromZero);
        var ncTaxable = ncTotal - ncTax;
        var ncId = creditNoteId is { } cid && cid != Guid.Empty ? cid : EntityBase.NewId();

        var nc = new Receipt
        {
            Id = ncId,
            CompanyId = CompanyId,
            DocumentSeriesId = series.DocumentSeriesId,
            DocumentType = DocumentType.NOTA_CREDITO,
            SeriesCode = series.SeriesCode,
            Correlative = series.Correlative,
            FullNumber = series.FullNumber,
            LocalReceiptCode = $"PEND-{series.SeriesCode}-{ncId.ToString("N")[..4].ToUpperInvariant()}",
            QuoteId = reference.QuoteId,
            ClientId = reference.ClientId,
            ClientDocumentType = reference.ClientDocumentType,
            ClientDocumentNumber = reference.ClientDocumentNumber,
            ClientName = reference.ClientName,
            ClientAddress = reference.ClientAddress,
            IssuedAtUtc = now,
            CurrencyIso = reference.CurrencyIso,
            CurrencyDecimals = reference.CurrencyDecimals,
            TaxMode = reference.TaxMode,
            TaxRateBps = reference.TaxRateBps,
            TaxableAmountMinor = ncTaxable,
            ExemptAmountMinor = 0,
            UnaffectedAmountMinor = 0,
            DiscountTotalMinor = 0,
            TaxAmountMinor = ncTax,
            TotalAmountMinor = ncTotal,
            AmountInWords = AmountToWordsService.Convert(ncTotal, reference.CurrencyIso),
            PaymentCondition = reference.PaymentCondition,
            Status = ReceiptStatus.EMITIDO,
            TaxStatus = TaxStatus.PENDIENTE_ENVIO,
            IdempotencyKey = idempotencyKey,
            SunatEnvironment = reference.SunatEnvironment,
            ReferenceReceiptId = reference.Id,
            CreditNoteReasonCode = r.CreditNoteReasonCode.Trim(),
            CreditNoteReasonDescription = r.CreditNoteReasonDescription.Trim(),
            IssuedByUserId = UserId
        };

        nc.Items.Add(new ReceiptItem
        {
            Id = EntityBase.NewId(),
            ReceiptId = nc.Id,
            LineOrder = 1,
            Description = $"NC ref. {reference.FullNumber}: {r.CreditNoteReasonDescription.Trim()}",
            Unit = "und",
            Quantity = 1m,
            UnitPriceMinor = ncTotal,
            DiscountMinor = 0,
            TaxAffectation = TaxAffectation.GRAVADO,
            TaxAffectationSunatCode = "10",
            TaxAmountMinor = ncTax,
            LineTotalMinor = ncTotal
        });
        ApplyQrPayload(nc, profile);

        if (r.RefundCashNow)
        {
            var accountId = r.RefundAccountId ?? reference.Payments.FirstOrDefault()?.FinancialAccountId
                ?? throw AppException.BadRequest("REFUND_ACCOUNT_REQUIRED", "Selecciona la cuenta financiera para devolver el dinero.");

            var account = await _db.FinancialAccounts.FirstOrDefaultAsync(a => a.Id == accountId && a.IsActive, ct)
                          ?? throw AppException.NotFound("No se encontro la cuenta para devolucion.");

            Guid? validSessionId = r.RefundCashSessionId;
            if (account.RequiresCashSession)
            {
                if (!validSessionId.HasValue || validSessionId.Value == Guid.Empty)
                    throw AppException.BadRequest("CASH_SESSION_REQUIRED", $"La cuenta '{account.Name}' exige una sesion de caja abierta para devolver efectivo.");
                var session = await _db.CashSessions.AsNoTracking().FirstOrDefaultAsync(s => s.Id == validSessionId.Value && s.FinancialAccountId == account.Id, ct)
                              ?? throw AppException.NotFound("La sesion de caja indicada no existe.");
                if (session.Status == CashSessionStatus.CERRADA)
                    throw AppException.Conflict("CASH_SESSION_CLOSED", "La sesion de caja indicada ya esta cerrada.");
            }

            var refundCat = await _db.CashCategories.AsNoTracking()
                .Where(c => c.MovementType == CashMovementType.EGRESO)
                .OrderByDescending(c => c.Name.Contains("Devolucion"))
                .FirstOrDefaultAsync(ct)
                ?? throw AppException.BadRequest("CASH_CATEGORY_REQUIRED", "No existen categorias de egreso configuradas.");

            var refundMov = new CashMovement
            {
                Id = EntityBase.NewId(),
                CompanyId = CompanyId,
                FinancialAccountId = account.Id,
                CashSessionId = validSessionId,
                CategoryId = refundCat.Id,
                MovementType = CashMovementType.EGRESO,
                PaymentMethod = PaymentMethod.EFECTIVO,
                AmountMinor = ncTotal,
                CurrencyIso = account.CurrencyIso,
                OccurredAtUtc = now,
                Description = $"Devolucion por NC {nc.FullNumber} (ref. {reference.FullNumber})",
                QuoteId = reference.QuoteId,
                ReceiptId = nc.Id,
                ClientId = reference.ClientId,
                Status = CashMovementStatus.CONFIRMADO,
                CreatedByUserId = UserId
            };
            _db.CashMovements.Add(refundMov);
        }

        if (ncTotal == available)
        {
            reference.Status = ReceiptStatus.ANULADO_POR_NC;
        }

        nc.SnapshotJson = BuildReceiptSnapshotJson(nc, profile, reference.FullNumber);
        nc.TaxLogs.Add(new ReceiptTaxLog
        {
            Id = EntityBase.NewId(),
            ReceiptId = nc.Id,
            ProviderCode = "SUNAT_DIRECT",
            Action = "ENQUEUE",
            RequestPayloadJson = JsonSerializer.Serialize(new { operation = "CREDIT_NOTE", nc.Id }),
            ResponsePayloadJson = JsonSerializer.Serialize(new { status = TaxStatus.PENDIENTE_ENVIO.ToString() }),
            IsSuccess = true
        });

        _db.Receipts.Add(nc);
        _db.FiscalOutboxMessages.Add(CreateOutboxMessage(nc.Id, "CREDIT_NOTE", CompanyId));
        try
        {
            await _db.SaveChangesAsync(ct);
            if (tx is not null) await tx.CommitAsync(ct);
        }
        catch (DbUpdateException) when (idempotencyKey is not null && tx is not null)
        {
            await tx.RollbackAsync(ct);
            _db.ChangeTracker.Clear();
            var duplicate = await FindByIdempotencyKeyAsync(idempotencyKey, ct);
            if (duplicate is not null)
            {
                return ReceiptDto.From(duplicate);
            }

            throw;
        }

        return ReceiptDto.From(nc);
    }

    public async Task<ReceiptDto> VoidReceiptAsync(Guid receiptId, VoidReceiptRequest r, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(r.VoidReason) || r.VoidReason.Trim().Length < 5)
            throw AppException.BadRequest("VOID_REASON_REQUIRED", "El motivo de anulacion debe tener al menos 5 caracteres.");

        var receipt = await _db.Receipts.Include(x => x.Items).Include(x => x.Payments)
                          .FirstOrDefaultAsync(x => x.Id == receiptId, ct)
                      ?? throw AppException.NotFound("No se encontro el comprobante.");

        if (receipt.DocumentType is DocumentType.BOLETA or DocumentType.FACTURA or DocumentType.NOTA_CREDITO)
            throw AppException.BadRequest("VOID_REQUIRES_CREDIT_NOTE", "Las Boletas y Facturas emitidas solo pueden anularse mediante Nota de Credito.");
        if (receipt.Status != ReceiptStatus.EMITIDO)
            throw AppException.Conflict("RECEIPT_CANNOT_BE_VOIDED", "El comprobante ya se encuentra anulado.");

        receipt.Status = ReceiptStatus.ANULADO;
        receipt.VoidReason = r.VoidReason.Trim();
        receipt.VoidedAtUtc = _clock.UtcNow;
        receipt.VoidedByUserId = UserId;
        await _db.SaveChangesAsync(ct);
        return ReceiptDto.From(receipt);
    }

    public async Task<ReceiptDto> RetrySunatAsync(Guid receiptId, CancellationToken ct)
    {
        var receipt = await _db.Receipts.Include(item => item.Items).Include(item => item.Payments)
            .FirstOrDefaultAsync(item => item.Id == receiptId, ct)
            ?? throw AppException.NotFound("No se encontro el comprobante.");
        if (receipt.TaxStatus is TaxStatus.ACEPTADO_FISCAL or TaxStatus.ENVIANDO)
        {
            throw AppException.Conflict("SUNAT_RETRY_NOT_ALLOWED", "El comprobante ya fue aceptado o tiene un envio en curso.");
        }
        if (receipt.TaxStatus == TaxStatus.NO_APLICA)
        {
            throw AppException.BadRequest("SUNAT_NOT_APPLICABLE", "Este comprobante no requiere envio a SUNAT.");
        }

        var message = await _db.FiscalOutboxMessages.IgnoreQueryFilters()
            .FirstOrDefaultAsync(item => item.CompanyId == CompanyId
                && item.AggregateType == "RECEIPT"
                && item.AggregateId == receipt.Id
                && item.Status != OutboxStatus.COMPLETADO, ct);
        if (message is null)
        {
            message = CreateOutboxMessage(
                receipt.Id,
                receipt.DocumentType == DocumentType.NOTA_CREDITO ? "CREDIT_NOTE" : "EMIT",
                CompanyId);
            _db.FiscalOutboxMessages.Add(message);
        }
        else
        {
            message.Status = OutboxStatus.PENDIENTE;
            message.Attempts = 0;
            message.NextAttemptAtUtc = _clock.UtcNow;
            message.ProcessedAtUtc = null;
            message.LastErrorCode = null;
            message.LastErrorMessage = null;
        }

        receipt.TaxStatus = TaxStatus.PENDIENTE_ENVIO;
        receipt.NextRetryAtUtc = _clock.UtcNow;
        receipt.SunatHumanMessage = "El envio a SUNAT fue programado para reintento.";
        await _db.SaveChangesAsync(ct);
        return ReceiptDto.From(receipt);
    }

    public async Task<(Stream Content, string FileName)> OpenFiscalFileAsync(Guid receiptId, string type, CancellationToken ct)
    {
        var receipt = await _db.Receipts.AsNoTracking().FirstOrDefaultAsync(item => item.Id == receiptId, ct)
            ?? throw AppException.NotFound("No se encontro el comprobante.");
        var fileName = type.Trim().ToLowerInvariant() switch
        {
            "xml" => receipt.XmlUrl,
            "cdr" => receipt.CdrUrl,
            _ => throw AppException.BadRequest("INVALID_FISCAL_FILE_TYPE", "El tipo de archivo debe ser xml o cdr.")
        };
        if (string.IsNullOrWhiteSpace(fileName))
        {
            throw AppException.NotFound("El archivo fiscal solicitado aun no esta disponible.");
        }

        var content = await _fileStorage.OpenPrivateReadAsync(CompanyId, "fiscal", fileName, ct)
            ?? throw AppException.NotFound("El archivo fiscal solicitado no existe.");
        return (content, fileName);
    }

    private async Task<Receipt?> FindByIdempotencyKeyAsync(string? idempotencyKey, CancellationToken ct)
    {
        if (idempotencyKey is null)
        {
            return null;
        }

        return await _db.Receipts
            .Include(receipt => receipt.Items)
            .Include(receipt => receipt.Payments)
            .FirstOrDefaultAsync(receipt => receipt.IdempotencyKey == idempotencyKey, ct);
    }

    private static string? NormalizeIdempotencyKey(string? idempotencyKey)
    {
        if (string.IsNullOrWhiteSpace(idempotencyKey))
        {
            return null;
        }

        var normalized = idempotencyKey.Trim();
        if (normalized.Length > 128)
        {
            throw AppException.BadRequest("IDEMPOTENCY_KEY_TOO_LONG", "Idempotency-Key no puede superar 128 caracteres.");
        }

        return normalized;
    }

    private FiscalOutboxMessage CreateOutboxMessage(Guid receiptId, string action, Guid companyId) =>
        new()
        {
            Id = EntityBase.NewId(),
            CompanyId = companyId,
            AggregateType = "RECEIPT",
            AggregateId = receiptId,
            Action = action,
            Status = OutboxStatus.PENDIENTE,
            Attempts = 0,
            MaxAttempts = 8,
            NextAttemptAtUtc = _clock.UtcNow
        };

    private static void ApplyQrPayload(Receipt receipt, BusinessProfile profile)
    {
        var correlative = receipt.Correlative ?? 0;
        var hash = QrPayloadBuilder.ComputeHashSha256(
            profile.TaxIdNumber,
            receipt.DocumentType,
            receipt.SeriesCode,
            correlative,
            receipt.IssuedAtUtc,
            receipt.CurrencyIso,
            receipt.TotalAmountMinor,
            receipt.ClientDocumentNumber);
        receipt.HashCode = hash;
        receipt.QrPayload = QrPayloadBuilder.BuildQrPayload(
            profile.TaxIdNumber,
            receipt.DocumentType,
            receipt.SeriesCode,
            correlative,
            receipt.CurrencyIso,
            receipt.TaxAmountMinor,
            receipt.TotalAmountMinor,
            receipt.IssuedAtUtc,
            receipt.ClientDocumentType,
            receipt.ClientDocumentNumber,
            hash);
    }

    private static bool RequiresSunat(DocumentType type) =>
        type is DocumentType.FACTURA or DocumentType.BOLETA or DocumentType.NOTA_CREDITO or DocumentType.NOTA_DEBITO;

    private static void ValidateFiscalDocument(EmitReceiptRequest r, BusinessProfile profile, long totalAmountMinor)
    {
        var doc = r.ClientDocumentNumber?.Trim() ?? string.Empty;

        if (r.DocumentType == DocumentType.BOLETA && totalAmountMinor >= profile.BoletaIdThresholdMinor)
        {
            if (r.ClientDocumentType == ClientDocumentType.SIN_DOCUMENTO || string.IsNullOrEmpty(doc))
                throw AppException.BadRequest("CLIENT_DOCUMENT_REQUIRED_FOR_THRESHOLD",
                    "El monto de la boleta alcanza o supera el umbral legal; debes indicar el documento del cliente.");
            if (r.ClientDocumentType == ClientDocumentType.DNI && !PeruDocumentValidator.IsValidDni(doc))
                throw AppException.BadRequest("INVALID_CLIENT_DOCUMENT", "El DNI del cliente debe tener 8 digitos.");
            if (r.ClientDocumentType == ClientDocumentType.RUC && !PeruDocumentValidator.IsValidRuc(doc))
                throw AppException.BadRequest("INVALID_TAX_ID_CHECKSUM", "El RUC del cliente no es valido (Modulo 11).");
        }
        else if (r.DocumentType == DocumentType.FACTURA)
        {
            if (r.ClientDocumentType != ClientDocumentType.RUC ||
                (profile.CountryCode == "PE" && !PeruDocumentValidator.IsValidRuc(doc)))
            {
                throw AppException.BadRequest("INVALID_TAX_ID_CHECKSUM", "La Factura exige un RUC valido (Modulo 11).");
            }
        }
    }

    private static string BuildReceiptSnapshotJson(Receipt r, BusinessProfile profile, string? referenceFullNumber)
    {
        var snapshot = new
        {
            schemaVersion = "1.0.0",
            capturedAtUtc = r.IssuedAtUtc,
            issuerProfile = new
            {
                profile.TradeName,
                profile.LegalName,
                profile.TaxIdLabel,
                profile.TaxIdNumber,
                profile.LogoUrl,
                profile.Phone,
                profile.Email,
                profile.Address,
                profile.BrandPrimaryHex,
                profile.TicketWidthMm
            },
            documentMeta = new
            {
                r.DocumentType,
                r.SeriesCode,
                r.Correlative,
                r.FullNumber,
                r.LocalReceiptCode,
                r.IssuedAtUtc,
                r.DueDateUtc,
                r.PaymentCondition,
                referenceFullNumber,
                creditNoteReason = r.CreditNoteReasonCode is null
                    ? null
                    : $"{r.CreditNoteReasonCode} - {r.CreditNoteReasonDescription}"
            },
            client = new
            {
                r.ClientDocumentType,
                r.ClientDocumentNumber,
                r.ClientName,
                r.ClientAddress
            },
            currencyConfig = new { r.CurrencyIso, r.CurrencyDecimals },
            taxConfig = new { r.TaxMode, r.TaxRateBps },
            items = r.Items.OrderBy(i => i.LineOrder).Select(i => new
            {
                i.LineOrder,
                i.Description,
                i.Unit,
                i.Quantity,
                i.UnitPriceMinor,
                i.DiscountMinor,
                i.TaxAffectation,
                i.TaxAmountMinor,
                i.LineTotalMinor
            }),
            totals = new
            {
                taxableMinor = r.TaxableAmountMinor,
                exemptMinor = r.ExemptAmountMinor,
                unaffectedMinor = r.UnaffectedAmountMinor,
                discountTotalMinor = r.DiscountTotalMinor,
                taxMinor = r.TaxAmountMinor,
                totalMinor = r.TotalAmountMinor,
                r.AmountInWords
            },
            payments = r.Payments.Select(p => new
            {
                p.PaymentMethod,
                p.AmountMinor,
                p.TenderedAmountMinor,
                p.ChangeAmountMinor,
                p.ReferenceNumber
            }),
            qr = new { r.HashCode, payload = r.QrPayload }
        };
        return JsonSerializer.Serialize(snapshot, JsonDefaults.Options);
    }
}
