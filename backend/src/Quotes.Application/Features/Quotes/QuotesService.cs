using System.Text.Json;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Quotes;
using Quotes.Domain.Enums;
using Quotes.Domain.Services.Financial;
using Quotes.Domain.Services.Validation;

namespace Quotes.Application.Features.Quotes;

public sealed record QuoteDimensionInput(
    Guid? Id,
    string Key,
    string Label,
    string Unit,
    bool IsDerived,
    bool IsManualOverride,
    string? Formula,
    decimal Value,
    int DisplayOrder);

public sealed record QuoteItemInput(
    Guid? Id,
    Guid? TemplateItemId,
    Guid? ProductId,
    string Name,
    ConceptType ConceptType,
    InclusionRule InclusionRule,
    string Unit,
    string? FormulaUsed,
    decimal BaseQuantity,
    bool ApplyWaste,
    int WasteBps,
    RoundingMode RoundingMode,
    decimal? CommercialStep,
    int? RoundingDecimals,
    long CatalogPurchasePriceMinor,
    long OriginalUnitPriceMinor,
    long AppliedUnitPriceMinor,
    DiscountType LineDiscountType,
    int LineDiscountBps,
    long LineDiscountFixedMinor,
    TaxAffectation TaxAffectation,
    bool IsIncluded,
    string? ExclusionReason,
    bool IsManual,
    bool IsQuantityManual,
    bool IsEligibleForGlobalDiscount,
    int DisplayOrder);

public sealed record QuoteConditionInput(Guid? Id, string Title, string Body, int DisplayOrder);

public sealed record QuotePaymentScheduleInput(
    Guid? Id,
    int InstallmentNumber,
    string Title,
    int PercentageBps,
    long DueAmountMinor,
    DateTime DueDateUtc);

public sealed record QuoteUpsertRequest(
    string? LocalCode,
    Guid ClientId,
    Guid? TemplateId,
    string ProjectName,
    string? ProjectAddress,
    string CurrencyIso,
    TaxMode TaxMode,
    int TaxRateBps,
    DiscountType GlobalDiscountType,
    int GlobalDiscountBps,
    long GlobalDiscountFixedMinor,
    DateTime IssuedAtUtc,
    int ValidityDays,
    string? Notes,
    bool IsDemo,
    IReadOnlyList<QuoteDimensionInput> Dimensions,
    IReadOnlyList<QuoteItemInput> Items,
    IReadOnlyList<QuoteConditionInput> Conditions,
    IReadOnlyList<QuotePaymentScheduleInput> PaymentSchedules);

public sealed record QuoteStatusRequest(QuoteStatus Status);

public sealed record QuoteItemDto(
    Guid Id,
    Guid? TemplateItemId,
    Guid? ProductId,
    string Name,
    ConceptType ConceptType,
    InclusionRule InclusionRule,
    string Unit,
    string? FormulaUsed,
    decimal BaseQuantity,
    bool ApplyWaste,
    int WasteBps,
    decimal QuantityWithWaste,
    RoundingMode RoundingMode,
    decimal? CommercialStep,
    int? RoundingDecimals,
    decimal FinalQuantity,
    long CatalogPurchasePriceMinor,
    long OriginalUnitPriceMinor,
    long AppliedUnitPriceMinor,
    DiscountType LineDiscountType,
    int LineDiscountBps,
    long LineDiscountMinor,
    long LineGrossMinor,
    long LineNetMinor,
    TaxAffectation TaxAffectation,
    bool IsIncluded,
    string? ExclusionReason,
    bool IsManual,
    bool IsQuantityManual,
    bool IsEligibleForGlobalDiscount,
    int DisplayOrder);

public sealed record QuotePaymentScheduleDto(
    Guid Id,
    Guid QuoteId,
    int InstallmentNumber,
    string Title,
    int PercentageBps,
    long DueAmountMinor,
    long PaidAmountMinor,
    DateTime DueDateUtc,
    PaymentScheduleStatus Status,
    int Version,
    DateTime UpdatedAtUtc,
    DateTime? DeletedAtUtc);

