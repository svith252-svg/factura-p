using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Quotes.Domain.Common;
using Quotes.Domain.Entities.Auth;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Entities.Catalog;
using Quotes.Domain.Entities.Clients;
using Quotes.Domain.Entities.Quotes;
using Quotes.Domain.Entities.Settings;
using Quotes.Domain.Entities.Sync;

namespace Quotes.Infrastructure.Persistence.Configurations;

internal static class ConfigurationExtensions
{
    public static void ConfigureEntityBase<T>(this EntityTypeBuilder<T> builder) where T : EntityBase
    {
        builder.HasKey(e => e.Id);
        builder.Property(e => e.Id).ValueGeneratedNever();
        builder.Property(e => e.CreatedAtUtc).HasColumnType("datetime2(3)").IsRequired();
        builder.Property(e => e.UpdatedAtUtc).HasColumnType("datetime2(3)").IsRequired();
    }

    public static void ConfigureSyncEntityBase<T>(this EntityTypeBuilder<T> builder) where T : SyncEntityBase
    {
        builder.ConfigureEntityBase();
        builder.Property(e => e.CompanyId).IsRequired();
        builder.Property(e => e.Version).HasDefaultValue(1).IsConcurrencyToken().IsRequired();
        builder.Property(e => e.DeletedAtUtc).HasColumnType("datetime2(3)");
        builder.HasIndex(e => new { e.CompanyId, e.UpdatedAtUtc, e.Id });
    }
}

public sealed class CompanyConfiguration : IEntityTypeConfiguration<Company>
{
    public void Configure(EntityTypeBuilder<Company> builder)
    {
        builder.ToTable("Companies");
        builder.ConfigureEntityBase();
        builder.Property(e => e.Name).HasMaxLength(200).IsRequired();
        builder.Property(e => e.CiiuCode).HasMaxLength(10);
        builder.Property(e => e.CiiuDescription).HasMaxLength(200);
        builder.Property(e => e.IsActive).IsRequired();
    }
}

public sealed class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> builder)
    {
        builder.ToTable("Users");
        builder.ConfigureSyncEntityBase();
        builder.Property(e => e.Email).HasMaxLength(150).IsRequired();
        builder.Property(e => e.PasswordHash).HasMaxLength(200).IsRequired();
        builder.Property(e => e.FullName).HasMaxLength(200).IsRequired();
        builder.Property(e => e.Role).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.IsActive).IsRequired();

        builder.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(e => new { e.CompanyId, e.Email })
            .IsUnique()
            .HasDatabaseName("UX_Users_Company_Email")
            .HasFilter("[DeletedAtUtc] IS NULL");
    }
}

public sealed class RefreshTokenConfiguration : IEntityTypeConfiguration<RefreshToken>
{
    public void Configure(EntityTypeBuilder<RefreshToken> builder)
    {
        builder.ToTable("RefreshTokens");
        builder.ConfigureEntityBase();
        builder.Property(e => e.TokenHash).HasMaxLength(128).IsRequired();
        builder.Property(e => e.ExpiresAtUtc).HasColumnType("datetime2(3)").IsRequired();
        builder.Property(e => e.RevokedAtUtc).HasColumnType("datetime2(3)");
        builder.Property(e => e.ReplacedByTokenHash).HasMaxLength(128);

        builder.HasOne<User>().WithMany().HasForeignKey(e => e.UserId).OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(e => e.TokenHash).IsUnique();
        builder.HasIndex(e => new { e.UserId, e.RevokedAtUtc });
    }
}

public sealed class BusinessProfileConfiguration : IEntityTypeConfiguration<BusinessProfile>
{
    public void Configure(EntityTypeBuilder<BusinessProfile> builder)
    {
        builder.ToTable("BusinessProfiles", t =>
        {
            t.HasCheckConstraint("CK_BusinessProfiles_BankInfoJson", "[BankInfoJson] IS NULL OR ISJSON([BankInfoJson]) = 1");
            t.HasCheckConstraint("CK_BusinessProfiles_PdfPreferencesJson", "[PdfPreferencesJson] IS NULL OR ISJSON([PdfPreferencesJson]) = 1");
        });
        builder.ConfigureSyncEntityBase();
        builder.Property(e => e.TradeName).HasMaxLength(200).IsRequired();
        builder.Property(e => e.LegalName).HasMaxLength(200).IsRequired();
        builder.Property(e => e.TaxIdLabel).HasMaxLength(20).IsRequired();
        builder.Property(e => e.TaxIdNumber).HasMaxLength(20).IsRequired();
        builder.Property(e => e.LogoUrl).HasMaxLength(500);
        builder.Property(e => e.SignatureUrl).HasMaxLength(500);
        builder.Property(e => e.Phone).HasMaxLength(30);
        builder.Property(e => e.WhatsApp).HasMaxLength(30);
        builder.Property(e => e.Email).HasMaxLength(150);
        builder.Property(e => e.Address).HasMaxLength(300);
        builder.Property(e => e.Website).HasMaxLength(200);
        builder.Property(e => e.ManagerName).HasMaxLength(150);
        builder.Property(e => e.ManagerTitle).HasMaxLength(150);
        builder.Property(e => e.BankInfoJson).HasColumnType("nvarchar(max)");
        builder.Property(e => e.BrandPrimaryHex).HasMaxLength(7).IsRequired();
        builder.Property(e => e.CountryCode).HasMaxLength(2).IsRequired();
        builder.Property(e => e.CurrencyIso).HasMaxLength(3).IsRequired();
        builder.Property(e => e.TaxMode).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.PdfPreferencesJson).HasColumnType("nvarchar(max)");

