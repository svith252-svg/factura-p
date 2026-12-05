using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Quotes.Domain.Entities.Auth;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Entities.CashFlow;
using Quotes.Domain.Entities.Catalog;
using Quotes.Domain.Entities.Clients;
using Quotes.Domain.Entities.Quotes;
using Quotes.Domain.Enums;

namespace Quotes.Infrastructure.Persistence.Configurations;

public sealed class FinancialAccountConfiguration : IEntityTypeConfiguration<FinancialAccount>
{
    public void Configure(EntityTypeBuilder<FinancialAccount> builder)
    {
        builder.ToTable("FinancialAccounts");
        builder.ConfigureSyncEntityBase();
        builder.Property(e => e.Name).HasMaxLength(150).IsRequired();
        builder.Property(e => e.AccountType).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.BankOrProviderName).HasMaxLength(120);
        builder.Property(e => e.AccountNumberOrAlias).HasMaxLength(80);
        builder.Property(e => e.CurrencyIso).HasMaxLength(3).IsRequired();

        builder.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
    }
}

public sealed class CashCategoryConfiguration : IEntityTypeConfiguration<CashCategory>
{
    public void Configure(EntityTypeBuilder<CashCategory> builder)
    {
        builder.ToTable("CashCategories");
        builder.ConfigureSyncEntityBase();
        builder.Property(e => e.Name).HasMaxLength(150).IsRequired();
        builder.Property(e => e.MovementType).HasConversion<string>().HasMaxLength(32).IsRequired();

        builder.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
    }
}

public sealed class CashSessionConfiguration : IEntityTypeConfiguration<CashSession>
{
    public void Configure(EntityTypeBuilder<CashSession> builder)
    {
        builder.ToTable("CashSessions", t =>
        {
            t.HasCheckConstraint("CK_CashSessions_OpeningJson", "[OpeningDenominationsJson] IS NULL OR ISJSON([OpeningDenominationsJson]) = 1");
            t.HasCheckConstraint("CK_CashSessions_ClosingJson", "[ClosingDenominationsJson] IS NULL OR ISJSON([ClosingDenominationsJson]) = 1");
        });
        builder.ConfigureSyncEntityBase();
        builder.Property(e => e.OpenedAtUtc).HasColumnType("datetime2(3)").IsRequired();
        builder.Property(e => e.ClosedAtUtc).HasColumnType("datetime2(3)");
        builder.Property(e => e.OpeningDenominationsJson).HasColumnType("nvarchar(max)");
        builder.Property(e => e.ClosingDenominationsJson).HasColumnType("nvarchar(max)");
        builder.Property(e => e.Status).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.OpeningNotes).HasMaxLength(500);
        builder.Property(e => e.ClosingNotes).HasMaxLength(500);

        builder.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<FinancialAccount>().WithMany().HasForeignKey(e => e.FinancialAccountId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(e => e.OpenedByUserId).OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(e => e.FinancialAccountId)
            .IsUnique()
            .HasDatabaseName("UX_CashSessions_OpenPerAccount")
            .HasFilter("[Status] IN ('ABIERTA', 'EN_ARQUEO') AND [DeletedAtUtc] IS NULL");
    }
}

