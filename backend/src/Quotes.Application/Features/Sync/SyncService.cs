using System.Text.Json;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Application.Features.CashFlow;
using Quotes.Application.Features.Catalog;
using Quotes.Application.Features.Clients;
using Quotes.Application.Features.Quotes;
using Quotes.Application.Features.Receipts;
using Quotes.Application.Features.Settings;
using Quotes.Application.Features.Templates;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Sync;
using Quotes.Domain.Enums;

namespace Quotes.Application.Features.Sync;

public sealed record SyncPushOperation(
    Guid IdempotencyKey,
    string EntityType,
    Guid EntityId,
    string Operation,
    int BaseVersion,
    DateTime CreatedAtUtc,
    JsonElement Payload);

public sealed record SyncPushRequest(
    Guid DeviceId,
    DateTime ClientTimestampUtc,
    IReadOnlyList<SyncPushOperation> Operations);

public sealed record SyncReconciliationDto(
    string? QuoteNumber,
    string? SeriesCode,
    long? Correlative,
    string? FullNumber,
    string? HashCode,
    string? QrPayload,
    string? TaxStatus,
    string? SnapshotJson);

public sealed record SyncOperationResult(
    Guid IdempotencyKey,
    Guid EntityId,
    string Status,
    int ServerVersion,
    SyncReconciliationDto? Reconciliation,
    string? ErrorCode,
    string? ErrorMessage);

public sealed record SyncPushResponse(
    DateTime ServerTimestampUtc,
    IReadOnlyList<SyncOperationResult> Results);

public sealed record SyncPullChanges(
    IReadOnlyList<BusinessProfileDto> BusinessProfiles,
    IReadOnlyList<CommercialConditionDto> CommercialConditions,
    IReadOnlyList<CategoryDto> Categories,
    IReadOnlyList<ProductDto> Products,
    IReadOnlyList<ClientDto> Clients,
    IReadOnlyList<DocumentSeriesDto> DocumentSeries,
    IReadOnlyList<ServiceTemplateDto> ServiceTemplates,
    IReadOnlyList<QuoteDto> Quotes,
    IReadOnlyList<QuotePaymentScheduleDto> QuotePaymentSchedules,
    IReadOnlyList<FinancialAccountDto> FinancialAccounts,
    IReadOnlyList<CashCategoryDto> CashCategories,
    IReadOnlyList<CashSessionDto> CashSessions,
    IReadOnlyList<CashMovementDto> CashMovements,
    IReadOnlyList<ReceiptDto> Receipts);

public sealed record SyncPullResponse(
    DateTime ServerTimestampUtc,
    bool HasMore,
    DateTime NextCursorUtc,
    Guid? NextCursorId,
    SyncPullChanges Changes);

public sealed class SyncPushRequestValidator : AbstractValidator<SyncPushRequest>
{
    public SyncPushRequestValidator()
    {
        RuleFor(x => x.DeviceId).NotEmpty().WithMessage("El identificador de dispositivo es obligatorio.");
        RuleFor(x => x.Operations).NotNull().WithMessage("La lista de operaciones es obligatoria.");
        RuleFor(x => x.Operations.Count).LessThanOrEqualTo(200)
            .WithMessage("No se pueden enviar mas de 200 operaciones por lote.");
    }
}