        builder.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(e => e.CompanyId)
            .IsUnique()
            .HasDatabaseName("UX_BusinessProfiles_Company")
            .HasFilter("[DeletedAtUtc] IS NULL");
    }
}

public sealed class CommercialConditionConfiguration : IEntityTypeConfiguration<CommercialCondition>
{
    public void Configure(EntityTypeBuilder<CommercialCondition> builder)
    {
        builder.ToTable("CommercialConditions");
        builder.ConfigureSyncEntityBase();
        builder.Property(e => e.Title).HasMaxLength(150).IsRequired();
        builder.Property(e => e.Body).HasMaxLength(4000).IsRequired();
        builder.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
    }
}

public sealed class CategoryConfiguration : IEntityTypeConfiguration<Category>
{
    public void Configure(EntityTypeBuilder<Category> builder)
    {
        builder.ToTable("Categories");
        builder.ConfigureSyncEntityBase();
        builder.Property(e => e.Name).HasMaxLength(120).IsRequired();
        builder.Property(e => e.Description).HasMaxLength(500);

        builder.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(e => new { e.CompanyId, e.Name })
            .IsUnique()
            .HasDatabaseName("UX_Categories_Company_Name")
            .HasFilter("[DeletedAtUtc] IS NULL");
    }
}

public sealed class ProductConfiguration : IEntityTypeConfiguration<Product>
{
    public void Configure(EntityTypeBuilder<Product> builder)
    {
        builder.ToTable("Products");
        builder.ConfigureSyncEntityBase();
        builder.Property(e => e.Code).HasMaxLength(50);
        builder.Property(e => e.Name).HasMaxLength(200).IsRequired();
        builder.Property(e => e.Description).HasMaxLength(1000);
        builder.Property(e => e.Unit).HasMaxLength(20).IsRequired();
        builder.Property(e => e.TaxAffectation).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.CommercialYield).HasColumnType("decimal(18,4)");
        builder.Property(e => e.CommercialStep).HasColumnType("decimal(18,4)");

        builder.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Category>().WithMany().HasForeignKey(e => e.CategoryId).OnDelete(DeleteBehavior.SetNull);
        builder.HasIndex(e => new { e.CompanyId, e.Code })
            .IsUnique()
            .HasDatabaseName("UX_Products_Company_Code")
            .HasFilter("[Code] IS NOT NULL AND [DeletedAtUtc] IS NULL");
    }
}

public sealed class ClientConfiguration : IEntityTypeConfiguration<Client>
{
    public void Configure(EntityTypeBuilder<Client> builder)
    {
        builder.ToTable("Clients");
        builder.ConfigureSyncEntityBase();
        builder.Property(e => e.DocumentType).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.DocumentNumber).HasMaxLength(20);
        builder.Property(e => e.Name).HasMaxLength(200).IsRequired();
        builder.Property(e => e.Phone).HasMaxLength(30);
        builder.Property(e => e.Email).HasMaxLength(150);
        builder.Property(e => e.Address).HasMaxLength(300);
        builder.Property(e => e.Notes).HasMaxLength(1000);

        builder.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(e => new { e.CompanyId, e.DocumentType, e.DocumentNumber })
            .IsUnique()
            .HasDatabaseName("UX_Clients_Company_Doc")
            .HasFilter("[DocumentNumber] IS NOT NULL AND [DeletedAtUtc] IS NULL");
    }
}

public sealed class DocumentSeriesConfiguration : IEntityTypeConfiguration<DocumentSeries>
{
    public void Configure(EntityTypeBuilder<DocumentSeries> builder)
    {
        builder.ToTable("DocumentSeries");
        builder.ConfigureSyncEntityBase();
        builder.Property(e => e.DocumentType).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.SeriesCode).HasMaxLength(10).IsRequired();

        builder.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(e => new { e.CompanyId, e.DocumentType, e.SeriesCode })
            .IsUnique()
            .HasDatabaseName("UX_DocumentSeries_Company_Type_Code")
            .HasFilter("[DeletedAtUtc] IS NULL");
    }
}

public sealed class QuoteNumberSeriesConfiguration : IEntityTypeConfiguration<QuoteNumberSeries>
{
    public void Configure(EntityTypeBuilder<QuoteNumberSeries> builder)
    {
        builder.ToTable("QuoteNumberSeries");
        builder.ConfigureEntityBase();
        builder.Property(e => e.Prefix).HasMaxLength(10).IsRequired();

        builder.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(e => new { e.CompanyId, e.Year, e.Prefix })
            .IsUnique()
            .HasDatabaseName("UX_QuoteNumberSeries_Company_Year_Prefix");
    }
}

public sealed class SyncProcessedKeyConfiguration : IEntityTypeConfiguration<SyncProcessedKey>
{
    public void Configure(EntityTypeBuilder<SyncProcessedKey> builder)
    {
        builder.ToTable("SyncProcessedKeys", t =>
        {
            t.HasCheckConstraint("CK_SyncProcessedKeys_ResponseJson", "ISJSON([ResponseJson]) = 1");
        });
        builder.HasKey(e => e.IdempotencyKey);
        builder.Property(e => e.IdempotencyKey).ValueGeneratedNever();
        builder.Property(e => e.ProcessedAtUtc).HasColumnType("datetime2(3)").IsRequired();
        builder.Property(e => e.ResponseJson).HasColumnType("nvarchar(max)").IsRequired();

        builder.HasIndex(e => new { e.CompanyId, e.ProcessedAtUtc });
    }
}