public sealed class CashMovementConfiguration : IEntityTypeConfiguration<CashMovement>
{
    public void Configure(EntityTypeBuilder<CashMovement> builder)
    {
        builder.ToTable("CashMovements", t =>
        {
            t.HasCheckConstraint("CK_CashMovements_AmountPositive", "[AmountMinor] > 0");
        });
        builder.ConfigureSyncEntityBase();
        builder.Property(e => e.MovementType).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.PaymentMethod).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.CurrencyIso).HasMaxLength(3).IsRequired();
        builder.Property(e => e.ExchangeRate).HasColumnType("decimal(18,6)");
        builder.Property(e => e.OccurredAtUtc).HasColumnType("datetime2(3)").IsRequired();
        builder.Property(e => e.Description).HasMaxLength(400).IsRequired();
        builder.Property(e => e.ReferenceNumber).HasMaxLength(100);
        builder.Property(e => e.SupplierName).HasMaxLength(200);
        builder.Property(e => e.ReversalReason).HasMaxLength(500);
        builder.Property(e => e.Status).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.AttachmentUrl).HasMaxLength(500);

        builder.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<FinancialAccount>().WithMany().HasForeignKey(e => e.FinancialAccountId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<CashSession>().WithMany().HasForeignKey(e => e.CashSessionId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<CashCategory>().WithMany().HasForeignKey(e => e.CategoryId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Quote>().WithMany().HasForeignKey(e => e.QuoteId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Client>().WithMany().HasForeignKey(e => e.ClientId).OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(e => new { e.CompanyId, e.OccurredAtUtc });
        builder.HasIndex(e => new { e.FinancialAccountId, e.Status });
        builder.HasIndex(e => new { e.QuoteId, e.MovementType, e.Status });
    }
}

public sealed class ReceiptConfiguration : IEntityTypeConfiguration<Receipt>
{
    public void Configure(EntityTypeBuilder<Receipt> builder)
    {
        builder.ToTable("Receipts", t =>
        {
            t.HasCheckConstraint("CK_Receipts_SnapshotJson", "[SnapshotJson] IS NULL OR ISJSON([SnapshotJson]) = 1");
        });
        builder.ConfigureSyncEntityBase();
        builder.Property(e => e.DocumentType).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.SeriesCode).HasMaxLength(10).IsRequired();
        builder.Property(e => e.FullNumber).HasMaxLength(30);
        builder.Property(e => e.LocalReceiptCode).HasMaxLength(40).IsRequired();
        builder.Property(e => e.ClientDocumentType).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.ClientDocumentNumber).HasMaxLength(20);
        builder.Property(e => e.ClientName).HasMaxLength(200).IsRequired();
        builder.Property(e => e.ClientAddress).HasMaxLength(300);
        builder.Property(e => e.IssuedAtUtc).HasColumnType("datetime2(3)").IsRequired();
        builder.Property(e => e.DueDateUtc).HasColumnType("datetime2(3)");
        builder.Property(e => e.CurrencyIso).HasMaxLength(3).IsRequired();
        builder.Property(e => e.TaxMode).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.AmountInWords).HasMaxLength(500).IsRequired();
        builder.Property(e => e.PaymentCondition).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.Status).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.CreditNoteReasonCode).HasMaxLength(10);
        builder.Property(e => e.CreditNoteReasonDescription).HasMaxLength(300);
        builder.Property(e => e.VoidReason).HasMaxLength(500);
        builder.Property(e => e.VoidedAtUtc).HasColumnType("datetime2(3)");
        builder.Property(e => e.TaxStatus).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.IdempotencyKey).HasMaxLength(128);
        builder.Property(e => e.SunatEnvironment).HasConversion<string>().HasMaxLength(16)
            .HasDefaultValue(SunatEnvironment.BETA);
        builder.Property(e => e.SunatResponseCode).HasMaxLength(50);
        builder.Property(e => e.SunatHumanMessage).HasMaxLength(2000);
        builder.Property(e => e.NextRetryAtUtc).HasColumnType("datetime2(3)");
        builder.Property(e => e.CreditInstallmentsJson).HasColumnType("nvarchar(max)");
        builder.Property(e => e.DetractionCode).HasMaxLength(10);
        builder.Property(e => e.CustomFieldsJson).HasColumnType("nvarchar(max)");
        builder.Property(e => e.ExternalTaxId).HasMaxLength(100);
        builder.Property(e => e.HashCode).HasMaxLength(128);
        builder.Property(e => e.QrPayload).HasMaxLength(500);
        builder.Property(e => e.XmlUrl).HasMaxLength(500);
        builder.Property(e => e.CdrUrl).HasMaxLength(500);
        builder.Property(e => e.SnapshotJson).HasColumnType("nvarchar(max)");

        builder.HasOne<Company>().WithMany().HasForeignKey(e => e.CompanyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<DocumentSeries>().WithMany().HasForeignKey(e => e.DocumentSeriesId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Quote>().WithMany().HasForeignKey(e => e.QuoteId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Client>().WithMany().HasForeignKey(e => e.ClientId).OnDelete(DeleteBehavior.Restrict);

        builder.HasMany(e => e.Items).WithOne().HasForeignKey(i => i.ReceiptId).OnDelete(DeleteBehavior.Cascade);
        builder.HasMany(e => e.Payments).WithOne().HasForeignKey(p => p.ReceiptId).OnDelete(DeleteBehavior.Cascade);
        builder.HasMany(e => e.TaxLogs).WithOne().HasForeignKey(l => l.ReceiptId).OnDelete(DeleteBehavior.Cascade);

        builder.HasIndex(e => new { e.CompanyId, e.DocumentType, e.SeriesCode, e.Correlative })
            .IsUnique()
            .HasDatabaseName("UX_Receipts_OfficialNumber")
            .HasFilter("[Correlative] IS NOT NULL AND [DeletedAtUtc] IS NULL");
        builder.HasIndex(e => new { e.CompanyId, e.IdempotencyKey })
            .IsUnique()
            .HasDatabaseName("UX_Receipts_Company_IdempotencyKey")
            .HasFilter("[IdempotencyKey] IS NOT NULL");
    }
}

public sealed class ReceiptItemConfiguration : IEntityTypeConfiguration<ReceiptItem>
{
    public void Configure(EntityTypeBuilder<ReceiptItem> builder)
    {
        builder.ToTable("ReceiptItems");
        builder.ConfigureEntityBase();
        builder.Property(e => e.Description).HasMaxLength(300).IsRequired();
        builder.Property(e => e.Unit).HasMaxLength(20).IsRequired();
        builder.Property(e => e.Quantity).HasColumnType("decimal(18,4)");
        builder.Property(e => e.TaxAffectation).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.UnitSunatCode).HasMaxLength(10).HasDefaultValue("NIU").IsRequired();
        builder.Property(e => e.TaxAffectationSunatCode).HasMaxLength(10).HasDefaultValue("10").IsRequired();

        builder.HasOne<Product>().WithMany().HasForeignKey(e => e.ProductId).OnDelete(DeleteBehavior.SetNull);
        builder.HasOne<QuoteItem>().WithMany().HasForeignKey(e => e.QuoteItemId).OnDelete(DeleteBehavior.SetNull);
    }
}