/// <summary>
/// Servicio de sincronizacion Offline-First completo: maestros, plantillas, presupuestos,
/// flujo de caja append-only y emision/reconciliacion de comprobantes.
/// </summary>
public sealed class SyncService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _currentUser;
    private readonly IDateTimeProvider _clock;
    private readonly IValidator<SyncPushRequest> _pushValidator;
    private readonly BusinessProfileService _businessProfiles;
    private readonly CommercialConditionsService _conditions;
    private readonly CategoriesService _categories;
    private readonly ProductsService _products;
    private readonly ClientsService _clients;
    private readonly DocumentSeriesService _documentSeries;
    private readonly TemplatesService _templates;
    private readonly QuotesService _quotes;
    private readonly CashFlowService _cashFlow;
    private readonly ReceiptsService _receipts;

    public SyncService(
        IAppDbContext db,
        ICurrentUser currentUser,
        IDateTimeProvider clock,
        IValidator<SyncPushRequest> pushValidator,
        BusinessProfileService businessProfiles,
        CommercialConditionsService conditions,
        CategoriesService categories,
        ProductsService products,
        ClientsService clients,
        DocumentSeriesService documentSeries,
        TemplatesService templates,
        QuotesService quotes,
        CashFlowService cashFlow,
        ReceiptsService receipts)
    {
        _db = db;
        _currentUser = currentUser;
        _clock = clock;
        _pushValidator = pushValidator;
        _businessProfiles = businessProfiles;
        _conditions = conditions;
        _categories = categories;
        _products = products;
        _clients = clients;
        _documentSeries = documentSeries;
        _templates = templates;
        _quotes = quotes;
        _cashFlow = cashFlow;
        _receipts = receipts;
    }

    public async Task<SyncPushResponse> PushAsync(SyncPushRequest request, CancellationToken ct)
    {
        await _pushValidator.ValidateAndThrowAsync(request, ct);

        var companyId = _currentUser.CompanyId
                        ?? throw AppException.Unauthorized("TENANT_REQUIRED", "No se pudo identificar la empresa del usuario.");
        var role = _currentUser.Role
                   ?? throw AppException.Unauthorized("ROLE_REQUIRED", "No se pudo identificar el rol del usuario.");

        var results = new List<SyncOperationResult>(request.Operations.Count);

        foreach (var op in request.Operations)
        {
            var result = await ProcessOperationAsync(companyId, role, request.DeviceId, op, ct);
            results.Add(result);
        }

        return new SyncPushResponse(_clock.UtcNow, results);
    }

    private async Task<SyncOperationResult> ProcessOperationAsync(
        Guid companyId,
        UserRole role,
        Guid deviceId,
        SyncPushOperation op,
        CancellationToken ct)
    {
        if (op.IdempotencyKey == Guid.Empty || op.EntityId == Guid.Empty)
        {
            return Rejected(op, "INVALID_SYNC_IDS", "La clave de idempotencia y el identificador de entidad son obligatorios.");
        }

        var processed = await _db.SyncProcessedKeys.AsNoTracking()
            .FirstOrDefaultAsync(k => k.IdempotencyKey == op.IdempotencyKey && k.CompanyId == companyId, ct);

        if (processed is not null)
        {
            var cached = JsonSerializer.Deserialize<SyncOperationResult>(processed.ResponseJson, JsonDefaults.Options);
            if (cached is not null)
            {
                return cached with { Status = "ALREADY_PROCESSED" };
            }
        }

        if (!HasPermission(role, op.EntityType, op.Operation))
        {
            return Rejected(op, "FORBIDDEN", $"Tu rol no tiene permisos para modificar '{op.EntityType}'.");
        }

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            var (serverVersion, reconciliation) = await ApplyOperationAsync(op, ct);

            var applied = new SyncOperationResult(
                op.IdempotencyKey,
                op.EntityId,
                "APPLIED",
                serverVersion,
                reconciliation,
                null,
                null);

            _db.SyncProcessedKeys.Add(new SyncProcessedKey
            {
                IdempotencyKey = op.IdempotencyKey,
                CompanyId = companyId,
                DeviceId = deviceId,
                ProcessedAtUtc = _clock.UtcNow,
                ResponseJson = JsonSerializer.Serialize(applied, JsonDefaults.Options)
            });

            await _db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return applied;
        }
        catch (AppException ex) when (ex.ErrorCode == "VERSION_CONFLICT")
        {
            await tx.RollbackAsync(ct);
            _db.ChangeTracker.Clear();
            return new SyncOperationResult(op.IdempotencyKey, op.EntityId, "CONFLICT", 0, null, ex.ErrorCode, ex.Message);
        }
        catch (ValidationException ex)
        {
            await tx.RollbackAsync(ct);
            _db.ChangeTracker.Clear();
            var detalle = string.Join(" ", ex.Errors.Select(e => e.ErrorMessage).Distinct());
            return Rejected(op, "VALIDATION_ERROR", string.IsNullOrWhiteSpace(detalle) ? "Los datos enviados no son validos." : detalle);
        }
        catch (AppException ex)
        {
            await tx.RollbackAsync(ct);
            _db.ChangeTracker.Clear();
            return Rejected(op, ex.ErrorCode, ex.Message);
        }
        catch (DomainException ex)
        {
            await tx.RollbackAsync(ct);
            _db.ChangeTracker.Clear();
            return Rejected(op, ex.ErrorCode, ex.Message);
        }
        catch (JsonException)
        {
            await tx.RollbackAsync(ct);
            _db.ChangeTracker.Clear();
            return Rejected(op, "INVALID_PAYLOAD", "El formato JSON de la operacion no es valido.");
        }
    }

    private async Task<(int ServerVersion, SyncReconciliationDto? Reconciliation)> ApplyOperationAsync(
        SyncPushOperation op,
        CancellationToken ct)
    {
        var baseVersion = op.BaseVersion > 0 ? op.BaseVersion : (int?)null;
        var operation = op.Operation.Trim().ToUpperInvariant();

        switch (op.EntityType)
        {
            case "BusinessProfile":
                if (operation != "UPSERT")
                    throw AppException.BadRequest("UNSUPPORTED_OPERATION", "BusinessProfile solo admite UPSERT.");
                return ((await _businessProfiles.UpdateFromSyncAsync(op.EntityId, DeserializePayload<BusinessProfileUpdateRequest>(op.Payload), baseVersion, ct)).Version, null);

            case "CommercialCondition":
                if (operation == "SOFT_DELETE")
                    return (await _conditions.DeleteAsync(op.EntityId, baseVersion, tolerateMissing: true, ct), null);
                return ((await _conditions.UpsertAsync(op.EntityId, DeserializePayload<CommercialConditionUpsertRequest>(op.Payload), baseVersion, ct)).Version, null);

            case "Category":
                if (operation == "SOFT_DELETE")
                    return (await _categories.DeleteAsync(op.EntityId, baseVersion, tolerateMissing: true, ct), null);
                return ((await _categories.UpsertAsync(op.EntityId, DeserializePayload<CategoryUpsertRequest>(op.Payload), baseVersion, ct)).Version, null);

            case "Product":
                if (operation == "SOFT_DELETE")
                    return (await _products.DeleteAsync(op.EntityId, baseVersion, tolerateMissing: true, ct), null);
                return ((await _products.UpsertAsync(op.EntityId, DeserializePayload<ProductUpsertRequest>(op.Payload), baseVersion, ct)).Version, null);

            case "Client":
                if (operation == "SOFT_DELETE")
                    return (await _clients.DeleteAsync(op.EntityId, baseVersion, tolerateMissing: true, ct), null);
                return ((await _clients.UpsertAsync(op.EntityId, DeserializePayload<ClientUpsertRequest>(op.Payload), baseVersion, ct)).Version, null);

            case "DocumentSeries":
                return ((await _documentSeries.UpsertAsync(op.EntityId, DeserializePayload<DocumentSeriesUpsertRequest>(op.Payload), baseVersion, ct)).Version, null);

            case "ServiceTemplate":
                if (operation == "SOFT_DELETE")
                    return (await _templates.DeleteAsync(op.EntityId, baseVersion, tolerateMissing: true, ct), null);
                return ((await _templates.UpsertAsync(op.EntityId, DeserializePayload<ServiceTemplateUpsertRequest>(op.Payload), baseVersion, ct)).Version, null);

            case "Quote":
                if (operation == "SOFT_DELETE")
                    return (await _quotes.DeleteAsync(op.EntityId, baseVersion, tolerateMissing: true, ct), null);
                if (operation == "EMIT_QUOTE")
                {
                    var emitted = await _quotes.EmitFromSyncAsync(op.EntityId, DeserializePayload<QuoteUpsertRequest>(op.Payload), ct);
                    return (emitted.Version, new SyncReconciliationDto(emitted.QuoteNumber, null, null, null, null, null, null, emitted.SnapshotJson));
                }
                if (operation == "SET_QUOTE_STATUS")
                {
                    var statusReq = DeserializePayload<QuoteStatusRequest>(op.Payload);
                    var updated = await _quotes.ChangeStatusAsync(op.EntityId, statusReq.Status, ct);
                    return (updated.Version, null);
                }
                return ((await _quotes.UpsertAsync(op.EntityId, DeserializePayload<QuoteUpsertRequest>(op.Payload), baseVersion, ct)).Version, null);

            case "FinancialAccount":
                return ((await _cashFlow.UpsertAccountAsync(op.EntityId, DeserializePayload<FinancialAccountUpsertRequest>(op.Payload), baseVersion, ct)).Version, null);

            case "CashCategory":
                return ((await _cashFlow.UpsertCategoryAsync(op.EntityId, DeserializePayload<CashCategoryUpsertRequest>(op.Payload), ct)).Version, null);

            case "CashSession":
                if (operation == "OPEN_CASH_SESSION")
                    return ((await _cashFlow.OpenSessionAsync(op.EntityId, DeserializePayload<OpenCashSessionRequest>(op.Payload), ct)).Version, null);
                if (operation == "CLOSE_CASH_SESSION")
                    return ((await _cashFlow.CloseSessionAsync(op.EntityId, DeserializePayload<CloseCashSessionRequest>(op.Payload), ct)).Version, null);
                throw AppException.BadRequest("UNSUPPORTED_OPERATION", $"Operacion '{op.Operation}' no soportada en CashSession.");

            case "CashMovement":
                if (operation == "CREATE_CASH_MOVEMENT")
                    return ((await _cashFlow.CreateMovementAsync(op.EntityId, DeserializePayload<CreateCashMovementRequest>(op.Payload), ct)).Version, null);
                if (operation == "REVERSE_CASH_MOVEMENT")
                    return ((await _cashFlow.ReverseMovementAsync(op.EntityId, DeserializePayload<ReverseCashMovementRequest>(op.Payload), ct)).Version, null);
                if (operation == "TRANSFER_CASH")
                {
                    var transferred = await _cashFlow.TransferAsync(DeserializePayload<TransferCashRequest>(op.Payload), ct);
                    return (transferred[0].Version, null);
                }
                throw AppException.BadRequest("UNSUPPORTED_OPERATION", $"Operacion '{op.Operation}' no soportada en CashMovement.");

            case "Receipt":
                if (operation == "EMIT_RECEIPT")
                {
                    var emitted = await _receipts.EmitAsync(op.EntityId, DeserializePayload<EmitReceiptRequest>(op.Payload), ct);
                    return (emitted.Version, new SyncReconciliationDto(null, emitted.SeriesCode, emitted.Correlative, emitted.FullNumber, emitted.HashCode, emitted.QrPayload, emitted.TaxStatus.ToString(), emitted.SnapshotJson));
                }
                if (operation == "ISSUE_CREDIT_NOTE")
                {
                    var ncPayload = DeserializePayload<SyncCreditNotePayload>(op.Payload);
                    var nc = await _receipts.IssueCreditNoteAsync(ncPayload.ReferenceReceiptId, op.EntityId, ncPayload.Request, ct);
                    return (nc.Version, new SyncReconciliationDto(null, nc.SeriesCode, nc.Correlative, nc.FullNumber, nc.HashCode, nc.QrPayload, nc.TaxStatus.ToString(), nc.SnapshotJson));
                }
                if (operation == "VOID_RECEIPT")
                {
                    var voided = await _receipts.VoidReceiptAsync(op.EntityId, DeserializePayload<VoidReceiptRequest>(op.Payload), ct);
                    return (voided.Version, null);
                }
                throw AppException.BadRequest("UNSUPPORTED_OPERATION", $"Operacion '{op.Operation}' no soportada en Receipt.");

            default:
                throw AppException.BadRequest("UNSUPPORTED_ENTITY_TYPE", $"El tipo de entidad '{op.EntityType}' no es sincronizable.");
        }
    }

    private sealed record SyncCreditNotePayload(Guid ReferenceReceiptId, IssueCreditNoteRequest Request);

    private static T DeserializePayload<T>(JsonElement payload)
    {
        var dto = payload.Deserialize<T>(JsonDefaults.Options);
        return dto ?? throw AppException.BadRequest("INVALID_PAYLOAD", "El payload de sincronizacion esta vacio.");
    }

    private static bool HasPermission(UserRole role, string entityType, string operation)
    {
        if (role == UserRole.Admin) return true;
        if (role == UserRole.Cajero)
        {
            if (entityType is "CashSession" or "CashMovement" or "Receipt") return true;
            if (entityType == "Quote" && operation.Equals("SET_QUOTE_STATUS", StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }
        if (role == UserRole.Cotizador)
        {
            if (entityType is "Client" or "Quote") return true;
            if (entityType == "CashMovement" && operation.Equals("CREATE_CASH_MOVEMENT", StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }
        return false;
    }

    private static SyncOperationResult Rejected(SyncPushOperation op, string errorCode, string message) =>
        new(op.IdempotencyKey, op.EntityId, "REJECTED_VALIDATION", 0, null, errorCode, message);

    public async Task<SyncPullResponse> PullAsync(DateTime? cursor, Guid? afterId, int limit, CancellationToken ct)
    {
        var companyId = _currentUser.CompanyId
                        ?? throw AppException.Unauthorized("TENANT_REQUIRED", "No se pudo identificar la empresa del usuario.");

        var cursorUtc = cursor.HasValue
            ? DateTime.SpecifyKind(cursor.Value, DateTimeKind.Utc)
            : new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        limit = Math.Clamp(limit, 1, 500);
        var perTableTake = limit + 1;

        var bpHeaders = await FetchHeadersAsync(_db.BusinessProfiles.IgnoreQueryFilters(), "BusinessProfile", companyId, cursorUtc, perTableTake, ct);
        var ccHeaders = await FetchHeadersAsync(_db.CommercialConditions.IgnoreQueryFilters(), "CommercialCondition", companyId, cursorUtc, perTableTake, ct);
        var catHeaders = await FetchHeadersAsync(_db.Categories.IgnoreQueryFilters(), "Category", companyId, cursorUtc, perTableTake, ct);
        var prodHeaders = await FetchHeadersAsync(_db.Products.IgnoreQueryFilters(), "Product", companyId, cursorUtc, perTableTake, ct);
        var cliHeaders = await FetchHeadersAsync(_db.Clients.IgnoreQueryFilters(), "Client", companyId, cursorUtc, perTableTake, ct);
        var serHeaders = await FetchHeadersAsync(_db.DocumentSeries.IgnoreQueryFilters(), "DocumentSeries", companyId, cursorUtc, perTableTake, ct);
        var tplHeaders = await FetchHeadersAsync(_db.ServiceTemplates.IgnoreQueryFilters(), "ServiceTemplate", companyId, cursorUtc, perTableTake, ct);
        var quoteHeaders = await FetchHeadersAsync(_db.Quotes.IgnoreQueryFilters(), "Quote", companyId, cursorUtc, perTableTake, ct);
        var qpsHeaders = await FetchHeadersAsync(_db.QuotePaymentSchedules.IgnoreQueryFilters(), "QuotePaymentSchedule", companyId, cursorUtc, perTableTake, ct);
        var accHeaders = await FetchHeadersAsync(_db.FinancialAccounts.IgnoreQueryFilters(), "FinancialAccount", companyId, cursorUtc, perTableTake, ct);
        var ccatHeaders = await FetchHeadersAsync(_db.CashCategories.IgnoreQueryFilters(), "CashCategory", companyId, cursorUtc, perTableTake, ct);
        var csHeaders = await FetchHeadersAsync(_db.CashSessions.IgnoreQueryFilters(), "CashSession", companyId, cursorUtc, perTableTake, ct);
        var cmHeaders = await FetchHeadersAsync(_db.CashMovements.IgnoreQueryFilters(), "CashMovement", companyId, cursorUtc, perTableTake, ct);
        var recHeaders = await FetchHeadersAsync(_db.Receipts.IgnoreQueryFilters(), "Receipt", companyId, cursorUtc, perTableTake, ct);

        var merged = bpHeaders
            .Concat(ccHeaders).Concat(catHeaders).Concat(prodHeaders).Concat(cliHeaders).Concat(serHeaders)
            .Concat(tplHeaders).Concat(quoteHeaders).Concat(qpsHeaders)
            .Concat(accHeaders).Concat(ccatHeaders).Concat(csHeaders).Concat(cmHeaders).Concat(recHeaders)
            .Where(h => h.UpdatedAtUtc > cursorUtc || (afterId.HasValue && h.UpdatedAtUtc == cursorUtc && CompareGuidLex(h.Id, afterId.Value) > 0))
            .OrderBy(h => h.UpdatedAtUtc)
            .ThenBy(h => h.Id.ToString("D"), StringComparer.Ordinal)
            .ToList();

        var hasMore = merged.Count > limit;
        var page = hasMore ? merged.Take(limit).ToList() : merged;

        List<Guid> IdsOf(string type) => page.Where(x => x.EntityType == type).Select(x => x.Id).ToList();

        var bpIds = IdsOf("BusinessProfile");
        var ccIds = IdsOf("CommercialCondition");
        var catIds = IdsOf("Category");
        var prodIds = IdsOf("Product");
        var cliIds = IdsOf("Client");
        var serIds = IdsOf("DocumentSeries");
        var tplIds = IdsOf("ServiceTemplate");
        var quoteIds = IdsOf("Quote");
        var qpsIds = IdsOf("QuotePaymentSchedule");
        var accIds = IdsOf("FinancialAccount");
        var ccatIds = IdsOf("CashCategory");
        var csIds = IdsOf("CashSession");
        var cmIds = IdsOf("CashMovement");
        var recIds = IdsOf("Receipt");

        var bps = bpIds.Count == 0 ? [] : (await _db.BusinessProfiles.IgnoreQueryFilters().AsNoTracking().Where(x => x.CompanyId == companyId && bpIds.Contains(x.Id)).ToListAsync(ct)).Select(BusinessProfileDto.From).ToList();
        var ccs = ccIds.Count == 0 ? [] : (await _db.CommercialConditions.IgnoreQueryFilters().AsNoTracking().Where(x => x.CompanyId == companyId && ccIds.Contains(x.Id)).ToListAsync(ct)).Select(CommercialConditionDto.From).ToList();
        var cats = catIds.Count == 0 ? [] : (await _db.Categories.IgnoreQueryFilters().AsNoTracking().Where(x => x.CompanyId == companyId && catIds.Contains(x.Id)).ToListAsync(ct)).Select(CategoryDto.From).ToList();
        var prods = prodIds.Count == 0 ? [] : (await _db.Products.IgnoreQueryFilters().AsNoTracking().Where(x => x.CompanyId == companyId && prodIds.Contains(x.Id)).ToListAsync(ct)).Select(ProductDto.From).ToList();
        var clis = cliIds.Count == 0 ? [] : (await _db.Clients.IgnoreQueryFilters().AsNoTracking().Where(x => x.CompanyId == companyId && cliIds.Contains(x.Id)).ToListAsync(ct)).Select(ClientDto.From).ToList();
        var sers = serIds.Count == 0 ? [] : (await _db.DocumentSeries.IgnoreQueryFilters().AsNoTracking().Where(x => x.CompanyId == companyId && serIds.Contains(x.Id)).ToListAsync(ct)).Select(DocumentSeriesDto.From).ToList();
        var tpls = tplIds.Count == 0 ? [] : (await _db.ServiceTemplates.IgnoreQueryFilters().AsNoTracking().Include(t => t.Variables).Include(t => t.Items).Include(t => t.Dependencies).Include(t => t.Conditions).Where(x => x.CompanyId == companyId && tplIds.Contains(x.Id)).ToListAsync(ct)).Select(ServiceTemplateDto.From).ToList();
        var quotes = quoteIds.Count == 0 ? [] : (await _db.Quotes.IgnoreQueryFilters().AsNoTracking().Include(q => q.Dimensions).Include(q => q.Items).Include(q => q.Conditions).Include(q => q.PaymentSchedules).Where(x => x.CompanyId == companyId && quoteIds.Contains(x.Id)).ToListAsync(ct)).Select(QuoteDto.From).ToList();
        var qps = qpsIds.Count == 0 ? [] : (await _db.QuotePaymentSchedules.IgnoreQueryFilters().AsNoTracking().Where(x => x.CompanyId == companyId && qpsIds.Contains(x.Id)).ToListAsync(ct)).Select(p => new QuotePaymentScheduleDto(p.Id, p.QuoteId, p.InstallmentNumber, p.Title, p.PercentageBps, p.DueAmountMinor, p.PaidAmountMinor, p.DueDateUtc, p.Status, p.Version, p.UpdatedAtUtc, p.DeletedAtUtc)).ToList();

        var accs = new List<FinancialAccountDto>();
        if (accIds.Count > 0)
        {
            var accRows = await _db.FinancialAccounts.IgnoreQueryFilters().AsNoTracking().Where(x => x.CompanyId == companyId && accIds.Contains(x.Id)).ToListAsync(ct);
            foreach (var a in accRows)
            {
                var bal = await _cashFlow.ComputeAccountBalanceAsync(a.Id, a.InitialBalanceMinor, ct);
                accs.Add(new FinancialAccountDto(a.Id, a.Name, a.AccountType, a.BankOrProviderName, a.AccountNumberOrAlias, a.CurrencyIso, a.InitialBalanceMinor, bal, a.RequiresCashSession, a.AllowOverdraft, a.IsActive, a.DisplayOrder, a.IsDemo, a.Version, a.UpdatedAtUtc, a.DeletedAtUtc));
            }
        }

        var ccats = ccatIds.Count == 0 ? [] : (await _db.CashCategories.IgnoreQueryFilters().AsNoTracking().Where(x => x.CompanyId == companyId && ccatIds.Contains(x.Id)).ToListAsync(ct)).Select(CashCategoryDto.From).ToList();
        var css = csIds.Count == 0 ? [] : (await _db.CashSessions.IgnoreQueryFilters().AsNoTracking().Where(x => x.CompanyId == companyId && csIds.Contains(x.Id)).ToListAsync(ct)).Select(CashSessionDto.From).ToList();
        var cms = cmIds.Count == 0 ? [] : (await _db.CashMovements.IgnoreQueryFilters().AsNoTracking().Where(x => x.CompanyId == companyId && cmIds.Contains(x.Id)).ToListAsync(ct)).Select(CashMovementDto.From).ToList();
        var recs = recIds.Count == 0 ? [] : (await _db.Receipts.IgnoreQueryFilters().AsNoTracking().Include(r => r.Items).Include(r => r.Payments).Where(x => x.CompanyId == companyId && recIds.Contains(x.Id)).ToListAsync(ct)).Select(ReceiptDto.From).ToList();

        var last = page.LastOrDefault();
        var nextCursorUtc = last?.UpdatedAtUtc ?? cursorUtc;
        Guid? nextCursorId = last?.Id ?? afterId;

        return new SyncPullResponse(
            _clock.UtcNow,
            hasMore,
            nextCursorUtc,
            nextCursorId,
            new SyncPullChanges(bps, ccs, cats, prods, clis, sers, tpls, quotes, qps, accs, ccats, css, cms, recs));
    }

    private static async Task<List<SyncHeader>> FetchHeadersAsync<T>(
        IQueryable<T> query,
        string entityType,
        Guid companyId,
        DateTime cursorUtc,
        int take,
        CancellationToken ct) where T : SyncEntityBase
    {
        return await query.AsNoTracking()
            .Where(e => e.CompanyId == companyId && e.UpdatedAtUtc >= cursorUtc)
            .OrderBy(e => e.UpdatedAtUtc)
            .ThenBy(e => e.Id)
            .Take(take)
            .Select(e => new SyncHeader(e.UpdatedAtUtc, e.Id, entityType))
            .ToListAsync(ct);
    }

    private static int CompareGuidLex(Guid a, Guid b) =>
        string.Compare(a.ToString("D"), b.ToString("D"), StringComparison.Ordinal);

    private sealed record SyncHeader(DateTime UpdatedAtUtc, Guid Id, string EntityType);
}
