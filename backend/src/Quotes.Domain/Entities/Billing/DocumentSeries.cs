using Quotes.Domain.Common;
using Quotes.Domain.Enums;

namespace Quotes.Domain.Entities.Billing;

/// <summary>
/// Serie de comprobantes (B001, F001, BC01...). LastCorrelative solo lo modifica el servidor
/// dentro de la transaccion de emision.
/// </summary>
public class DocumentSeries : SyncEntityBase
{
    public DocumentType DocumentType { get; set; }
    public string SeriesCode { get; set; } = string.Empty;
    public string EstablishmentCode { get; set; } = "0000";
    public SunatEnvironment Environment { get; set; } = SunatEnvironment.BETA;
    public long LastCorrelative { get; set; }
    public bool IsDefault { get; set; }
    public bool IsElectronic { get; set; }
    public bool IsActive { get; set; } = true;
}
