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
using Quotes.Domain.Entities.Integrations;
using Quotes.Domain.Enums;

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
    public DbSet<CompanyMembership> CompanyMemberships => Set<CompanyMembership>();
    public DbSet<User> Users => Set<User>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<BusinessProfile> BusinessProfiles => Set<BusinessProfile>();
    public DbSet<IndustryProfile> IndustryProfiles => Set<IndustryProfile>();
    public DbSet<CompanyModule> CompanyModules => Set<CompanyModule>();
    public DbSet<SystemAlert> SystemAlerts => Set<SystemAlert>();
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
    public DbSet<PaymentLink> PaymentLinks => Set<PaymentLink>();
    public DbSet<CompanyFiscalConfig> CompanyFiscalConfigs => Set<CompanyFiscalConfig>();
    public DbSet<FiscalOutboxMessage> FiscalOutboxMessages => Set<FiscalOutboxMessage>();
    public DbSet<SunatDailySummary> SunatDailySummaries => Set<SunatDailySummary>();
    public DbSet<CompanyApiKey> CompanyApiKeys => Set<CompanyApiKey>();
    public DbSet<WebhookEndpoint> WebhookEndpoints => Set<WebhookEndpoint>();
    public DbSet<WebhookDelivery> WebhookDeliveries => Set<WebhookDelivery>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);

        modelBuilder.Entity<Company>().Property(e => e.IndustryCode).HasConversion<string>().HasMaxLength(32)
            .HasDefaultValue(IndustryCode.CONSTRUCCION);
        modelBuilder.Entity<Company>().Property(e => e.PlanCode).HasMaxLength(50).HasDefaultValue(string.Empty);
        modelBuilder.Entity<Company>().Property(e => e.CiiuCode).HasMaxLength(10);
        modelBuilder.Entity<Company>().Property(e => e.CiiuDescription).HasMaxLength(200);
        modelBuilder.Entity<Company>().Property(e => e.Status).HasConversion<string>().HasMaxLength(32)
            .HasDefaultValue(CompanyStatus.ACTIVA);
        modelBuilder.Entity<Company>().Property(e => e.Slug).HasMaxLength(120);
        modelBuilder.Entity<Company>().Property(e => e.OnboardingCompleted).HasDefaultValue(false);
        modelBuilder.Entity<Company>().HasIndex(e => e.Slug).IsUnique().HasFilter("[Slug] IS NOT NULL");

        modelBuilder.Entity<User>().Property(e => e.PlatformRole).HasConversion<string>().HasMaxLength(32)
            .HasDefaultValue(PlatformRole.None);
        modelBuilder.Entity<User>().Property(e => e.Phone).HasMaxLength(30);

        modelBuilder.Entity<CompanyMembership>(entity =>
        {
            entity.ToTable("CompanyMemberships");
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).ValueGeneratedNever();
            entity.Property(e => e.CreatedAtUtc).HasColumnType("datetime2(3)").IsRequired();
            entity.Property(e => e.UpdatedAtUtc).HasColumnType("datetime2(3)").IsRequired();
            entity.Property(e => e.Role).HasConversion<string>().HasMaxLength(32).IsRequired();
            entity.Property(e => e.IsActive).HasDefaultValue(true);
            entity.HasOne<User>().WithMany().HasForeignKey(e => e.UserId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
            entity.HasIndex(e => new { e.UserId, e.CompanyId }).IsUnique();
        });

        modelBuilder.Entity<IndustryProfile>(entity =>
        {
            entity.ToTable("IndustryProfiles");
            entity.HasKey(e => e.Code);
            entity.Property(e => e.Code).HasMaxLength(32).IsRequired();
            entity.Property(e => e.DisplayName).HasMaxLength(100).IsRequired();
            entity.Property(e => e.Description).HasMaxLength(300).HasDefaultValue(string.Empty).IsRequired();
            entity.Property(e => e.DefaultModulesJson).HasColumnType("nvarchar(max)").IsRequired();
            entity.Property(e => e.LabelsJson).HasColumnType("nvarchar(max)").IsRequired();
            entity.Property(e => e.DefaultTaxAffectation).HasMaxLength(32).IsRequired();
            entity.Property(e => e.DefaultSeriesJson).HasColumnType("nvarchar(max)").IsRequired();
            entity.Property(e => e.CustomFieldsSchemaJson).HasColumnType("nvarchar(max)").IsRequired();
        });

        modelBuilder.Entity<CompanyModule>(entity =>
        {
            entity.ToTable("CompanyModules");
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).ValueGeneratedNever();
            entity.Property(e => e.CreatedAtUtc).HasColumnType("datetime2(3)").IsRequired();
            entity.Property(e => e.UpdatedAtUtc).HasColumnType("datetime2(3)").IsRequired();
            entity.Property(e => e.CompanyId).IsRequired();
            entity.Property(e => e.Version).HasDefaultValue(1).IsConcurrencyToken().IsRequired();
            entity.Property(e => e.DeletedAtUtc).HasColumnType("datetime2(3)");
            entity.Property(e => e.ModuleCode).HasMaxLength(64).IsRequired();
            entity.Property(e => e.ConfigJson).HasColumnType("nvarchar(max)");
            entity.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
            entity.HasIndex(e => new { e.CompanyId, e.ModuleCode }).IsUnique()
                .HasFilter("[DeletedAtUtc] IS NULL");
            entity.HasIndex(e => new { e.CompanyId, e.UpdatedAtUtc, e.Id });
        });

        modelBuilder.Entity<SystemAlert>(entity =>
        {
            entity.ToTable("SystemAlerts");
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).ValueGeneratedNever();
            entity.Property(e => e.CreatedAtUtc).HasColumnType("datetime2(3)").IsRequired();
            entity.Property(e => e.UpdatedAtUtc).HasColumnType("datetime2(3)").IsRequired();
            entity.Property(e => e.CompanyId).IsRequired();
            entity.Property(e => e.Version).HasDefaultValue(1).IsConcurrencyToken().IsRequired();
            entity.Property(e => e.DeletedAtUtc).HasColumnType("datetime2(3)");
            entity.Property(e => e.AlertType).HasMaxLength(64).IsRequired();
            entity.Property(e => e.Severity).HasMaxLength(32).IsRequired();
            entity.Property(e => e.Title).HasMaxLength(200).IsRequired();
            entity.Property(e => e.Message).HasMaxLength(2000).IsRequired();
            entity.Property(e => e.ActionUrl).HasMaxLength(500);
            entity.Property(e => e.ResolvedAtUtc).HasColumnType("datetime2(3)");
            entity.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
            entity.HasIndex(e => new { e.CompanyId, e.UpdatedAtUtc, e.Id });
        });

        modelBuilder.Entity<BusinessProfile>().Property(e => e.Ubigeo).HasMaxLength(6);
        modelBuilder.Entity<BusinessProfile>().Property(e => e.Department).HasMaxLength(100);
        modelBuilder.Entity<BusinessProfile>().Property(e => e.Province).HasMaxLength(100);
        modelBuilder.Entity<BusinessProfile>().Property(e => e.District).HasMaxLength(100);
        modelBuilder.Entity<BusinessProfile>().Property(e => e.EstablishmentCode).HasMaxLength(4).HasDefaultValue("0000");
        modelBuilder.Entity<BusinessProfile>().Property(e => e.DefaultTaxAffectation)
            .HasConversion<string>().HasMaxLength(32).HasDefaultValue(TaxAffectation.GRAVADO);

        modelBuilder.Entity<DocumentSeries>().Property(e => e.EstablishmentCode).HasMaxLength(4).HasDefaultValue("0000");
        modelBuilder.Entity<DocumentSeries>().Property(e => e.Environment).HasConversion<string>().HasMaxLength(16)
            .HasDefaultValue(SunatEnvironment.BETA);
        modelBuilder.Entity<Client>().Property(e => e.CustomFieldsJson).HasColumnType("nvarchar(max)");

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
        modelBuilder.Entity<PaymentLink>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
        modelBuilder.Entity<CompanyFiscalConfig>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId);
        modelBuilder.Entity<SunatDailySummary>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
        modelBuilder.Entity<CompanyModule>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
        modelBuilder.Entity<SystemAlert>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
        modelBuilder.Entity<CompanyApiKey>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
        modelBuilder.Entity<WebhookEndpoint>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
        modelBuilder.Entity<WebhookDelivery>().HasQueryFilter(e => e.CompanyId == _currentUser.CompanyId && e.DeletedAtUtc == null);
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
