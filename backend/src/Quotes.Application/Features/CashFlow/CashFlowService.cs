using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Application.Features.Integrations;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.CashFlow;
using Quotes.Domain.Enums;
using Quotes.Domain.Services.CashFlow;
using Quotes.Domain.Services.Validation;

namespace Quotes.Application.Features.CashFlow;

public sealed record FinancialAccountUpsertRequest(
    string Name,
    FinancialAccountType AccountType,
    string? BankOrProviderName,
    string? AccountNumberOrAlias,
    string CurrencyIso,
    long InitialBalanceMinor,
    bool RequiresCashSession,
    bool AllowOverdraft,
    bool IsActive,
    int DisplayOrder,
    bool IsDemo);

public sealed record FinancialAccountDto(
    Guid Id,
    string Name,
    FinancialAccountType AccountType,
    string? BankOrProviderName,
    string? AccountNumberOrAlias,
    string CurrencyIso,
    long InitialBalanceMinor,
    long CurrentBalanceMinor,
    bool RequiresCashSession,
    bool AllowOverdraft,
    bool IsActive,
    int DisplayOrder,
    bool IsDemo,
    int Version,
    DateTime UpdatedAtUtc,
    DateTime? DeletedAtUtc);

public sealed record CashCategoryUpsertRequest(string Name, CashMovementType MovementType, bool IsProjectCost, bool IsActive);

public sealed record CashCategoryDto(Guid Id, string Name, CashMovementType MovementType, bool IsProjectCost, bool IsSystem,
    bool IsActive, int Version, DateTime UpdatedAtUtc, DateTime? DeletedAtUtc)
{
    public static CashCategoryDto From(CashCategory c) => new(c.Id, c.Name, c.MovementType, c.IsProjectCost, c.IsSystem, c.IsActive, c.Version, c.UpdatedAtUtc, c.DeletedAtUtc);
}

public sealed record OpenCashSessionRequest(Guid FinancialAccountId, long OpeningAmountMinor, string? OpeningDenominationsJson, string? OpeningNotes, bool ConfirmOpeningVariance);
public sealed record CloseCashSessionRequest(long DeclaredClosingAmountMinor, string? ClosingDenominationsJson, string? ClosingNotes);

public sealed record CashSessionDto(
    Guid Id,
    Guid FinancialAccountId,
    Guid OpenedByUserId,
    Guid? ClosedByUserId,
    DateTime OpenedAtUtc,
    DateTime? ClosedAtUtc,
    long OpeningAmountMinor,
    long OpeningVarianceMinor,
    string? OpeningDenominationsJson,
    long ExpectedClosingAmountMinor,
    long? DeclaredClosingAmountMinor,
    long? DiscrepancyMinor,
    string? ClosingDenominationsJson,
    CashSessionStatus Status,
    string? OpeningNotes,
    string? ClosingNotes,
    int Version,
    DateTime UpdatedAtUtc,
    DateTime? DeletedAtUtc)
{
    public static CashSessionDto From(CashSession s) => new(s.Id, s.FinancialAccountId, s.OpenedByUserId, s.ClosedByUserId, s.OpenedAtUtc, s.ClosedAtUtc, s.OpeningAmountMinor, s.OpeningVarianceMinor, s.OpeningDenominationsJson, s.ExpectedClosingAmountMinor, s.DeclaredClosingAmountMinor, s.DiscrepancyMinor, s.ClosingDenominationsJson, s.Status, s.OpeningNotes, s.ClosingNotes, s.Version, s.UpdatedAtUtc, s.DeletedAtUtc);
}

public sealed record CreateCashMovementRequest(
    Guid FinancialAccountId,
    Guid? CashSessionId,
    Guid CategoryId,
    CashMovementType MovementType,
    PaymentMethod PaymentMethod,
    long AmountMinor,
    decimal? ExchangeRate,
    long? AppliedQuoteAmountMinor,
    DateTime? OccurredAtUtc,
    string Description,
    string? ReferenceNumber,
    Guid? QuoteId,
    Guid? QuotePaymentScheduleId,
    Guid? ClientId,
    string? SupplierName,
    string? AttachmentUrl,
    bool IsDemo);

public sealed record TransferCashRequest(
    Guid SourceAccountId,
    Guid TargetAccountId,
    Guid? SourceCashSessionId,
    Guid? TargetCashSessionId,
    long AmountMinor,
    string Description,
    string? ReferenceNumber,
    DateTime? OccurredAtUtc);

public sealed record ReverseCashMovementRequest(string ReversalReason, Guid? CashSessionId);

public sealed record CollectQuoteRequest(
    Guid FinancialAccountId,
    Guid? CashSessionId,
    Guid? ScheduleId,
    PaymentMethod PaymentMethod,
    long AmountMinor,
    decimal? ExchangeRate,
    string? ReferenceNumber,
    string? Notes);