public sealed record QuoteDto(
    Guid Id,
    string LocalCode,
    string? QuoteNumber,
    Guid ClientId,
    Guid? TemplateId,
    string ProjectName,
    string? ProjectAddress,
    QuoteStatus Status,
    string CurrencyIso,
    int CurrencyDecimals,
    TaxMode TaxMode,
    int TaxRateBps,
    long SubtotalMinor,
    long LineDiscountTotalMinor,
    DiscountType GlobalDiscountType,
    int GlobalDiscountBps,
    long GlobalDiscountMinor,
    long AdditionalChargesMinor,
    long TaxableBaseMinor,
    long TaxAmountMinor,
    long TotalFinalMinor,
    DateTime IssuedAtUtc,
    DateTime ValidUntilUtc,
    int ValidityDays,
    string? Notes,
    string? SnapshotJson,
    Guid CreatedByUserId,
    bool IsDemo,
    IReadOnlyList<QuoteDimensionInput> Dimensions,
    IReadOnlyList<QuoteItemDto> Items,
    IReadOnlyList<QuoteConditionInput> Conditions,
    IReadOnlyList<QuotePaymentScheduleDto> PaymentSchedules,
    int Version,
    DateTime UpdatedAtUtc,
    DateTime? DeletedAtUtc)
{
    public static QuoteDto From(Quote q) => new(
        q.Id,
        q.LocalCode,
        q.QuoteNumber,
        q.ClientId,
        q.TemplateId,
        q.ProjectName,
        q.ProjectAddress,
        q.Status,
        q.CurrencyIso,
        q.CurrencyDecimals,
        q.TaxMode,
        q.TaxRateBps,
        q.SubtotalMinor,
        q.LineDiscountTotalMinor,
        q.GlobalDiscountType,
        q.GlobalDiscountBps,
        q.GlobalDiscountMinor,
        q.AdditionalChargesMinor,
        q.TaxableBaseMinor,
        q.TaxAmountMinor,
        q.TotalFinalMinor,
        q.IssuedAtUtc,
        q.ValidUntilUtc,
        q.ValidityDays,
        q.Notes,
        q.SnapshotJson,
        q.CreatedByUserId,
        q.IsDemo,
        q.Dimensions.OrderBy(d => d.DisplayOrder)
            .Select(d => new QuoteDimensionInput(d.Id, d.Key, d.Label, d.Unit, d.IsDerived, d.IsManualOverride, d.Formula, d.Value, d.DisplayOrder))
            .ToList(),
        q.Items.OrderBy(i => i.DisplayOrder)
            .Select(i => new QuoteItemDto(i.Id, i.TemplateItemId, i.ProductId, i.Name, i.ConceptType, i.InclusionRule, i.Unit, i.FormulaUsed, i.BaseQuantity, i.ApplyWaste, i.WasteBps, i.QuantityWithWaste, i.RoundingMode, i.CommercialStep, i.RoundingDecimals, i.FinalQuantity, i.CatalogPurchasePriceMinor, i.OriginalUnitPriceMinor, i.AppliedUnitPriceMinor, i.LineDiscountType, i.LineDiscountBps, i.LineDiscountMinor, i.LineGrossMinor, i.LineNetMinor, i.TaxAffectation, i.IsIncluded, i.ExclusionReason, i.IsManual, i.IsQuantityManual, i.IsEligibleForGlobalDiscount, i.DisplayOrder))
            .ToList(),
        q.Conditions.OrderBy(c => c.DisplayOrder)
            .Select(c => new QuoteConditionInput(c.Id, c.Title, c.Body, c.DisplayOrder))
            .ToList(),
        q.PaymentSchedules.Where(p => p.DeletedAtUtc == null).OrderBy(p => p.InstallmentNumber)
            .Select(p => new QuotePaymentScheduleDto(p.Id, p.QuoteId, p.InstallmentNumber, p.Title, p.PercentageBps, p.DueAmountMinor, p.PaidAmountMinor, p.DueDateUtc, p.Status, p.Version, p.UpdatedAtUtc, p.DeletedAtUtc))
            .ToList(),
        q.Version,
        q.UpdatedAtUtc,
        q.DeletedAtUtc);
}

