using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Domain.Enums;

namespace Quotes.Infrastructure.Persistence;

/// <summary>
/// Asignacion atomica de correlativos de comprobantes usando bloqueo pesimista UPDLOCK/HOLDLOCK/ROWLOCK.
/// Se ejecuta en SQL directo dentro de la transaccion activa para evitar duplicados bajo concurrencia.
/// </summary>
public sealed class SqlSeriesGenerator : ISqlSeriesGenerator
{
    private readonly AppDbContext _db;
    private readonly IDateTimeProvider _clock;

    public SqlSeriesGenerator(AppDbContext db, IDateTimeProvider clock)
    {
        _db = db;
        _clock = clock;
    }

    public async Task<NextDocumentCorrelativeResult> NextCorrelativeAsync(
        Guid companyId,
        DocumentType documentType,
        Guid? documentSeriesId,
        CancellationToken ct)
    {
        var conn = _db.Database.GetDbConnection();
        if (conn.State != ConnectionState.Open)
        {
            await conn.OpenAsync(ct);
        }

        var currentTx = _db.Database.CurrentTransaction?.GetDbTransaction()
                        ?? throw AppException.BadRequest("TRANSACTION_REQUIRED", "La asignacion de correlativo requiere una transaccion activa.");

        var now = _clock.UtcNow;

        await using var cmd = conn.CreateCommand();
        cmd.Transaction = currentTx;

        if (documentSeriesId.HasValue && documentSeriesId.Value != Guid.Empty)
        {
            cmd.CommandText = @"
DECLARE @SelectedId UNIQUEIDENTIFIER;
DECLARE @SeriesCode NVARCHAR(10);
DECLARE @NextCorr BIGINT;

SELECT TOP 1 @SelectedId = Id, @SeriesCode = SeriesCode
FROM DocumentSeries WITH (UPDLOCK, HOLDLOCK, ROWLOCK)
WHERE CompanyId = @CompanyId
  AND DocumentType = @DocumentType
  AND Id = @DocumentSeriesId
  AND IsActive = 1
  AND DeletedAtUtc IS NULL;

IF @SelectedId IS NULL
BEGIN
    SELECT CAST(NULL AS UNIQUEIDENTIFIER) AS SeriesId, CAST(NULL AS NVARCHAR(10)) AS SeriesCode, CAST(0 AS BIGINT) AS Correlative;
    RETURN;
END

UPDATE DocumentSeries
SET @NextCorr = LastCorrelative = LastCorrelative + 1,
    UpdatedAtUtc = @NowUtc
WHERE Id = @SelectedId;

SELECT @SelectedId AS SeriesId, @SeriesCode AS SeriesCode, @NextCorr AS Correlative;";
            cmd.Parameters.Add(new SqlParameter("@DocumentSeriesId", documentSeriesId.Value));
        }
        else
        {
            cmd.CommandText = @"
DECLARE @SelectedId UNIQUEIDENTIFIER;
DECLARE @SeriesCode NVARCHAR(10);
DECLARE @NextCorr BIGINT;

SELECT TOP 1 @SelectedId = Id, @SeriesCode = SeriesCode
FROM DocumentSeries WITH (UPDLOCK, HOLDLOCK, ROWLOCK)
WHERE CompanyId = @CompanyId
  AND DocumentType = @DocumentType
  AND IsActive = 1
  AND DeletedAtUtc IS NULL
ORDER BY IsDefault DESC, SeriesCode ASC;

IF @SelectedId IS NULL
BEGIN
    SELECT CAST(NULL AS UNIQUEIDENTIFIER) AS SeriesId, CAST(NULL AS NVARCHAR(10)) AS SeriesCode, CAST(0 AS BIGINT) AS Correlative;
    RETURN;
END

UPDATE DocumentSeries
SET @NextCorr = LastCorrelative = LastCorrelative + 1,
    UpdatedAtUtc = @NowUtc
WHERE Id = @SelectedId;

SELECT @SelectedId AS SeriesId, @SeriesCode AS SeriesCode, @NextCorr AS Correlative;";
        }

        cmd.Parameters.Add(new SqlParameter("@CompanyId", companyId));
        cmd.Parameters.Add(new SqlParameter("@DocumentType", documentType.ToString()));
        cmd.Parameters.Add(new SqlParameter("@NowUtc", now));

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct) || reader.IsDBNull(0))
        {
            throw AppException.BadRequest("DOCUMENT_SERIES_NOT_FOUND",
                $"No hay una serie activa configurada para el tipo de comprobante {documentType}.");
        }

        var seriesId = reader.GetGuid(0);
        var seriesCode = reader.GetString(1);
        var correlative = reader.GetInt64(2);
        return new NextDocumentCorrelativeResult(seriesId, seriesCode, correlative, $"{seriesCode}-{correlative:D8}");
    }
}