public sealed record CashMovementDto(
    Guid Id,
    Guid FinancialAccountId,
    Guid? CashSessionId,
    Guid CategoryId,
    CashMovementType MovementType,
    PaymentMethod PaymentMethod,
    long AmountMinor,
    string CurrencyIso,
    decimal? ExchangeRate,
    long? AppliedQuoteAmountMinor,
    DateTime OccurredAtUtc,
    string Description,
    string? ReferenceNumber,
    Guid? QuoteId,
    Guid? QuotePaymentScheduleId,
    Guid? ReceiptId,
    Guid? ClientId,
    string? SupplierName,
    Guid? TransferGroupId,
    Guid? ReversalOfMovementId,
    string? ReversalReason,
    CashMovementStatus Status,
    string? AttachmentUrl,
    Guid CreatedByUserId,
    bool IsDemo,
    int Version,
    DateTime UpdatedAtUtc,
    DateTime? DeletedAtUtc)
{
    public static CashMovementDto From(CashMovement m) => new(m.Id, m.FinancialAccountId, m.CashSessionId, m.CategoryId, m.MovementType, m.PaymentMethod, m.AmountMinor, m.CurrencyIso, m.ExchangeRate, m.AppliedQuoteAmountMinor, m.OccurredAtUtc, m.Description, m.ReferenceNumber, m.QuoteId, m.QuotePaymentScheduleId, m.ReceiptId, m.ClientId, m.SupplierName, m.TransferGroupId, m.ReversalOfMovementId, m.ReversalReason, m.Status, m.AttachmentUrl, m.CreatedByUserId, m.IsDemo, m.Version, m.UpdatedAtUtc, m.DeletedAtUtc);
}

public sealed record ReceivableScheduleItemDto(
    Guid ScheduleId,
    Guid QuoteId,
    string QuoteCode,
    string ProjectName,
    Guid ClientId,
    string ClientName,
    string CurrencyIso,
    int InstallmentNumber,
    string Title,
    long DueAmountMinor,
    long PaidAmountMinor,
    long BalanceMinor,
    DateTime DueDateUtc,
    PaymentScheduleStatus Status);

public sealed class FinancialAccountUpsertRequestValidator : AbstractValidator<FinancialAccountUpsertRequest>
{
    public FinancialAccountUpsertRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(150);
        RuleFor(x => x.CurrencyIso).Must(CurrencyCatalog.IsSupported).WithMessage("Moneda no soportada.");
        RuleFor(x => x.InitialBalanceMinor).GreaterThanOrEqualTo(0);
    }
}

public sealed class CashCategoryUpsertRequestValidator : AbstractValidator<CashCategoryUpsertRequest>
{
    public CashCategoryUpsertRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(150);
    }
}

