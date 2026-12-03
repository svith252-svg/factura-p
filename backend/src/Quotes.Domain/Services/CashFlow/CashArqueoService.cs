using System.Text.Json;
using Quotes.Domain.Common;

namespace Quotes.Domain.Services.CashFlow;

public sealed record DenominationItem(long DenominationMinor, int Count, long SubtotalMinor);
public sealed record DenominationsPayload(string CurrencyIso, IReadOnlyList<DenominationItem> Items, long TotalCountedMinor);

public sealed record ArqueoResult(
    long ExpectedClosingAmountMinor,
    long DeclaredClosingAmountMinor,
    long DiscrepancyMinor);

/// <summary>
/// Calculo del arqueo de caja y validacion de denominaciones fisicas.
/// </summary>
public static class CashArqueoService
{
    public static ArqueoResult CalculateArqueo(
        long openingAmountMinor,
        long totalInflowsMinor,
        long totalOutflowsMinor,
        long declaredClosingAmountMinor,
        string? closingNotes)
    {
        var expected = openingAmountMinor + totalInflowsMinor - totalOutflowsMinor;
        var discrepancy = declaredClosingAmountMinor - expected;

        if (discrepancy != 0 && string.IsNullOrWhiteSpace(closingNotes))
        {
            throw new DomainException("CLOSING_NOTES_REQUIRED_ON_DISCREPANCY",
                "Existe una diferencia en el arqueo; debes ingresar una nota explicativa de cierre.");
        }

        return new ArqueoResult(expected, declaredClosingAmountMinor, discrepancy);
    }

    public static long SumDenominations(string? denominationsJson)
    {
        if (string.IsNullOrWhiteSpace(denominationsJson)) return 0;
        var parsed = JsonSerializer.Deserialize<DenominationsPayload>(denominationsJson,
            new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
        if (parsed?.Items is null) return 0;

        long sum = 0;
        foreach (var item in parsed.Items)
        {
            if (item.DenominationMinor < 0 || item.Count < 0)
            {
                throw new DomainException("INVALID_DENOMINATION", "Las denominaciones y cantidades no pueden ser negativas.");
            }
            sum += item.DenominationMinor * item.Count;
        }
        return sum;
    }
}
