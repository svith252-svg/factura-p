using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Domain.Enums;

namespace Quotes.Infrastructure.Persistence;

/// <summary>
/// Asignacion atomica de correlativos serializada por empresa y tipo de comprobante.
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
        var lockResource = $"series:{companyId:D}:{documentType}";

        await using var cmd = conn.CreateCommand();
        cmd.Transaction = currentTx;
        cmd.CommandText = @"
DECLARE @LockResult INT;
EXEC @LockResult = sys.sp_getapplock
    @Resource = @LockResource,
    @LockMode = N'Exclusive',
    @LockOwner = N'Transaction',
    @LockTimeout = 10000;

IF @LockResult < 0
    THROW 51000, 'No se pudo bloquear la serie de comprobantes para su empresa.', 1;

;WITH SeriesToIncrement AS
(
    SELECT TOP (1) Id, SeriesCode, LastCorrelative, UpdatedAtUtc
    FROM DocumentSeries WITH (UPDLOCK, ROWLOCK)
    WHERE CompanyId = @CompanyId
      AND DocumentType = @DocumentType
      AND (@DocumentSeriesId IS NULL OR Id = @DocumentSeriesId)
      AND IsActive = 1
      AND DeletedAtUtc IS NULL
    ORDER BY IsDefault DESC, SeriesCode ASC
)
UPDATE SeriesToIncrement
SET LastCorrelative = LastCorrelative + 1,
    UpdatedAtUtc = @NowUtc
OUTPUT inserted.Id, inserted.SeriesCode, inserted.LastCorrelative;";

        cmd.Parameters.Add(new SqlParameter("@CompanyId", companyId));
        cmd.Parameters.Add(new SqlParameter("@DocumentType", documentType.ToString()));
        cmd.Parameters.Add(new SqlParameter("@NowUtc", now));
        cmd.Parameters.Add(new SqlParameter("@LockResource", lockResource));
        cmd.Parameters.Add(new SqlParameter("@DocumentSeriesId", SqlDbType.UniqueIdentifier)
        {
            Value = documentSeriesId is { } id && id != Guid.Empty ? id : DBNull.Value
        });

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