public sealed class QuoteUpsertRequestValidator : AbstractValidator<QuoteUpsertRequest>
{
    public QuoteUpsertRequestValidator()
    {
        RuleFor(x => x.ClientId).NotEmpty().WithName("Cliente");
        RuleFor(x => x.ProjectName).NotEmpty().MaximumLength(200).WithName("Nombre del proyecto");
        RuleFor(x => x.CurrencyIso).Must(CurrencyCatalog.IsSupported).WithMessage("Moneda no soportada.");
        RuleFor(x => x.TaxMode).IsInEnum();
        RuleFor(x => x.TaxRateBps).InclusiveBetween(0, 10000);
        RuleFor(x => x.ValidityDays).InclusiveBetween(1, 365);
        RuleFor(x => x.Items).NotNull();
    }
}

public sealed class QuotesService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _currentUser;
    private readonly IDateTimeProvider _clock;
    private readonly ISqlQuoteNumberGenerator _quoteNumbers;
    private readonly IValidator<QuoteUpsertRequest> _validator;

    public QuotesService(
        IAppDbContext db,
        ICurrentUser currentUser,
        IDateTimeProvider clock,
        ISqlQuoteNumberGenerator quoteNumbers,
        IValidator<QuoteUpsertRequest> validator)
    {
        _db = db;
        _currentUser = currentUser;
        _clock = clock;
        _quoteNumbers = quoteNumbers;
        _validator = validator;
    }

    private Guid CompanyId =>
        _currentUser.CompanyId ?? throw AppException.Unauthorized("TENANT_REQUIRED", "No se pudo identificar la empresa.");

    private Guid UserId =>
        _currentUser.UserId ?? throw AppException.Unauthorized("USER_REQUIRED", "No se pudo identificar el usuario.");

    public async Task<PagedResult<QuoteDto>> ListAsync(string? search, QuoteStatus? status, int page, int pageSize, CancellationToken ct)
    {
        page = Math.Max(page, 1);
        pageSize = Math.Clamp(pageSize, 1, 200);

        IQueryable<Quote> query = _db.Quotes.AsNoTracking()
            .Include(q => q.Dimensions)
            .Include(q => q.Items)
            .Include(q => q.Conditions)
            .Include(q => q.PaymentSchedules);

        if (status.HasValue)
        {
            query = query.Where(q => q.Status == status.Value);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(q => q.ProjectName.Contains(term) || q.LocalCode.Contains(term)
                                     || (q.QuoteNumber != null && q.QuoteNumber.Contains(term)));
        }

        var total = await query.CountAsync(ct);
        var rows = await query.OrderByDescending(q => q.UpdatedAtUtc).ThenBy(q => q.Id)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);

        return new PagedResult<QuoteDto>(rows.Select(QuoteDto.From).ToList(), page, pageSize, total);
    }

    public async Task<QuoteDto> GetAsync(Guid id, CancellationToken ct)
    {
        var entity = await LoadTrackedAsync(id, ct);
        return QuoteDto.From(entity);
    }

    public async Task<QuoteDto> CreateAsync(Guid? id, QuoteUpsertRequest request, CancellationToken ct)
    {
        await _validator.ValidateAndThrowAsync(request, ct);
        await EnsureClientExistsAsync(request.ClientId, ct);

        var newId = id ?? EntityBase.NewId();
        if (await _db.Quotes.IgnoreQueryFilters().AnyAsync(q => q.Id == newId, ct))
        {
            throw AppException.Conflict("DUPLICATE_ID", $"Ya existe un presupuesto con el identificador {newId}.");
        }

        var entity = new Quote
        {
            Id = newId,
            CompanyId = CompanyId,
            CreatedByUserId = UserId,
            LocalCode = string.IsNullOrWhiteSpace(request.LocalCode)
                ? $"PEND-COT-{newId.ToString("N")[..6].ToUpperInvariant()}"
                : request.LocalCode.Trim().ToUpperInvariant(),
            Status = QuoteStatus.BORRADOR
        };

        ApplyAndRecalculate(entity, request);
        _db.Quotes.Add(entity);
        await _db.SaveChangesAsync(ct);
        return QuoteDto.From(entity);
    }

    public async Task<QuoteDto> UpdateAsync(Guid id, QuoteUpsertRequest request, int? expectedVersion, CancellationToken ct)
    {
        await _validator.ValidateAndThrowAsync(request, ct);
        await EnsureClientExistsAsync(request.ClientId, ct);

        var entity = await LoadTrackedAsync(id, ct);
        if (entity.Status != QuoteStatus.BORRADOR)
        {
            throw AppException.Conflict("QUOTE_ALREADY_EMITTED", "Solo los presupuestos en borrador pueden editarse; duplicalo para crear una nueva version.");
        }

        if (expectedVersion.HasValue && expectedVersion.Value != entity.Version)
        {
            throw AppException.VersionConflict(entity.Version);
        }

        _db.QuoteDimensions.RemoveRange(entity.Dimensions);
        _db.QuoteItems.RemoveRange(entity.Items);
        _db.QuoteConditions.RemoveRange(entity.Conditions);
        _db.QuotePaymentSchedules.RemoveRange(entity.PaymentSchedules);
        entity.Dimensions.Clear();
        entity.Items.Clear();
        entity.Conditions.Clear();
        entity.PaymentSchedules.Clear();

        ApplyAndRecalculate(entity, request);
        await _db.SaveChangesAsync(ct);
        return QuoteDto.From(entity);
    }

    public async Task<QuoteDto> UpsertAsync(Guid id, QuoteUpsertRequest request, int? baseVersion, CancellationToken ct)
    {
        var meta = await _db.Quotes.IgnoreQueryFilters()
            .Where(q => q.Id == id)
            .Select(q => new { q.CompanyId, q.DeletedAtUtc })
            .FirstOrDefaultAsync(ct);

        if (meta is null) return await CreateAsync(id, request, ct);
        if (meta.CompanyId != CompanyId) throw AppException.Forbidden("El presupuesto no pertenece a tu empresa.");
        if (meta.DeletedAtUtc is not null) throw AppException.Conflict("ENTITY_DELETED", "El presupuesto fue eliminado.");
        return await UpdateAsync(id, request, baseVersion, ct);
    }

    public async Task<QuoteDto> EmitAsync(Guid id, CancellationToken ct)
    {
        var entity = await LoadTrackedAsync(id, ct);
        if (entity.QuoteNumber is not null && entity.Status != QuoteStatus.BORRADOR)
        {
            return QuoteDto.From(entity);
        }

        if (entity.Items.All(i => !i.IsIncluded))
        {
            throw AppException.BadRequest("QUOTE_EMPTY_ITEMS", "El presupuesto debe tener al menos un concepto incluido antes de emitirse.");
        }

        var profile = await _db.BusinessProfiles.AsNoTracking().FirstOrDefaultAsync(ct)
                      ?? throw AppException.BadRequest("BUSINESS_PROFILE_REQUIRED", "Configura el perfil del negocio antes de emitir.");
        var client = await _db.Clients.AsNoTracking().FirstOrDefaultAsync(c => c.Id == entity.ClientId, ct)
                     ?? throw AppException.NotFound("No se encontro el cliente asociado al presupuesto.");

        var ownsTx = _db.Database.CurrentTransaction is null;
        await using var tx = ownsTx ? await _db.Database.BeginTransactionAsync(ct) : null;

        var now = _clock.UtcNow;
        var quoteNumber = await _quoteNumbers.NextQuoteNumberAsync(CompanyId, now.Year, "COT", ct);

        entity.QuoteNumber = quoteNumber;
        entity.Status = QuoteStatus.EMITIDO;
        entity.SnapshotJson = BuildSnapshotJson(entity, profile, client, now);

        await _db.SaveChangesAsync(ct);
        if (tx is not null) await tx.CommitAsync(ct);

        return QuoteDto.From(entity);
    }

    public async Task<QuoteDto> EmitFromSyncAsync(Guid id, QuoteUpsertRequest request, CancellationToken ct)
    {
        var existing = await _db.Quotes.IgnoreQueryFilters()
            .Include(q => q.Dimensions)
            .Include(q => q.Items)
            .Include(q => q.Conditions)
            .Include(q => q.PaymentSchedules)
            .FirstOrDefaultAsync(q => q.Id == id && q.CompanyId == CompanyId, ct);

        if (existing is null)
        {
            await CreateAsync(id, request, ct);
        }
        else if (existing.Status == QuoteStatus.BORRADOR)
        {
            await UpdateAsync(id, request, existing.Version, ct);
        }

        return await EmitAsync(id, ct);
    }

    public async Task<QuoteDto> ChangeStatusAsync(Guid id, QuoteStatus newStatus, CancellationToken ct)
    {
        var entity = await LoadTrackedAsync(id, ct);
        if (entity.Status == QuoteStatus.BORRADOR)
        {
            throw AppException.BadRequest("QUOTE_NOT_EMITTED", "Emite el presupuesto antes de cambiar su estado comercial.");
        }

        if (newStatus == QuoteStatus.BORRADOR)
        {
            throw AppException.BadRequest("INVALID_STATUS_TRANSITION", "Un presupuesto emitido no puede volver a borrador.");
        }

        entity.Status = newStatus;
        await _db.SaveChangesAsync(ct);
        return QuoteDto.From(entity);
    }

    public async Task<QuoteDto> DuplicateAsync(Guid id, CancellationToken ct)
    {
        var source = await LoadTrackedAsync(id, ct);
        var now = _clock.UtcNow;
        var copyId = EntityBase.NewId();

        var req = new QuoteUpsertRequest(
            $"PEND-COT-{copyId.ToString("N")[..6].ToUpperInvariant()}",
            source.ClientId,
            source.TemplateId,
            $"{source.ProjectName} (Copia)",
            source.ProjectAddress,
            source.CurrencyIso,
            source.TaxMode,
            source.TaxRateBps,
            source.GlobalDiscountType,
            source.GlobalDiscountBps,
            source.GlobalDiscountMinor,
            now,
            source.ValidityDays,
            source.Notes,
            false,
            source.Dimensions.Select(d => new QuoteDimensionInput(null, d.Key, d.Label, d.Unit, d.IsDerived, d.IsManualOverride, d.Formula, d.Value, d.DisplayOrder)).ToList(),
            source.Items.Select(i => new QuoteItemInput(null, i.TemplateItemId, i.ProductId, i.Name, i.ConceptType, i.InclusionRule, i.Unit, i.FormulaUsed, i.BaseQuantity, i.ApplyWaste, i.WasteBps, i.RoundingMode, i.CommercialStep, i.RoundingDecimals, i.CatalogPurchasePriceMinor, i.OriginalUnitPriceMinor, i.AppliedUnitPriceMinor, i.LineDiscountType, i.LineDiscountBps, i.LineDiscountMinor, i.TaxAffectation, i.IsIncluded, i.ExclusionReason, i.IsManual, i.IsQuantityManual, i.IsEligibleForGlobalDiscount, i.DisplayOrder)).ToList(),
            source.Conditions.Select(c => new QuoteConditionInput(null, c.Title, c.Body, c.DisplayOrder)).ToList(),
            source.PaymentSchedules.Select(p => new QuotePaymentScheduleInput(null, p.InstallmentNumber, p.Title, p.PercentageBps, p.DueAmountMinor, p.DueDateUtc)).ToList());

        return await CreateAsync(copyId, req, ct);
    }

    public async Task<int> DeleteAsync(Guid id, int? expectedVersion, bool tolerateMissing, CancellationToken ct)
    {
        var entity = await _db.Quotes.IgnoreQueryFilters()
            .FirstOrDefaultAsync(q => q.Id == id && q.CompanyId == CompanyId, ct);

        if (entity is null || entity.DeletedAtUtc is not null)
        {
            if (tolerateMissing) return entity?.Version ?? 0;
            throw AppException.NotFound("No se encontro el presupuesto solicitado.");
        }

        if (entity.Status != QuoteStatus.BORRADOR)
        {
            throw AppException.Conflict("QUOTE_DELETE_FORBIDDEN", "No se puede eliminar un presupuesto ya emitido.");
        }

        if (expectedVersion.HasValue && expectedVersion.Value != entity.Version)
        {
            throw AppException.VersionConflict(entity.Version);
        }

        entity.DeletedAtUtc = _clock.UtcNow;
        await _db.SaveChangesAsync(ct);
        return entity.Version;
    }

    private async Task<Quote> LoadTrackedAsync(Guid id, CancellationToken ct) =>
        await _db.Quotes
            .Include(q => q.Dimensions)
            .Include(q => q.Items)
            .Include(q => q.Conditions)
            .Include(q => q.PaymentSchedules)
            .FirstOrDefaultAsync(q => q.Id == id, ct)
        ?? throw AppException.NotFound("No se encontro el presupuesto solicitado.");

    private async Task EnsureClientExistsAsync(Guid clientId, CancellationToken ct)
    {
        if (!await _db.Clients.AnyAsync(c => c.Id == clientId, ct))
        {
            throw AppException.BadRequest("CLIENT_NOT_FOUND", "El cliente seleccionado no existe.");
        }
    }

    private void ApplyAndRecalculate(Quote entity, QuoteUpsertRequest r)
    {
        var lineInputs = new List<LineCalculationInput>(r.Items.Count);
        var itemIdList = new List<Guid>(r.Items.Count);

        foreach (var item in r.Items)
        {
            var itemId = item.Id is { } iid && iid != Guid.Empty ? iid : EntityBase.NewId();
            itemIdList.Add(itemId);
            lineInputs.Add(new LineCalculationInput(
                itemId,
                item.BaseQuantity,
                item.ApplyWaste,
                item.WasteBps,
                item.RoundingMode,
                item.CommercialStep,
                item.RoundingDecimals,
                item.AppliedUnitPriceMinor,
                item.LineDiscountType,
                item.LineDiscountBps,
                item.LineDiscountFixedMinor,
                item.TaxAffectation,
                item.IsIncluded,
                item.IsEligibleForGlobalDiscount));
        }

        var calc = FinancialCalculator.Calculate(new QuoteCalculationInput(
            lineInputs,
            r.GlobalDiscountType,
            r.GlobalDiscountBps,
            r.GlobalDiscountFixedMinor,
            r.TaxMode,
            r.TaxRateBps));

        if (r.PaymentSchedules.Count > 0)
        {
            var sumSchedule = r.PaymentSchedules.Sum(p => p.DueAmountMinor);
            if (sumSchedule != calc.TotalFinalMinor)
            {
                throw AppException.BadRequest("PAYMENT_SCHEDULE_SUM_MISMATCH",
                    $"La suma de las cuotas ({sumSchedule}) debe coincidir exactamente con el total final ({calc.TotalFinalMinor}).");
            }
        }

        entity.ClientId = r.ClientId;
        entity.TemplateId = r.TemplateId;
        entity.ProjectName = r.ProjectName.Trim();
        entity.ProjectAddress = string.IsNullOrWhiteSpace(r.ProjectAddress) ? null : r.ProjectAddress.Trim();
        entity.CurrencyIso = r.CurrencyIso;
        entity.CurrencyDecimals = CurrencyCatalog.GetDecimals(r.CurrencyIso);
        entity.TaxMode = r.TaxMode;
        entity.TaxRateBps = r.TaxRateBps;
        entity.SubtotalMinor = calc.EligibleSubtotalMinor;
        entity.LineDiscountTotalMinor = calc.LineDiscountTotalMinor;
        entity.GlobalDiscountType = r.GlobalDiscountType;
        entity.GlobalDiscountBps = r.GlobalDiscountBps;
        entity.GlobalDiscountMinor = calc.GlobalDiscountMinor;
        entity.AdditionalChargesMinor = calc.NonEligibleChargesMinor;
        entity.TaxableBaseMinor = calc.TaxableBaseMinor;
        entity.TaxAmountMinor = calc.TaxAmountMinor;
        entity.TotalFinalMinor = calc.TotalFinalMinor;
        entity.IssuedAtUtc = r.IssuedAtUtc;
        entity.ValidityDays = r.ValidityDays;
        entity.ValidUntilUtc = r.IssuedAtUtc.AddDays(r.ValidityDays);
        entity.Notes = string.IsNullOrWhiteSpace(r.Notes) ? null : r.Notes.Trim();
        entity.IsDemo = r.IsDemo;

        foreach (var d in r.Dimensions)
        {
            entity.Dimensions.Add(new QuoteDimension
            {
                Id = d.Id is { } did && did != Guid.Empty ? did : EntityBase.NewId(),
                QuoteId = entity.Id,
                Key = d.Key.Trim(),
                Label = d.Label.Trim(),
                Unit = d.Unit.Trim(),
                IsDerived = d.IsDerived,
                IsManualOverride = d.IsManualOverride,
                Formula = string.IsNullOrWhiteSpace(d.Formula) ? null : d.Formula.Trim(),
                Value = d.Value,
                DisplayOrder = d.DisplayOrder
            });
        }

        for (var idx = 0; idx < r.Items.Count; idx++)
        {
            var src = r.Items[idx];
            var outLine = calc.Lines[idx];
            entity.Items.Add(new QuoteItem
            {
                Id = itemIdList[idx],
                QuoteId = entity.Id,
                TemplateItemId = src.TemplateItemId,
                ProductId = src.ProductId,
                Name = src.Name.Trim(),
                ConceptType = src.ConceptType,
                InclusionRule = src.InclusionRule,
                Unit = src.Unit.Trim(),
                FormulaUsed = string.IsNullOrWhiteSpace(src.FormulaUsed) ? null : src.FormulaUsed.Trim(),
                BaseQuantity = outLine.BaseQuantity,
                ApplyWaste = src.ApplyWaste,
                WasteBps = src.WasteBps,
                QuantityWithWaste = outLine.QuantityWithWaste,
                RoundingMode = src.RoundingMode,
                CommercialStep = src.CommercialStep,
                RoundingDecimals = src.RoundingDecimals,
                FinalQuantity = outLine.FinalQuantity,
                CatalogPurchasePriceMinor = src.CatalogPurchasePriceMinor,
                OriginalUnitPriceMinor = src.OriginalUnitPriceMinor,
                AppliedUnitPriceMinor = src.AppliedUnitPriceMinor,
                LineDiscountType = src.LineDiscountType,
                LineDiscountBps = src.LineDiscountBps,
                LineDiscountMinor = outLine.LineDiscountMinor,
                LineGrossMinor = outLine.LineGrossMinor,
                LineNetMinor = outLine.LineNetMinor,
                TaxAffectation = src.TaxAffectation,
                IsIncluded = src.IsIncluded,
                ExclusionReason = string.IsNullOrWhiteSpace(src.ExclusionReason) ? null : src.ExclusionReason.Trim(),
                IsManual = src.IsManual,
                IsQuantityManual = src.IsQuantityManual,
                IsEligibleForGlobalDiscount = src.IsEligibleForGlobalDiscount,
                DisplayOrder = src.DisplayOrder
            });
        }

        foreach (var c in r.Conditions)
        {
            entity.Conditions.Add(new QuoteCondition
            {
                Id = c.Id is { } cid && cid != Guid.Empty ? cid : EntityBase.NewId(),
                QuoteId = entity.Id,
                Title = c.Title.Trim(),
                Body = c.Body.Trim(),
                DisplayOrder = c.DisplayOrder
            });
        }

        foreach (var p in r.PaymentSchedules)
        {
            entity.PaymentSchedules.Add(new QuotePaymentSchedule
            {
                Id = p.Id is { } pid && pid != Guid.Empty ? pid : EntityBase.NewId(),
                CompanyId = CompanyId,
                QuoteId = entity.Id,
                InstallmentNumber = p.InstallmentNumber,
                Title = p.Title.Trim(),
                PercentageBps = p.PercentageBps,
                DueAmountMinor = p.DueAmountMinor,
                PaidAmountMinor = 0,
                DueDateUtc = p.DueDateUtc,
                Status = PaymentScheduleStatus.PENDIENTE
            });
        }
    }

    private static string BuildSnapshotJson(
        Quote q,
        Domain.Entities.Settings.BusinessProfile profile,
        Domain.Entities.Clients.Client client,
        DateTime capturedAtUtc)
    {
        var snapshot = new
        {
            schemaVersion = "1.0.0",
            capturedAtUtc,
            quoteMeta = new
            {
                q.Id,
                q.LocalCode,
                q.QuoteNumber,
                q.ProjectName,
                q.ProjectAddress,
                q.IssuedAtUtc,
                q.ValidUntilUtc,
                q.ValidityDays,
                q.Notes,
                q.IsDemo
            },
            issuerProfile = new
            {
                profile.TradeName,
                profile.LegalName,
                profile.TaxIdLabel,
                profile.TaxIdNumber,
                profile.LogoUrl,
                profile.SignatureUrl,
                profile.Phone,
                profile.WhatsApp,
                profile.Email,
                profile.Address,
                profile.Website,
                profile.ManagerName,
                profile.ManagerTitle,
                profile.BrandPrimaryHex,
                profile.PdfPreferencesJson
            },
            client = new
            {
                client.Id,
                client.DocumentType,
                client.DocumentNumber,
                client.Name,
                client.Phone,
                client.Email,
                client.Address
            },
            dimensions = q.Dimensions.OrderBy(d => d.DisplayOrder).Select(d => new
            {
                d.Key,
                d.Label,
                d.Unit,
                d.Value
            }),
            currencyConfig = new { q.CurrencyIso, q.CurrencyDecimals },
            taxConfig = new { q.TaxMode, q.TaxRateBps },
            items = q.Items.OrderBy(i => i.DisplayOrder).Select(i => new
            {
                i.Id,
                i.Name,
                type = i.ConceptType,
                i.Unit,
                i.IsIncluded,
                i.IsManual,
                i.IsQuantityManual,
                i.FormulaUsed,
                baseQty = i.BaseQuantity,
                wastePercent = i.WasteBps / 100m,
                finalQty = i.FinalQuantity,
                i.CatalogPurchasePriceMinor,
                i.OriginalUnitPriceMinor,
                i.AppliedUnitPriceMinor,
                i.LineGrossMinor,
                i.LineDiscountMinor,
                i.LineNetMinor,
                i.TaxAffectation
            }),
            globalDiscount = new
            {
                q.GlobalDiscountType,
                q.GlobalDiscountBps,
                q.GlobalDiscountMinor
            },
            totals = new
            {
                q.SubtotalMinor,
                q.LineDiscountTotalMinor,
                q.GlobalDiscountMinor,
                q.AdditionalChargesMinor,
                q.TaxableBaseMinor,
                q.TaxAmountMinor,
                q.TotalFinalMinor
            },
            paymentSchedule = q.PaymentSchedules.OrderBy(p => p.InstallmentNumber).Select(p => new
            {
                p.Id,
                p.InstallmentNumber,
                p.Title,
                p.PercentageBps,
                p.DueAmountMinor,
                p.DueDateUtc
            }),
            conditions = q.Conditions.OrderBy(c => c.DisplayOrder).Select(c => new
            {
                c.Title,
                c.Body
            }),
            demoDiscrepancyNotice = q.IsDemo
                ? "Total calculado real: S/ 13,407.00 — Diferencia de +S/ 200.00 respecto al total de referencia del documento (S/ 13,207.00) correspondiente al transporte."
                : null
        };

        return JsonSerializer.Serialize(snapshot, JsonDefaults.Options);
    }
}
