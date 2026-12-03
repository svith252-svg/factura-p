using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Quotes.Domain.Entities.Auth;
using Quotes.Domain.Entities.Catalog;
using Quotes.Domain.Entities.Clients;
using Quotes.Domain.Entities.Quotes;
using Quotes.Domain.Entities.Settings;
using Quotes.Domain.Entities.Templates;

namespace Quotes.Infrastructure.Persistence.Configurations;

public sealed class ServiceTemplateConfiguration : IEntityTypeConfiguration<ServiceTemplate>
{
    public void Configure(EntityTypeBuilder<ServiceTemplate> builder)
    {
        builder.ToTable("ServiceTemplates");
        builder.ConfigureSyncEntityBase();
        builder.Property(e => e.Name).HasMaxLength(200).IsRequired();
        builder.Property(e => e.Description).HasMaxLength(1000);
        builder.Property(e => e.CategoryName).HasMaxLength(120);

        builder.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasMany(e => e.Variables).WithOne().HasForeignKey(v => v.ServiceTemplateId).OnDelete(DeleteBehavior.Cascade);
        builder.HasMany(e => e.Items).WithOne().HasForeignKey(i => i.ServiceTemplateId).OnDelete(DeleteBehavior.Cascade);
        builder.HasMany(e => e.Dependencies).WithOne().HasForeignKey(d => d.ServiceTemplateId).OnDelete(DeleteBehavior.Cascade);
        builder.HasMany(e => e.Conditions).WithOne().HasForeignKey(c => c.ServiceTemplateId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class TemplateVariableConfiguration : IEntityTypeConfiguration<TemplateVariable>
{
    public void Configure(EntityTypeBuilder<TemplateVariable> builder)
    {
        builder.ToTable("TemplateVariables");
        builder.ConfigureEntityBase();
        builder.Property(e => e.Key).HasMaxLength(64).IsRequired();
        builder.Property(e => e.Label).HasMaxLength(150).IsRequired();
        builder.Property(e => e.Unit).HasMaxLength(20).IsRequired();
        builder.Property(e => e.Formula).HasMaxLength(500);
        builder.Property(e => e.DefaultValue).HasColumnType("decimal(18,4)");
        builder.Property(e => e.MinValue).HasColumnType("decimal(18,4)");
        builder.Property(e => e.MaxValue).HasColumnType("decimal(18,4)");
        builder.HasIndex(e => new { e.ServiceTemplateId, e.Key }).IsUnique();
    }
}

public sealed class TemplateItemConfiguration : IEntityTypeConfiguration<TemplateItem>
{
    public void Configure(EntityTypeBuilder<TemplateItem> builder)
    {
        builder.ToTable("TemplateItems");
        builder.ConfigureEntityBase();
        builder.Property(e => e.Name).HasMaxLength(200).IsRequired();
        builder.Property(e => e.ConceptType).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.InclusionRule).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.Unit).HasMaxLength(20).IsRequired();
        builder.Property(e => e.QuantityFormula).HasMaxLength(500);
        builder.Property(e => e.DefaultQuantity).HasColumnType("decimal(18,4)");
        builder.Property(e => e.RoundingMode).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.CommercialStep).HasColumnType("decimal(18,4)");
        builder.Property(e => e.TaxAffectation).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.HasOne<Product>().WithMany().HasForeignKey(e => e.ProductId).OnDelete(DeleteBehavior.SetNull);
    }
}

public sealed class TemplateItemDependencyConfiguration : IEntityTypeConfiguration<TemplateItemDependency>
{
    public void Configure(EntityTypeBuilder<TemplateItemDependency> builder)
    {
        builder.ToTable("TemplateItemDependencies");
        builder.ConfigureEntityBase();
        builder.Property(e => e.RelationType).HasMaxLength(32).IsRequired();
        builder.Property(e => e.FactorOrFormula).HasMaxLength(500);
        builder.Property(e => e.UpdatePolicy).HasMaxLength(32).IsRequired();

        builder.HasOne<TemplateItem>().WithMany().HasForeignKey(e => e.SourceItemId).OnDelete(DeleteBehavior.NoAction);
        builder.HasOne<TemplateItem>().WithMany().HasForeignKey(e => e.DependentItemId).OnDelete(DeleteBehavior.NoAction);
    }
}

public sealed class TemplateConditionConfiguration : IEntityTypeConfiguration<TemplateCondition>
{
    public void Configure(EntityTypeBuilder<TemplateCondition> builder)
    {
        builder.ToTable("TemplateConditions");
        builder.ConfigureEntityBase();
        builder.Property(e => e.Title).HasMaxLength(150).IsRequired();
        builder.Property(e => e.Body).HasMaxLength(4000).IsRequired();
        builder.HasOne<CommercialCondition>().WithMany().HasForeignKey(e => e.CommercialConditionId).OnDelete(DeleteBehavior.SetNull);
    }
}

