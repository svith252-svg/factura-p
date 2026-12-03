using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Auth;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Entities.CashFlow;
using Quotes.Domain.Entities.Catalog;
using Quotes.Domain.Entities.Clients;
using Quotes.Domain.Entities.Quotes;
using Quotes.Domain.Entities.Settings;
using Quotes.Domain.Entities.Sync;
using Quotes.Domain.Entities.Templates;

namespace Quotes.Infrastructure.Persistence;

public sealed class AppDbContext : DbContext, IAppDbContext
{
    private readonly ICurrentUser _currentUser;
    private readonly IDateTimeProvider _clock;

    public AppDbContext(
        DbContextOptions<AppDbContext> options,
        ICurrentUser currentUser,
        IDateTimeProvider clock) : base(options)
    {
        _currentUser = currentUser;
        _clock = clock;
    }

    public DbSet<Company> Companies => Set<Company>();
    public DbSet<User> Users => Set<User>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<BusinessProfile> BusinessProfiles => Set<BusinessProfile>();
    public DbSet<CommercialCondition> CommercialConditions => Set<CommercialCondition>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<Client> Clients => Set<Client>();
    public DbSet<DocumentSeries> DocumentSeries => Set<DocumentSeries>();
    public DbSet<QuoteNumberSeries> QuoteNumberSeries => Set<QuoteNumberSeries>();
    public DbSet<SyncProcessedKey> SyncProcessedKeys => Set<SyncProcessedKey>();

    public DbSet<ServiceTemplate> ServiceTemplates => Set<ServiceTemplate>();
    public DbSet<TemplateVariable> TemplateVariables => Set<TemplateVariable>();
    public DbSet<TemplateItem> TemplateItems => Set<TemplateItem>();
    public DbSet<TemplateItemDependency> TemplateItemDependencies => Set<TemplateItemDependency>();
    public DbSet<TemplateCondition> TemplateConditions => Set<TemplateCondition>();
    public DbSet<Quote> Quotes => Set<Quote>();
    public DbSet<QuoteDimension> QuoteDimensions => Set<QuoteDimension>();
    public DbSet<QuoteItem> QuoteItems => Set<QuoteItem>();
    public DbSet<QuoteDiscount> QuoteDiscounts => Set<QuoteDiscount>();
    public DbSet<QuoteCondition> QuoteConditions => Set<QuoteCondition>();
    public DbSet<QuotePaymentSchedule> QuotePaymentSchedules => Set<QuotePaymentSchedule>();

    public DbSet<FinancialAccount> FinancialAccounts => Set<FinancialAccount>();
    public DbSet<CashCategory> CashCategories => Set<CashCategory>();
    public DbSet<CashSession> CashSessions => Set<CashSession>();
    public DbSet<CashMovement> CashMovements => Set<CashMovement>();
    public DbSet<Receipt> Receipts => Set<Receipt>();
    public DbSet<ReceiptItem> ReceiptItems => Set<ReceiptItem>();
    public DbSet<ReceiptPayment> ReceiptPayments => Set<ReceiptPayment>();
    public DbSet<ReceiptTaxLog> ReceiptTaxLogs => Set<ReceiptTaxLog>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);

        // Filtros globales por empresa (CompanyId del JWT) y borrado logico.
        modelBuilder.Entity<User>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
        modelBuilder.Entity<BusinessProfile>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
        modelBuilder.Entity<CommercialCondition>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
        modelBuilder.Entity<Category>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
        modelBuilder.Entity<Product>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
        modelBuilder.Entity<Client>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
        modelBuilder.Entity<DocumentSeries>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
        modelBuilder.Entity<ServiceTemplate>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
        modelBuilder.Entity<Quote>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
        modelBuilder.Entity<QuotePaymentSchedule>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
        modelBuilder.Entity<FinancialAccount>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
        modelBuilder.Entity<CashCategory>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
        modelBuilder.Entity<CashSession>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
        modelBuilder.Entity<CashMovement>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
        modelBuilder.Entity<Receipt>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
    }

    public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        var now = _clock.UtcNow;

        foreach (var entry in ChangeTracker.Entries<EntityBase>())
        {
            if (entry.State == EntityState.Added)
            {
                if (entry.Entity.Id == Guid.Empty)
                {
                    entry.Entity.Id = EntityBase.NewId();
                }

                if (entry.Entity.CreatedAtUtc == default)
                {
                    entry.Entity.CreatedAtUtc = now;
                }

                entry.Entity.UpdatedAtUtc = now;

                if (entry.Entity is SyncEntityBase syncNew && syncNew.Version < 1)
                {
                    syncNew.Version = 1;
                }
            }
            else if (entry.State == EntityState.Modified)
            {
                entry.Entity.UpdatedAtUtc = now;

                if (entry.Entity is SyncEntityBase syncModified)
                {
                    syncModified.Version += 1;
                }
            }
        }

        return base.SaveChangesAsync(cancellationToken);
    }
}
