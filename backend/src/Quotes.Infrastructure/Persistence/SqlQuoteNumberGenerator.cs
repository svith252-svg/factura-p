using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Quotes.Application.Abstractions;
using Quotes.Domain.Common;

namespace Quotes.Infrastructure.Persistence;

/// <summary>
/// Asignacion atomica de correlativos anuales de presupuesto usando UPDLOCK/HOLDLOCK/ROWLOCK
/// dentro de la transaccion activa.
/// </summary>
public sealed class SqlQuoteNumberGenerator : ISqlQuoteNumberGenerator
{
    private readonly AppDbContext _db;
    private readonly IDateTimeProvider _clock;

    public SqlQuoteNumberGenerator(AppDbContext db, IDateTimeProvider clock)
    {
        _db = db;
        _clock = clock;
    }

    public async Task<string> NextQuoteNumberAsync(Guid companyId, int year, string prefix, CancellationToken ct)
    {
        var conn = _db.Database.GetDbConnection();
        if (conn.State != ConnectionState.Open)
        {
            await conn.OpenAsync(ct);
        }

        var currentTx = _db.Database.CurrentTransaction?.GetDbTransaction();
        var cleanPrefix = string.IsNullOrWhiteSpace(prefix) ? "COT" : prefix.Trim().ToUpperInvariant();
        var now = _clock.UtcNow;

        await using var cmd = conn.CreateCommand();
        cmd.Transaction = currentTx;
        cmd.CommandText = @"
IF NOT EXISTS (
    SELECT 1 FROM QuoteNumberSeries WITH (UPDLOCK, HOLDLOCK)
    WHERE CompanyId = @CompanyId AND [Year] = @Year AND Prefix = @Prefix
)
BEGIN
    INSERT INTO QuoteNumberSeries (Id, CompanyId, [Year], Prefix, LastNumber, CreatedAtUtc, UpdatedAtUtc)
    VALUES (@NewId, @CompanyId, @Year, @Prefix, 0, @NowUtc, @NowUtc);
END

DECLARE @NextNumber BIGINT;
UPDATE QuoteNumberSeries WITH (UPDLOCK, HOLDLOCK, ROWLOCK)
SET @NextNumber = LastNumber = LastNumber + 1,
    UpdatedAtUtc = @NowUtc
WHERE CompanyId = @CompanyId AND [Year] = @Year AND Prefix = @Prefix;

SELECT @NextNumber;";

        cmd.Parameters.Add(new SqlParameter("@CompanyId", companyId));
        cmd.Parameters.Add(new SqlParameter("@Year", year));
        cmd.Parameters.Add(new SqlParameter("@Prefix", cleanPrefix));
        cmd.Parameters.Add(new SqlParameter("@NewId", EntityBase.NewId()));
        cmd.Parameters.Add(new SqlParameter("@NowUtc", now));

        var result = await cmd.ExecuteScalarAsync(ct);
        var nextNumber = Convert.ToInt64(result);
        return $"{cleanPrefix}-{year}-{nextNumber:D4}";
    }
}