public sealed class QuoteConfiguration : IEntityTypeConfiguration<Quote>
{
    public void Configure(EntityTypeBuilder<Quote> builder)
    {
        builder.ToTable("Quotes", t =>
        {
            t.HasCheckConstraint("CK_Quotes_SnapshotJson", "[SnapshotJson] IS NULL OR ISJSON([SnapshotJson]) = 1");
        });
        builder.ConfigureSyncEntityBase();
        builder.Property(e => e.LocalCode).HasMaxLength(40).IsRequired();
        builder.Property(e => e.QuoteNumber).HasMaxLength(40);
        builder.Property(e => e.ProjectName).HasMaxLength(200).IsRequired();
        builder.Property(e => e.ProjectAddress).HasMaxLength(300);
        builder.Property(e => e.Status).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.CurrencyIso).HasMaxLength(3).IsRequired();
        builder.Property(e => e.TaxMode).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.GlobalDiscountType).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.IssuedAtUtc).HasColumnType("datetime2(3)").IsRequired();
        builder.Property(e => e.ValidUntilUtc).HasColumnType("datetime2(3)").IsRequired();
        builder.Property(e => e.Notes).HasMaxLength(2000);
        builder.Property(e => e.SnapshotJson).HasColumnType("nvarchar(max)");

        builder.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Client>().WithMany().HasForeignKey(e => e.ClientId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<ServiceTemplate>().WithMany().HasForeignKey(e => e.TemplateId).OnDelete(DeleteBehavior.SetNull);
        builder.HasOne<User>().WithMany().HasForeignKey(e => e.CreatedByUserId).OnDelete(DeleteBehavior.Restrict);

        builder.HasMany(e => e.Dimensions).WithOne().HasForeignKey(d => d.QuoteId).OnDelete(DeleteBehavior.Cascade);
        builder.HasMany(e => e.Items).WithOne().HasForeignKey(i => i.QuoteId).OnDelete(DeleteBehavior.Cascade);
        builder.HasMany(e => e.Discounts).WithOne().HasForeignKey(d => d.QuoteId).OnDelete(DeleteBehavior.Cascade);
        builder.HasMany(e => e.Conditions).WithOne().HasForeignKey(c => c.QuoteId).OnDelete(DeleteBehavior.Cascade);
        builder.HasMany(e => e.PaymentSchedules).WithOne().HasForeignKey(p => p.QuoteId).OnDelete(DeleteBehavior.Cascade);

        builder.HasIndex(e => new { e.CompanyId, e.QuoteNumber })
            .IsUnique()
            .HasDatabaseName("UX_Quotes_OfficialNumber")
            .HasFilter("[QuoteNumber] IS NOT NULL AND [DeletedAtUtc] IS NULL");
    }
}

public sealed class QuoteDimensionConfiguration : IEntityTypeConfiguration<QuoteDimension>
{
    public void Configure(EntityTypeBuilder<QuoteDimension> builder)
    {
        builder.ToTable("QuoteDimensions");
        builder.ConfigureEntityBase();
        builder.Property(e => e.Key).HasMaxLength(64).IsRequired();
        builder.Property(e => e.Label).HasMaxLength(150).IsRequired();
        builder.Property(e => e.Unit).HasMaxLength(20).IsRequired();
        builder.Property(e => e.Formula).HasMaxLength(500);
        builder.Property(e => e.Value).HasColumnType("decimal(18,4)");
    }
}

public sealed class QuoteItemConfiguration : IEntityTypeConfiguration<QuoteItem>
{
    public void Configure(EntityTypeBuilder<QuoteItem> builder)
    {
        builder.ToTable("QuoteItems");
        builder.ConfigureEntityBase();
        builder.Property(e => e.Name).HasMaxLength(200).IsRequired();
        builder.Property(e => e.ConceptType).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.InclusionRule).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.Unit).HasMaxLength(20).IsRequired();
        builder.Property(e => e.FormulaUsed).HasMaxLength(500);
        builder.Property(e => e.BaseQuantity).HasColumnType("decimal(18,4)");
        builder.Property(e => e.QuantityWithWaste).HasColumnType("decimal(18,4)");
        builder.Property(e => e.RoundingMode).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.CommercialStep).HasColumnType("decimal(18,4)");
        builder.Property(e => e.FinalQuantity).HasColumnType("decimal(18,4)");
        builder.Property(e => e.LineDiscountType).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.TaxAffectation).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.ExclusionReason).HasMaxLength(500);

        builder.HasOne<Product>().WithMany().HasForeignKey(e => e.ProductId).OnDelete(DeleteBehavior.SetNull);
    }
}

public sealed class QuoteDiscountConfiguration : IEntityTypeConfiguration<QuoteDiscount>
{
    public void Configure(EntityTypeBuilder<QuoteDiscount> builder)
    {
        builder.ToTable("QuoteDiscounts");
        builder.ConfigureEntityBase();
        builder.Property(e => e.Description).HasMaxLength(200).IsRequired();
        builder.Property(e => e.DiscountType).HasConversion<string>().HasMaxLength(32).IsRequired();
    }
}

public sealed class QuoteConditionConfiguration : IEntityTypeConfiguration<QuoteCondition>
{
    public void Configure(EntityTypeBuilder<QuoteCondition> builder)
    {
        builder.ToTable("QuoteConditions");
        builder.ConfigureEntityBase();
        builder.Property(e => e.Title).HasMaxLength(150).IsRequired();
        builder.Property(e => e.Body).HasMaxLength(4000).IsRequired();
    }
}

public sealed class QuotePaymentScheduleConfiguration : IEntityTypeConfiguration<QuotePaymentSchedule>
{
    public void Configure(EntityTypeBuilder<QuotePaymentSchedule> builder)
    {
        builder.ToTable("QuotePaymentSchedules");
        builder.ConfigureSyncEntityBase();
        builder.Property(e => e.Title).HasMaxLength(150).IsRequired();
        builder.Property(e => e.DueDateUtc).HasColumnType("datetime2(3)").IsRequired();
        builder.Property(e => e.Status).HasConversion<string>().HasMaxLength(32).IsRequired();

        builder.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
    }
}
