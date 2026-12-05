using System.Text.Json;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Domain.Entities.Clients;
using Quotes.Domain.Enums;
using Quotes.Domain.Services.Validation;

namespace Quotes.Application.Features.Clients;

/// <summary>Datos para crear o actualizar un cliente de la empresa activa.</summary>
public sealed record ClientUpsertRequest(
    ClientDocumentType DocumentType,
    string? DocumentNumber,
    string Name,
    string? Phone,
    string? Email,
    string? Address,
    string? Notes,
    string? CustomFieldsJson = null);

/// <summary>Cliente devuelto por la API, incluidos los campos específicos del rubro.</summary>
public sealed record ClientDto(
    Guid Id,
    ClientDocumentType DocumentType,
    string? DocumentNumber,
    string Name,
    string? Phone,
    string? Email,
    string? Address,
    string? Notes,
    int Version,
    DateTime UpdatedAtUtc,
    DateTime? DeletedAtUtc,
    string? CustomFieldsJson = null)
{
    public static ClientDto From(Client c) => new(c.Id, c.DocumentType, c.DocumentNumber, c.Name, c.Phone, c.Email,
        c.Address, c.Notes, c.Version, c.UpdatedAtUtc, c.DeletedAtUtc, c.CustomFieldsJson);
}

public sealed class ClientUpsertRequestValidator : AbstractValidator<ClientUpsertRequest>
{
    public ClientUpsertRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(200).WithName("Nombre");
        RuleFor(x => x.Email).EmailAddress().MaximumLength(150).When(x => !string.IsNullOrWhiteSpace(x.Email)).WithName("Correo");
        RuleFor(x => x.Address).MaximumLength(300).WithName("Direccion");
        RuleFor(x => x.Notes).MaximumLength(1000).WithName("Notas");
        RuleFor(x => x.CustomFieldsJson)
            .MaximumLength(20000)
            .Must(IsJsonObject)
            .When(x => !string.IsNullOrWhiteSpace(x.CustomFieldsJson))
            .WithMessage("Los campos personalizados deben ser un objeto JSON valido de hasta 20000 caracteres.");
        RuleFor(x => x.Phone)
            .Must(PeruDocumentValidator.IsValidMobile)
            .When(x => !string.IsNullOrWhiteSpace(x.Phone))
            .WithMessage("El celular debe tener 9 digitos e iniciar con 9.");

        RuleFor(x => x.DocumentNumber)
            .Must(PeruDocumentValidator.IsValidDni)
            .When(x => x.DocumentType == ClientDocumentType.DNI)
            .WithMessage("El DNI debe tener 8 digitos.");
        RuleFor(x => x.DocumentNumber)
            .Must(PeruDocumentValidator.IsValidRuc)
            .When(x => x.DocumentType == ClientDocumentType.RUC)
            .WithMessage("El RUC no es valido (11 digitos y digito verificador correcto).");
        RuleFor(x => x.DocumentNumber)
            .NotEmpty().MaximumLength(20)
            .When(x => x.DocumentType is ClientDocumentType.CARNET_EXTRANJERIA or ClientDocumentType.PASAPORTE)
            .WithName("Numero de documento");
    }

    private static bool IsJsonObject(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return true;
        }

        try
        {
            using var document = JsonDocument.Parse(json);
            return document.RootElement.ValueKind == JsonValueKind.Object;
        }
        catch (JsonException)
        {
            return false;
        }
    }
}

public sealed class ClientsService : MasterDataService<Client, ClientUpsertRequest, ClientDto>
{
    public ClientsService(IAppDbContext db, ICurrentUser currentUser, IValidator<ClientUpsertRequest> validator)
        : base(db, currentUser, validator)
    {
    }

    protected override DbSet<Client> Set => Db.Clients;
    protected override string EntityLabel => "cliente";
    protected override ClientDto ToDto(Client entity) => ClientDto.From(entity);

    protected override void Apply(Client entity, ClientUpsertRequest r, bool isNew)
    {
        entity.DocumentType = r.DocumentType;
        entity.DocumentNumber = r.DocumentType == ClientDocumentType.SIN_DOCUMENTO ? null : Clean(r.DocumentNumber);
        entity.Name = r.Name.Trim();
        entity.Phone = Clean(r.Phone);
        entity.Email = Clean(r.Email)?.ToLowerInvariant();
        entity.Address = Clean(r.Address);
        entity.Notes = Clean(r.Notes);
        entity.CustomFieldsJson = Clean(r.CustomFieldsJson);
    }

    protected override async Task EnsureBusinessRulesAsync(Client entity, bool isNew, CancellationToken ct)
    {
        if (entity.DocumentNumber is null) return;

        var duplicado = await Db.Clients.AnyAsync(c =>
            c.Id != entity.Id && c.DocumentType == entity.DocumentType && c.DocumentNumber == entity.DocumentNumber, ct);
        if (duplicado)
        {
            throw AppException.Conflict("CLIENT_DOCUMENT_DUPLICATED", "Ya existe un cliente registrado con ese documento.");
        }
    }

    protected override IQueryable<Client> ApplySearch(IQueryable<Client> query, string search) =>
        query.Where(c => c.Name.Contains(search) || (c.DocumentNumber != null && c.DocumentNumber.Contains(search)));

    protected override IOrderedQueryable<Client> ApplyOrder(IQueryable<Client> query) =>
        query.OrderBy(c => c.Name).ThenBy(c => c.Id);
}
