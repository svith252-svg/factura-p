using Quotes.Domain.Common;
using Quotes.Domain.Enums;

namespace Quotes.Domain.Entities.Clients;

public class Client : SyncEntityBase
{
    public ClientDocumentType DocumentType { get; set; } = ClientDocumentType.SIN_DOCUMENTO;
    public string? DocumentNumber { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Phone { get; set; }
    public string? Email { get; set; }
    public string? Address { get; set; }
    public string? Notes { get; set; }
    public string? CustomFieldsJson { get; set; }
}