public sealed class CashFlowService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _currentUser;
    private readonly IDateTimeProvider _clock;
    private readonly IValidator<FinancialAccountUpsertRequest> _accountValidator;
    private readonly IValidator<CashCategoryUpsertRequest> _categoryValidator;

    public CashFlowService(
        IAppDbContext db,
        ICurrentUser currentUser,
        IDateTimeProvider clock,
        IValidator<FinancialAccountUpsertRequest> accountValidator,
        IValidator<CashCategoryUpsertRequest> categoryValidator)
    {
        _db = db;
        _currentUser = currentUser;
        _clock = clock;
        _accountValidator = accountValidator;
        _categoryValidator = categoryValidator;
    }

    private Guid CompanyId =>
        _currentUser.CompanyId ?? throw AppException.Unauthorized("TENANT_REQUIRED", "No se pudo identificar la empresa.");

    private Guid UserId =>
        _currentUser.UserId ?? throw AppException.Unauthorized("USER_REQUIRED", "No se pudo identificar el usuario.");

    public static bool IsInflowType(CashMovementType t) =>
        t is CashMovementType.INGRESO or CashMovementType.TRANSFERENCIA_ENTRADA or CashMovementType.AJUSTE_SOBRANTE;

    public async Task<long> ComputeAccountBalanceAsync(Guid accountId, long initialBalanceMinor, CancellationToken ct)
    {
        var movements = await _db.CashMovements.AsNoTracking()
            .Where(m => m.FinancialAccountId == accountId &&
                        (m.Status == CashMovementStatus.CONFIRMADO || m.Status == CashMovementStatus.EXTORNADO))
            .Select(m => new { m.MovementType, m.AmountMinor })
            .ToListAsync(ct);

        long balance = initialBalanceMinor;
        foreach (var m in movements)
        {
            balance += IsInflowType(m.MovementType) ? m.AmountMinor : -m.AmountMinor;
        }
        return balance;
    }

    public async Task<IReadOnlyList<FinancialAccountDto>> ListAccountsAsync(CancellationToken ct)
    {
        var accounts = await _db.FinancialAccounts.AsNoTracking()
            .OrderBy(a => a.DisplayOrder).ThenBy(a => a.Name)
            .ToListAsync(ct);

        var result = new List<FinancialAccountDto>(accounts.Count);
        foreach (var a in accounts)
        {
            var bal = await ComputeAccountBalanceAsync(a.Id, a.InitialBalanceMinor, ct);
            result.Add(new FinancialAccountDto(a.Id, a.Name, a.AccountType, a.BankOrProviderName, a.AccountNumberOrAlias, a.CurrencyIso, a.InitialBalanceMinor, bal, a.RequiresCashSession, a.AllowOverdraft, a.IsActive, a.DisplayOrder, a.IsDemo, a.Version, a.UpdatedAtUtc, a.DeletedAtUtc));
        }
        return result;
    }

    public async Task<FinancialAccountDto> UpsertAccountAsync(Guid? id, FinancialAccountUpsertRequest r, int? expectedVersion, CancellationToken ct)
    {
        await _accountValidator.ValidateAndThrowAsync(r, ct);
        var accountId = id ?? EntityBase.NewId();
        var existing = await _db.FinancialAccounts.FirstOrDefaultAsync(a => a.Id == accountId, ct);

        if (existing is null)
        {
            var created = new FinancialAccount
            {
                Id = accountId,
                CompanyId = CompanyId,
                Name = r.Name.Trim(),
                AccountType = r.AccountType,
                BankOrProviderName = string.IsNullOrWhiteSpace(r.BankOrProviderName) ? null : r.BankOrProviderName.Trim(),
                AccountNumberOrAlias = string.IsNullOrWhiteSpace(r.AccountNumberOrAlias) ? null : r.AccountNumberOrAlias.Trim(),
                CurrencyIso = r.CurrencyIso,
                InitialBalanceMinor = r.InitialBalanceMinor,
                RequiresCashSession = r.RequiresCashSession,
                AllowOverdraft = r.AllowOverdraft,
                IsActive = r.IsActive,
                DisplayOrder = r.DisplayOrder,
                IsDemo = r.IsDemo
            };
            _db.FinancialAccounts.Add(created);
            await _db.SaveChangesAsync(ct);
            return new FinancialAccountDto(created.Id, created.Name, created.AccountType, created.BankOrProviderName, created.AccountNumberOrAlias, created.CurrencyIso, created.InitialBalanceMinor, created.InitialBalanceMinor, created.RequiresCashSession, created.AllowOverdraft, created.IsActive, created.DisplayOrder, created.IsDemo, created.Version, created.UpdatedAtUtc, created.DeletedAtUtc);
        }

        if (expectedVersion.HasValue && expectedVersion.Value != existing.Version)
            throw AppException.VersionConflict(existing.Version);

        if (existing.CurrencyIso != r.CurrencyIso && await _db.CashMovements.AnyAsync(m => m.FinancialAccountId == existing.Id, ct))
            throw AppException.Conflict("ACCOUNT_CURRENCY_IMMUTABLE", "No se puede cambiar la moneda de una cuenta que ya tiene movimientos.");

        existing.Name = r.Name.Trim();
        existing.AccountType = r.AccountType;
        existing.BankOrProviderName = string.IsNullOrWhiteSpace(r.BankOrProviderName) ? null : r.BankOrProviderName.Trim();
        existing.AccountNumberOrAlias = string.IsNullOrWhiteSpace(r.AccountNumberOrAlias) ? null : r.AccountNumberOrAlias.Trim();
        existing.CurrencyIso = r.CurrencyIso;
        existing.InitialBalanceMinor = r.InitialBalanceMinor;
        existing.RequiresCashSession = r.RequiresCashSession;
        existing.AllowOverdraft = r.AllowOverdraft;
        existing.IsActive = r.IsActive;
        existing.DisplayOrder = r.DisplayOrder;
        existing.IsDemo = r.IsDemo;

        await _db.SaveChangesAsync(ct);
        var bal = await ComputeAccountBalanceAsync(existing.Id, existing.InitialBalanceMinor, ct);
        return new FinancialAccountDto(existing.Id, existing.Name, existing.AccountType, existing.BankOrProviderName, existing.AccountNumberOrAlias, existing.CurrencyIso, existing.InitialBalanceMinor, bal, existing.RequiresCashSession, existing.AllowOverdraft, existing.IsActive, existing.DisplayOrder, existing.IsDemo, existing.Version, existing.UpdatedAtUtc, existing.DeletedAtUtc);
    }

    public async Task<IReadOnlyList<CashCategoryDto>> ListCategoriesAsync(CancellationToken ct) =>
        (await _db.CashCategories.AsNoTracking().OrderBy(c => c.MovementType).ThenBy(c => c.Name).ToListAsync(ct))
        .Select(CashCategoryDto.From).ToList();

    public async Task<CashCategoryDto> UpsertCategoryAsync(Guid? id, CashCategoryUpsertRequest r, CancellationToken ct)
    {
        await _categoryValidator.ValidateAndThrowAsync(r, ct);
        var catId = id ?? EntityBase.NewId();
        var existing = await _db.CashCategories.FirstOrDefaultAsync(c => c.Id == catId, ct);

        if (existing is null)
        {
            var created = new CashCategory { Id = catId, CompanyId = CompanyId, Name = r.Name.Trim(), MovementType = r.MovementType, IsProjectCost = r.IsProjectCost, IsSystem = false, IsActive = r.IsActive };
            _db.CashCategories.Add(created);
            await _db.SaveChangesAsync(ct);
            return CashCategoryDto.From(created);
        }

        existing.Name = r.Name.Trim();
        existing.MovementType = r.MovementType;
        existing.IsProjectCost = r.IsProjectCost;
        existing.IsActive = r.IsActive;
        await _db.SaveChangesAsync(ct);
        return CashCategoryDto.From(existing);
    }

    public async Task<CashSessionDto?> GetActiveSessionAsync(Guid? financialAccountId, CancellationToken ct)
    {
        IQueryable<CashSession> q = _db.CashSessions.AsNoTracking()
            .Where(s => s.Status == CashSessionStatus.ABIERTA || s.Status == CashSessionStatus.EN_ARQUEO);
        if (financialAccountId.HasValue)
            q = q.Where(s => s.FinancialAccountId == financialAccountId.Value);

        var session = await q.OrderByDescending(s => s.OpenedAtUtc).FirstOrDefaultAsync(ct);
        if (session is null) return null;

        // Recalcular saldo esperado en vivo desde movimientos confirmados del turno
        var expected = await ComputeExpectedForSessionAsync(session, ct);
        session.ExpectedClosingAmountMinor = expected;
        return CashSessionDto.From(session);
    }

    public async Task<CashSessionDto> OpenSessionAsync(Guid? sessionId, OpenCashSessionRequest r, CancellationToken ct)
    {
        if (r.OpeningAmountMinor < 0)
            throw AppException.BadRequest("NEGATIVE_OPENING_AMOUNT", "El monto de apertura no puede ser negativo.");

        var account = await _db.FinancialAccounts.FirstOrDefaultAsync(a => a.Id == r.FinancialAccountId && a.IsActive, ct)
                      ?? throw AppException.NotFound("No se encontro la cuenta financiera.");

        var hasOpen = await _db.CashSessions.AnyAsync(s =>
            s.FinancialAccountId == account.Id && (s.Status == CashSessionStatus.ABIERTA || s.Status == CashSessionStatus.EN_ARQUEO), ct);

        if (hasOpen)
        {
            throw AppException.Conflict("CASH_SESSION_ALREADY_OPEN", "Ya existe una sesion de caja abierta para esta cuenta.");
        }

        var prev = await _db.CashSessions.AsNoTracking()
            .Where(s => s.FinancialAccountId == account.Id && s.Status == CashSessionStatus.CERRADA)
            .OrderByDescending(s => s.ClosedAtUtc)
            .FirstOrDefaultAsync(ct);

        long variance = 0;
        if (prev?.DeclaredClosingAmountMinor is { } prevDeclared)
        {
            variance = r.OpeningAmountMinor - prevDeclared;
            if (variance != 0 && !r.ConfirmOpeningVariance)
            {
                throw AppException.BadRequest("OPENING_VARIANCE_CONFIRMATION_REQUIRED",
                    $"El monto de apertura difiere del cierre anterior ({prevDeclared}); confirma la diferencia para continuar.");
            }
        }

        var session = new CashSession
        {
            Id = sessionId is { } sid && sid != Guid.Empty ? sid : EntityBase.NewId(),
            CompanyId = CompanyId,
            FinancialAccountId = account.Id,
            OpenedByUserId = UserId,
            OpenedAtUtc = _clock.UtcNow,
            OpeningAmountMinor = r.OpeningAmountMinor,
            OpeningVarianceMinor = variance,
            OpeningDenominationsJson = r.OpeningDenominationsJson,
            ExpectedClosingAmountMinor = r.OpeningAmountMinor,
            Status = CashSessionStatus.ABIERTA,
            OpeningNotes = string.IsNullOrWhiteSpace(r.OpeningNotes) ? null : r.OpeningNotes.Trim()
        };

        _db.CashSessions.Add(session);
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("CASH_SESSION_ALREADY_OPEN", "Ya existe una sesion abierta en esta cuenta.");
        }

        return CashSessionDto.From(session);
    }

    public async Task<CashSessionDto> CloseSessionAsync(Guid sessionId, CloseCashSessionRequest r, CancellationToken ct)
    {
        var session = await _db.CashSessions.FirstOrDefaultAsync(s => s.Id == sessionId, ct)
                      ?? throw AppException.NotFound("No se encontro la sesion de caja.");

        if (session.Status == CashSessionStatus.CERRADA)
            throw AppException.Conflict("CASH_SESSION_ALREADY_CLOSED", "La sesion de caja ya esta cerrada.");

        var (inflows, outflows) = await GetSessionTotalsAsync(session.Id, ct);
        var arqueo = CashArqueoService.CalculateArqueo(
            session.OpeningAmountMinor,
            inflows,
            outflows,
            r.DeclaredClosingAmountMinor,
            r.ClosingNotes);

        var now = _clock.UtcNow;
        session.ExpectedClosingAmountMinor = arqueo.ExpectedClosingAmountMinor;
        session.DeclaredClosingAmountMinor = arqueo.DeclaredClosingAmountMinor;
        session.DiscrepancyMinor = arqueo.DiscrepancyMinor;
        session.ClosingDenominationsJson = r.ClosingDenominationsJson;
        session.ClosingNotes = string.IsNullOrWhiteSpace(r.ClosingNotes) ? null : r.ClosingNotes.Trim();
        session.ClosedByUserId = UserId;
        session.ClosedAtUtc = now;
        session.Status = CashSessionStatus.CERRADA;

        // Ajuste auditable automatico si hubo sobrante o faltante fisico
        if (arqueo.DiscrepancyMinor != 0)
        {
            var isOver = arqueo.DiscrepancyMinor > 0;
            var movType = isOver ? CashMovementType.AJUSTE_SOBRANTE : CashMovementType.AJUSTE_FALTANTE;
            var account = await _db.FinancialAccounts.AsNoTracking().FirstAsync(a => a.Id == session.FinancialAccountId, ct);
            var fallbackCat = await _db.CashCategories.AsNoTracking()
                .FirstOrDefaultAsync(c => c.MovementType == (isOver ? CashMovementType.INGRESO : CashMovementType.EGRESO), ct)
                ?? throw AppException.BadRequest("CASH_CATEGORY_REQUIRED", "No existen categorias de caja configuradas.");

            _db.CashMovements.Add(new CashMovement
            {
                Id = EntityBase.NewId(),
                CompanyId = CompanyId,
                FinancialAccountId = session.FinancialAccountId,
                CashSessionId = session.Id,
                CategoryId = fallbackCat.Id,
                MovementType = movType,
                PaymentMethod = PaymentMethod.EFECTIVO,
                AmountMinor = Math.Abs(arqueo.DiscrepancyMinor),
                CurrencyIso = account.CurrencyIso,
                OccurredAtUtc = now,
                Description = isOver
                    ? $"Ajuste por sobrante en arqueo: {session.ClosingNotes}"
                    : $"Ajuste por faltante en arqueo: {session.ClosingNotes}",
                Status = CashMovementStatus.CONFIRMADO,
                CreatedByUserId = UserId
            });
        }

        await _db.SaveChangesAsync(ct);
        return CashSessionDto.From(session);
    }

    public async Task<PagedResult<CashMovementDto>> ListMovementsAsync(Guid? accountId, Guid? quoteId, int page, int pageSize, CancellationToken ct)
    {
        page = Math.Max(page, 1);
        pageSize = Math.Clamp(pageSize, 1, 200);
        IQueryable<CashMovement> q = _db.CashMovements.AsNoTracking();
        if (accountId.HasValue) q = q.Where(m => m.FinancialAccountId == accountId.Value);
        if (quoteId.HasValue) q = q.Where(m => m.QuoteId == quoteId.Value);

        var total = await q.CountAsync(ct);
        var rows = await q.OrderByDescending(m => m.OccurredAtUtc).ThenBy(m => m.Id)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);

        return new PagedResult<CashMovementDto>(rows.Select(CashMovementDto.From).ToList(), page, pageSize, total);
    }

    public async Task<CashMovementDto> CreateMovementAsync(Guid? movementId, CreateCashMovementRequest r, CancellationToken ct)
    {
        if (r.AmountMinor <= 0)
            throw AppException.BadRequest("INVALID_MOVEMENT_AMOUNT", "El monto del movimiento debe ser mayor a cero.");
        if (string.IsNullOrWhiteSpace(r.Description))
            throw AppException.BadRequest("DESCRIPTION_REQUIRED", "Ingresa una descripcion del movimiento.");

        var account = await _db.FinancialAccounts.FirstOrDefaultAsync(a => a.Id == r.FinancialAccountId && a.IsActive, ct)
                      ?? throw AppException.NotFound("No se encontro la cuenta financiera.");

        if (!await _db.CashCategories.AnyAsync(c => c.Id == r.CategoryId, ct))
            throw AppException.BadRequest("CASH_CATEGORY_NOT_FOUND", "La categoria seleccionada no existe.");

        var sessionId = await ValidateSessionIfRequiredAsync(account, r.CashSessionId, ct);

        if (r.QuoteId.HasValue)
        {
            var quote = await _db.Quotes.AsNoTracking().FirstOrDefaultAsync(q => q.Id == r.QuoteId.Value, ct)
                        ?? throw AppException.NotFound("El presupuesto vinculado no existe.");
            if (quote.CurrencyIso != account.CurrencyIso && (!r.ExchangeRate.HasValue || r.ExchangeRate <= 0 || !r.AppliedQuoteAmountMinor.HasValue))
            {
                throw AppException.BadRequest("EXCHANGE_RATE_REQUIRED",
                    "La cuenta y el presupuesto tienen distinta moneda; debes registrar tipo de cambio y monto equivalente.");
            }
        }

        if (!IsInflowType(r.MovementType) && !account.AllowOverdraft)
        {
            var balance = await ComputeAccountBalanceAsync(account.Id, account.InitialBalanceMinor, ct);
            if (balance < r.AmountMinor)
                throw AppException.BadRequest("INSUFFICIENT_ACCOUNT_BALANCE", "Saldo insuficiente en la cuenta seleccionada.");
        }

        var mov = new CashMovement
        {
            Id = movementId is { } mid && mid != Guid.Empty ? mid : EntityBase.NewId(),
            CompanyId = CompanyId,
            FinancialAccountId = account.Id,
            CashSessionId = sessionId,
            CategoryId = r.CategoryId,
            MovementType = r.MovementType,
            PaymentMethod = r.PaymentMethod,
            AmountMinor = r.AmountMinor,
            CurrencyIso = account.CurrencyIso,
            ExchangeRate = r.ExchangeRate,
            AppliedQuoteAmountMinor = r.AppliedQuoteAmountMinor,
            OccurredAtUtc = r.OccurredAtUtc ?? _clock.UtcNow,
            Description = r.Description.Trim(),
            ReferenceNumber = string.IsNullOrWhiteSpace(r.ReferenceNumber) ? null : r.ReferenceNumber.Trim(),
            QuoteId = r.QuoteId,
            QuotePaymentScheduleId = r.QuotePaymentScheduleId,
            ClientId = r.ClientId,
            SupplierName = string.IsNullOrWhiteSpace(r.SupplierName) ? null : r.SupplierName.Trim(),
            Status = CashMovementStatus.CONFIRMADO,
            AttachmentUrl = string.IsNullOrWhiteSpace(r.AttachmentUrl) ? null : r.AttachmentUrl.Trim(),
            CreatedByUserId = UserId,
            IsDemo = r.IsDemo
        };

        _db.CashMovements.Add(mov);
        if (mov.MovementType == CashMovementType.INGRESO)
        {
            await WebhookEventQueue.QueueAsync(
                _db,
                CompanyId,
                "payment.confirmed",
                $"payment:{mov.Id}",
                new
                {
                    movementId = mov.Id,
                    quoteId = mov.QuoteId,
                    scheduleId = mov.QuotePaymentScheduleId,
                    mov.AmountMinor,
                    mov.CurrencyIso,
                    mov.PaymentMethod
                },
                mov.OccurredAtUtc,
                ct);
        }
        await _db.SaveChangesAsync(ct);
        return CashMovementDto.From(mov);
    }

    public async Task<IReadOnlyList<CashMovementDto>> TransferAsync(TransferCashRequest r, CancellationToken ct)
    {
        if (r.SourceAccountId == r.TargetAccountId)
            throw AppException.BadRequest("SAME_ACCOUNT_TRANSFER", "Las cuentas de origen y destino deben ser distintas.");
        if (r.AmountMinor <= 0)
            throw AppException.BadRequest("INVALID_TRANSFER_AMOUNT", "El monto a transferir debe ser mayor a cero.");

        var source = await _db.FinancialAccounts.FirstOrDefaultAsync(a => a.Id == r.SourceAccountId && a.IsActive, ct)
                     ?? throw AppException.NotFound("No se encontro la cuenta origen.");
        var target = await _db.FinancialAccounts.FirstOrDefaultAsync(a => a.Id == r.TargetAccountId && a.IsActive, ct)
                     ?? throw AppException.NotFound("No se encontro la cuenta destino.");

        if (!string.Equals(source.CurrencyIso, target.CurrencyIso, StringComparison.Ordinal))
        {
            throw AppException.BadRequest("CURRENCY_MISMATCH_TRANSFER",
                $"No se puede transferir entre cuentas de distinta moneda ({source.CurrencyIso} a {target.CurrencyIso}).");
        }

        if (!source.AllowOverdraft)
        {
            var bal = await ComputeAccountBalanceAsync(source.Id, source.InitialBalanceMinor, ct);
            if (bal < r.AmountMinor)
                throw AppException.BadRequest("INSUFFICIENT_ACCOUNT_BALANCE", "Saldo insuficiente en la cuenta origen.");
        }

        var srcSessionId = await ValidateSessionIfRequiredAsync(source, r.SourceCashSessionId, ct);
        var tgtSessionId = await ValidateSessionIfRequiredAsync(target, r.TargetCashSessionId, ct);

        var anyCategory = await _db.CashCategories.AsNoTracking().FirstOrDefaultAsync(ct)
                          ?? throw AppException.BadRequest("CASH_CATEGORY_REQUIRED", "No existen categorias de caja configuradas.");

        var ownsTx = _db.Database.CurrentTransaction is null;
        await using var tx = ownsTx ? await _db.Database.BeginTransactionAsync(ct) : null;

        var groupId = EntityBase.NewId();
        var now = r.OccurredAtUtc ?? _clock.UtcNow;

        var outMov = new CashMovement
        {
            Id = EntityBase.NewId(),
            CompanyId = CompanyId,
            FinancialAccountId = source.Id,
            CashSessionId = srcSessionId,
            CategoryId = anyCategory.Id,
            MovementType = CashMovementType.TRANSFERENCIA_SALIDA,
            PaymentMethod = PaymentMethod.TRANSFERENCIA,
            AmountMinor = r.AmountMinor,
            CurrencyIso = source.CurrencyIso,
            OccurredAtUtc = now,
            Description = $"Transferencia a {target.Name}: {r.Description.Trim()}",
            ReferenceNumber = r.ReferenceNumber,
            TransferGroupId = groupId,
            Status = CashMovementStatus.CONFIRMADO,
            CreatedByUserId = UserId
        };

        var inMov = new CashMovement
        {
            Id = EntityBase.NewId(),
            CompanyId = CompanyId,
            FinancialAccountId = target.Id,
            CashSessionId = tgtSessionId,
            CategoryId = anyCategory.Id,
            MovementType = CashMovementType.TRANSFERENCIA_ENTRADA,
            PaymentMethod = PaymentMethod.TRANSFERENCIA,
            AmountMinor = r.AmountMinor,
            CurrencyIso = target.CurrencyIso,
            OccurredAtUtc = now,
            Description = $"Transferencia desde {source.Name}: {r.Description.Trim()}",
            ReferenceNumber = r.ReferenceNumber,
            TransferGroupId = groupId,
            Status = CashMovementStatus.CONFIRMADO,
            CreatedByUserId = UserId
        };

        _db.CashMovements.AddRange(outMov, inMov);
        await _db.SaveChangesAsync(ct);
        if (tx is not null) await tx.CommitAsync(ct);

        return [CashMovementDto.From(outMov), CashMovementDto.From(inMov)];
    }

    public async Task<CashMovementDto> ReverseMovementAsync(Guid movementId, ReverseCashMovementRequest r, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(r.ReversalReason) || r.ReversalReason.Trim().Length < 5)
            throw AppException.BadRequest("REVERSAL_REASON_REQUIRED", "El motivo del extorno debe tener al menos 5 caracteres.");

        var original = await _db.CashMovements.FirstOrDefaultAsync(m => m.Id == movementId, ct)
                       ?? throw AppException.NotFound("No se encontro el movimiento a extornar.");

        if (original.Status == CashMovementStatus.EXTORNADO)
            throw AppException.Conflict("MOVEMENT_ALREADY_REVERSED", "El movimiento ya fue extornado anteriormente.");

        var account = await _db.FinancialAccounts.FirstAsync(a => a.Id == original.FinancialAccountId, ct);
        var sessionId = await ValidateSessionIfRequiredAsync(account, r.CashSessionId ?? original.CashSessionId, ct);

        var ownsTx = _db.Database.CurrentTransaction is null;
        await using var tx = ownsTx ? await _db.Database.BeginTransactionAsync(ct) : null;

        original.Status = CashMovementStatus.EXTORNADO;
        original.ReversalReason = r.ReversalReason.Trim();

        var inverseType = IsInflowType(original.MovementType)
            ? CashMovementType.EGRESO
            : CashMovementType.INGRESO;

        var reversal = new CashMovement
        {
            Id = EntityBase.NewId(),
            CompanyId = CompanyId,
            FinancialAccountId = original.FinancialAccountId,
            CashSessionId = sessionId,
            CategoryId = original.CategoryId,
            MovementType = inverseType,
            PaymentMethod = original.PaymentMethod,
            AmountMinor = original.AmountMinor,
            CurrencyIso = original.CurrencyIso,
            OccurredAtUtc = _clock.UtcNow,
            Description = $"Extorno: {original.Description} ({r.ReversalReason.Trim()})",
            QuoteId = original.QuoteId,
            ReceiptId = original.ReceiptId,
            ReversalOfMovementId = original.Id,
            ReversalReason = r.ReversalReason.Trim(),
            Status = CashMovementStatus.CONFIRMADO,
            CreatedByUserId = UserId
        };

        _db.CashMovements.Add(reversal);
        await _db.SaveChangesAsync(ct);
        if (tx is not null) await tx.CommitAsync(ct);

        return CashMovementDto.From(reversal);
    }

    public async Task<IReadOnlyList<ReceivableScheduleItemDto>> ListReceivablesAsync(CancellationToken ct)
    {
        var now = _clock.UtcNow;
        var rows = await _db.QuotePaymentSchedules.AsNoTracking()
            .Where(p => p.PaidAmountMinor < p.DueAmountMinor)
            .OrderBy(p => p.DueDateUtc)
            .ToListAsync(ct);

        var quoteIds = rows.Select(r => r.QuoteId).Distinct().ToList();
        var quotes = await _db.Quotes.AsNoTracking()
            .Where(q => quoteIds.Contains(q.Id))
            .ToDictionaryAsync(q => q.Id, ct);
        var clientIds = quotes.Values.Select(q => q.ClientId).Distinct().ToList();
        var clients = await _db.Clients.AsNoTracking()
            .Where(c => clientIds.Contains(c.Id))
            .ToDictionaryAsync(c => c.Id, c => c.Name, ct);

        var result = new List<ReceivableScheduleItemDto>();
        foreach (var r in rows)
        {
            if (!quotes.TryGetValue(r.QuoteId, out var q)) continue;
            var status = r.Status;
            if (r.DueDateUtc < now && r.PaidAmountMinor < r.DueAmountMinor)
                status = PaymentScheduleStatus.VENCIDO;

            result.Add(new ReceivableScheduleItemDto(
                r.Id,
                q.Id,
                q.QuoteNumber ?? q.LocalCode,
                q.ProjectName,
                q.ClientId,
                clients.GetValueOrDefault(q.ClientId, "Cliente"),
                q.CurrencyIso,
                r.InstallmentNumber,
                r.Title,
                r.DueAmountMinor,
                r.PaidAmountMinor,
                r.DueAmountMinor - r.PaidAmountMinor,
                r.DueDateUtc,
                status));
        }
        return result;
    }

    public async Task<CashMovementDto> CollectQuoteAsync(Guid quoteId, CollectQuoteRequest r, CancellationToken ct)
    {
        if (r.AmountMinor <= 0)
            throw AppException.BadRequest("INVALID_COLLECTION_AMOUNT", "El monto a cobrar debe ser mayor a cero.");

        var quote = await _db.Quotes.Include(q => q.PaymentSchedules)
            .FirstOrDefaultAsync(q => q.Id == quoteId, ct)
            ?? throw AppException.NotFound("No se encontro el presupuesto.");

        var account = await _db.FinancialAccounts.FirstOrDefaultAsync(a => a.Id == r.FinancialAccountId && a.IsActive, ct)
                      ?? throw AppException.NotFound("No se encontro la cuenta financiera.");

        var sessionId = await ValidateSessionIfRequiredAsync(account, r.CashSessionId, ct);

        long appliedQuoteAmount = r.AmountMinor;
        if (quote.CurrencyIso != account.CurrencyIso)
        {
            if (!r.ExchangeRate.HasValue || r.ExchangeRate.Value <= 0)
                throw AppException.BadRequest("EXCHANGE_RATE_REQUIRED", "Indica el tipo de cambio para cobrar en otra moneda.");
            appliedQuoteAmount = (long)Math.Round(r.AmountMinor / r.ExchangeRate.Value, 0, MidpointRounding.AwayFromZero);
        }

        var summary = await GetQuoteFinancialSummaryAsync(quoteId, ct);
        if (appliedQuoteAmount > summary.ReceivableMinor)
            throw AppException.BadRequest("COLLECTION_EXCEEDS_RECEIVABLE", "El cobro excede el saldo por cobrar del presupuesto.");

        var incomeCat = await _db.CashCategories.AsNoTracking()
            .Where(c => c.MovementType == CashMovementType.INGRESO)
            .OrderBy(c => c.Name)
            .FirstOrDefaultAsync(ct)
            ?? throw AppException.BadRequest("CASH_CATEGORY_REQUIRED", "No existen categorias de ingreso configuradas.");

        var ownsTx = _db.Database.CurrentTransaction is null;
        await using var tx = ownsTx ? await _db.Database.BeginTransactionAsync(ct) : null;

        long remainingToApply = appliedQuoteAmount;
        var schedules = quote.PaymentSchedules
            .Where(p => p.DeletedAtUtc == null && p.PaidAmountMinor < p.DueAmountMinor)
            .OrderBy(p => p.Id == r.ScheduleId ? 0 : 1)
            .ThenBy(p => p.InstallmentNumber)
            .ToList();

        foreach (var sch in schedules)
        {
            if (remainingToApply <= 0) break;
            var pending = sch.DueAmountMinor - sch.PaidAmountMinor;
            var apply = Math.Min(pending, remainingToApply);
            sch.PaidAmountMinor += apply;
            sch.Status = sch.PaidAmountMinor >= sch.DueAmountMinor
                ? PaymentScheduleStatus.PAGADO
                : PaymentScheduleStatus.PARCIAL;
            remainingToApply -= apply;
        }

        var mov = new CashMovement
        {
            Id = EntityBase.NewId(),
            CompanyId = CompanyId,
            FinancialAccountId = account.Id,
            CashSessionId = sessionId,
            CategoryId = incomeCat.Id,
            MovementType = CashMovementType.INGRESO,
            PaymentMethod = r.PaymentMethod,
            AmountMinor = r.AmountMinor,
            CurrencyIso = account.CurrencyIso,
            ExchangeRate = r.ExchangeRate,
            AppliedQuoteAmountMinor = appliedQuoteAmount,
            OccurredAtUtc = _clock.UtcNow,
            Description = string.IsNullOrWhiteSpace(r.Notes)
                ? $"Cobro de obra {quote.QuoteNumber ?? quote.LocalCode}"
                : r.Notes.Trim(),
            ReferenceNumber = r.ReferenceNumber,
            QuoteId = quote.Id,
            QuotePaymentScheduleId = r.ScheduleId ?? schedules.FirstOrDefault()?.Id,
            ClientId = quote.ClientId,
            Status = CashMovementStatus.CONFIRMADO,
            CreatedByUserId = UserId
        };

        _db.CashMovements.Add(mov);
        await WebhookEventQueue.QueueAsync(
            _db,
            CompanyId,
            "payment.confirmed",
            $"payment:{mov.Id}",
            new
            {
                movementId = mov.Id,
                quoteId = mov.QuoteId,
                scheduleId = mov.QuotePaymentScheduleId,
                mov.AmountMinor,
                mov.CurrencyIso,
                mov.PaymentMethod
            },
            mov.OccurredAtUtc,
            ct);
        await _db.SaveChangesAsync(ct);
        if (tx is not null) await tx.CommitAsync(ct);

        return CashMovementDto.From(mov);
    }

    public async Task<ProjectProfitabilitySummary> GetQuoteFinancialSummaryAsync(Guid quoteId, CancellationToken ct)
    {
        var quote = await _db.Quotes.AsNoTracking()
            .Include(q => q.Items)
            .FirstOrDefaultAsync(q => q.Id == quoteId, ct)
            ?? throw AppException.NotFound("No se encontro el presupuesto.");

        var estimatedCost = quote.Items
            .Where(i => i.IsIncluded)
            .Sum(i => (long)Math.Round(i.FinalQuantity * i.CatalogPurchasePriceMinor, 0, MidpointRounding.AwayFromZero));

        var movements = await _db.CashMovements.AsNoTracking()
            .Where(m => m.QuoteId == quoteId &&
                        (m.Status == CashMovementStatus.CONFIRMADO || m.Status == CashMovementStatus.EXTORNADO))
            .Select(m => new { m.MovementType, m.AmountMinor, m.AppliedQuoteAmountMinor })
            .ToListAsync(ct);

        var collected = movements
            .Where(m => m.MovementType == CashMovementType.INGRESO)
            .Sum(m => m.AppliedQuoteAmountMinor ?? m.AmountMinor);

        var realExpense = movements
            .Where(m => m.MovementType == CashMovementType.EGRESO)
            .Sum(m => m.AppliedQuoteAmountMinor ?? m.AmountMinor);

        var receipts = await _db.Receipts.AsNoTracking()
            .Where(r => r.QuoteId == quoteId &&
                        (r.Status == ReceiptStatus.EMITIDO || r.Status == ReceiptStatus.ANULADO_POR_NC || r.Status == ReceiptStatus.PENDIENTE_EMISION_OFICIAL))
            .Select(r => new { r.DocumentType, r.TotalAmountMinor })
            .ToListAsync(ct);

        var grossInvoiced = receipts
            .Where(r => r.DocumentType is DocumentType.BOLETA or DocumentType.FACTURA or DocumentType.NOTA_VENTA)
            .Sum(r => r.TotalAmountMinor);
        var creditNotes = receipts
            .Where(r => r.DocumentType == DocumentType.NOTA_CREDITO)
            .Sum(r => r.TotalAmountMinor);

        return ProjectProfitabilityService.Calculate(
            quote.TotalFinalMinor,
            estimatedCost,
            collected,
            grossInvoiced - creditNotes,
            realExpense);
    }

    private async Task<Guid?> ValidateSessionIfRequiredAsync(FinancialAccount account, Guid? sessionId, CancellationToken ct)
    {
        if (!account.RequiresCashSession) return sessionId;

        if (!sessionId.HasValue || sessionId.Value == Guid.Empty)
            throw AppException.BadRequest("CASH_SESSION_REQUIRED", $"La cuenta '{account.Name}' exige una sesion de caja abierta.");

        var session = await _db.CashSessions.AsNoTracking()
            .FirstOrDefaultAsync(s => s.Id == sessionId.Value && s.FinancialAccountId == account.Id, ct)
            ?? throw AppException.NotFound("No se encontro la sesion de caja indicada.");

        if (session.Status == CashSessionStatus.CERRADA)
            throw AppException.Conflict("CASH_SESSION_CLOSED", "No se pueden registrar movimientos sobre una sesion de caja cerrada.");

        return session.Id;
    }

    private async Task<(long Inflows, long Outflows)> GetSessionTotalsAsync(Guid sessionId, CancellationToken ct)
    {
        var movs = await _db.CashMovements.AsNoTracking()
            .Where(m => m.CashSessionId == sessionId &&
                        (m.Status == CashMovementStatus.CONFIRMADO || m.Status == CashMovementStatus.EXTORNADO))
            .Select(m => new { m.MovementType, m.AmountMinor })
            .ToListAsync(ct);

        long inflows = 0;
        long outflows = 0;
        foreach (var m in movs)
        {
            if (IsInflowType(m.MovementType)) inflows += m.AmountMinor;
            else outflows += m.AmountMinor;
        }
        return (inflows, outflows);
    }

    private async Task<long> ComputeExpectedForSessionAsync(CashSession session, CancellationToken ct)
    {
        var (inflows, outflows) = await GetSessionTotalsAsync(session.Id, ct);
        return session.OpeningAmountMinor + inflows - outflows;
    }
}
