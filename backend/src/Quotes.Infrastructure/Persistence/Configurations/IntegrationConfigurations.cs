using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Quotes.Domain.Entities.Auth;
using Quotes.Domain.Entities.Integrations;

namespace Quotes.Infrastructure.Persistence.Configurations;

public sealed class CompanyApiKeyConfiguration : IEntityTypeConfiguration<CompanyApiKey>
{
    public void Configure(EntityTypeBuilder<CompanyApiKey> builder)
    {
        builder.ToTable("CompanyApiKeys");
        builder.ConfigureSyncEntityBase();
        builder.Property(entity => entity.Name).HasMaxLength(100).IsRequired();
        builder.Property(entity => entity.KeyPrefix).HasMaxLength(24).IsRequired();
        builder.Property(entity => entity.KeyHash).HasMaxLength(64).IsRequired();
        builder.Property(entity => entity.ScopesJson).HasColumnType("nvarchar(max)").IsRequired();
        builder.Property(entity => entity.LastUsedAtUtc).HasColumnType("datetime2(3)");
        builder.Property(entity => entity.ExpiresAtUtc).HasColumnType("datetime2(3)");
        builder.Property(entity => entity.IsActive).HasDefaultValue(true);
        builder.HasOne<Company>().WithMany().HasForeignKey(entity => entity.CompanyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(entity => entity.CreatedByUserId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(entity => entity.KeyHash).IsUnique();
        builder.HasIndex(entity => new { entity.CompanyId, entity.UpdatedAtUtc, entity.Id });
    }
}

public sealed class WebhookEndpointConfiguration : IEntityTypeConfiguration<WebhookEndpoint>
{
    public void Configure(EntityTypeBuilder<WebhookEndpoint> builder)
    {
        builder.ToTable("WebhookEndpoints");
        builder.ConfigureSyncEntityBase();
        builder.Property(entity => entity.Url).HasMaxLength(2048).IsRequired();
        builder.Property(entity => entity.SigningSecretEncrypted).HasColumnType("nvarchar(max)").IsRequired();
        builder.Property(entity => entity.SubscribedEventsJson).HasColumnType("nvarchar(max)").IsRequired();
        builder.Property(entity => entity.IsActive).HasDefaultValue(true);
        builder.HasOne<Company>().WithMany().HasForeignKey(entity => entity.CompanyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(entity => new { entity.CompanyId, entity.UpdatedAtUtc, entity.Id });
    }
}

public sealed class WebhookDeliveryConfiguration : IEntityTypeConfiguration<WebhookDelivery>
{
    public void Configure(EntityTypeBuilder<WebhookDelivery> builder)
    {
        builder.ToTable("WebhookDeliveries");
        builder.ConfigureSyncEntityBase();
        builder.Property(entity => entity.EventKey).HasMaxLength(160).IsRequired();
        builder.Property(entity => entity.EventType).HasMaxLength(100).IsRequired();
        builder.Property(entity => entity.PayloadJson).HasColumnType("nvarchar(max)").IsRequired();
        builder.Property(entity => entity.Status).HasConversion<string>().HasMaxLength(24).IsRequired();
        builder.Property(entity => entity.NextAttemptAtUtc).HasColumnType("datetime2(3)");
        builder.Property(entity => entity.DeliveredAtUtc).HasColumnType("datetime2(3)");
        builder.Property(entity => entity.ProcessingAtUtc).HasColumnType("datetime2(3)");
        builder.Property(entity => entity.LastErrorMessage).HasMaxLength(2000);
        builder.HasOne<Company>().WithMany().HasForeignKey(entity => entity.CompanyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<WebhookEndpoint>().WithMany().HasForeignKey(entity => entity.WebhookEndpointId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(entity => new { entity.Status, entity.NextAttemptAtUtc });
        builder.HasIndex(entity => new { entity.WebhookEndpointId, entity.EventKey }).IsUnique();
        builder.HasIndex(entity => new { entity.CompanyId, entity.WebhookEndpointId, entity.CreatedAtUtc });
    }
}