public sealed class ReceiptPaymentConfiguration : IEntityTypeConfiguration<ReceiptPayment>
{
    public void Configure(EntityTypeBuilder<ReceiptPayment> builder)
    {
        builder.ToTable("ReceiptPayments");
        builder.ConfigureEntityBase();
        builder.Property(e => e.PaymentMethod).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(e => e.ReferenceNumber).HasMaxLength(100);
        builder.Property(e => e.PaidAtUtc).HasColumnType("datetime2(3)").IsRequired();

        builder.HasOne<FinancialAccount>().WithMany().HasForeignKey(e => e.FinancialAccountId).OnDelete(DeleteBehavior.Restrict);
    }
}

public sealed class ReceiptTaxLogConfiguration : IEntityTypeConfiguration<ReceiptTaxLog>
{
    public void Configure(EntityTypeBuilder<ReceiptTaxLog> builder)
    {
        builder.ToTable("ReceiptTaxLogs", t =>
        {
            t.HasCheckConstraint("CK_ReceiptTaxLogs_ReqJson", "ISJSON([RequestPayloadJson]) = 1");
            t.HasCheckConstraint("CK_ReceiptTaxLogs_ResJson", "ISJSON([ResponsePayloadJson]) = 1");
        });
        builder.ConfigureEntityBase();
        builder.Property(e => e.ProviderCode).HasMaxLength(32).IsRequired();
        builder.Property(e => e.Action).HasMaxLength(50).IsRequired();
        builder.Property(e => e.RequestPayloadJson).HasColumnType("nvarchar(max)").IsRequired();
        builder.Property(e => e.ResponsePayloadJson).HasColumnType("nvarchar(max)").IsRequired();
    }
}
