using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Quotes.Domain.Entities.Auth;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Entities.Clients;

namespace Quotes.Infrastructure.Persistence.Configurations;

public sealed class PaymentLinkConfiguration : IEntityTypeConfiguration<PaymentLink>
{
    public void Configure(EntityTypeBuilder<PaymentLink> builder)
    {
        builder.ToTable("PaymentLinks");
        builder.ConfigureSyncEntityBase();
        builder.Property(link => link.Code).HasMaxLength(16).IsRequired();
        builder.Property(link => link.CreatedByUserId).IsRequired();
        builder.Property(link => link.DocumentType).HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(link => link.DraftPayloadJson).HasColumnType("nvarchar(max)").IsRequired();
        builder.Property(link => link.AmountMinor).IsRequired();
        builder.Property(link => link.CurrencyIso).HasMaxLength(3).IsRequired();
        builder.Property(link => link.Provider).HasMaxLength(24).IsRequired();
        builder.Property(link => link.ExternalPaymentId).HasMaxLength(120);
        builder.Property(link => link.Status).HasConversion<string>().HasMaxLength(24).IsRequired();
        builder.Property(link => link.ExpiresAtUtc).HasColumnType("datetime2(3)").IsRequired();
        builder.HasOne<Company>().WithMany().HasForeignKey(link => link.CompanyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Client>().WithMany().HasForeignKey(link => link.ClientId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(link => link.CreatedByUserId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Receipt>().WithMany().HasForeignKey(link => link.EmittedReceiptId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(link => link.Code).IsUnique();
        builder.HasIndex(link => new { link.Provider, link.ExternalPaymentId }).IsUnique()
            .HasFilter("[ExternalPaymentId] IS NOT NULL");
        builder.HasIndex(link => new { link.CompanyId, link.UpdatedAtUtc, link.Id });
    }
}
