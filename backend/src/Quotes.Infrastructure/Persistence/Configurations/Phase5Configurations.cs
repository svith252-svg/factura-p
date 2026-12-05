using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Quotes.Domain.Entities.Auth;
using Quotes.Domain.Entities.Billing;

namespace Quotes.Infrastructure.Persistence.Configurations;

public sealed class CompanyFiscalConfigConfiguration : IEntityTypeConfiguration<CompanyFiscalConfig>
{
    public void Configure(EntityTypeBuilder<CompanyFiscalConfig> builder)
    {
        builder.ToTable("CompanyFiscalConfigs");
        builder.ConfigureEntityBase();
        builder.Property(e => e.CompanyId).IsRequired();
        builder.Property(e => e.Ruc).HasMaxLength(11).IsRequired();
        builder.Property(e => e.SolUserEncrypted).HasColumnType("nvarchar(max)");
        builder.Property(e => e.SolPasswordEncrypted).HasColumnType("nvarchar(max)");
        builder.Property(e => e.PfxBlobEncrypted).HasColumnType("nvarchar(max)");
        builder.Property(e => e.PfxPasswordEncrypted).HasColumnType("nvarchar(max)");
        builder.Property(e => e.CertificateSubject).HasMaxLength(1000);
        builder.Property(e => e.CertificateExpiresAtUtc).HasColumnType("datetime2(3)");
        builder.Property(e => e.Environment).HasConversion<string>().HasMaxLength(16).IsRequired();
        builder.Property(e => e.ProviderType).HasMaxLength(32).IsRequired();
        builder.Property(e => e.LastConnectionTestAtUtc).HasColumnType("datetime2(3)");

        builder.HasOne<Company>().WithOne().HasForeignKey<CompanyFiscalConfig>(e => e.CompanyId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}

public sealed class FiscalOutboxMessageConfiguration : IEntityTypeConfiguration<FiscalOutboxMessage>
{
    public void Configure(EntityTypeBuilder<FiscalOutboxMessage> builder)
    {
        builder.ToTable("FiscalOutboxMessages");
        builder.ConfigureEntityBase();
        builder.Property(e => e.CompanyId).IsRequired();
        builder.Property(e => e.AggregateType).HasMaxLength(40).IsRequired();
        builder.Property(e => e.Action).HasMaxLength(50).IsRequired();
        builder.Property(e => e.Status).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.NextAttemptAtUtc).HasColumnType("datetime2(3)");
        builder.Property(e => e.LastErrorCode).HasMaxLength(100);
        builder.Property(e => e.LastErrorMessage).HasMaxLength(2000);
        builder.Property(e => e.ProcessedAtUtc).HasColumnType("datetime2(3)");

        builder.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(e => new { e.Status, e.NextAttemptAtUtc });
        builder.HasIndex(e => new { e.CompanyId, e.Status });
    }
}

public sealed class SunatDailySummaryConfiguration : IEntityTypeConfiguration<SunatDailySummary>
{
    public void Configure(EntityTypeBuilder<SunatDailySummary> builder)
    {
        builder.ToTable("SunatDailySummaries");
        builder.ConfigureSyncEntityBase();
        builder.Property(e => e.SummaryType).HasMaxLength(8).IsRequired();
        builder.Property(e => e.ReferenceDate).HasColumnType("date").IsRequired();
        builder.Property(e => e.Identifier).HasMaxLength(50).IsRequired();
        builder.Property(e => e.TicketNumber).HasMaxLength(100);
        builder.Property(e => e.TaxStatus).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.XmlUrl).HasMaxLength(500);
        builder.Property(e => e.CdrUrl).HasMaxLength(500);
        builder.Property(e => e.IncludedReceiptIdsJson).HasColumnType("nvarchar(max)").IsRequired();

        builder.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
    }
}
