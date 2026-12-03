namespace Quotes.Domain.Services.Validation;

/// <summary>
/// Monedas soportadas y sus decimales (escala de unidades menores). Paridad con frontend/domain/currency.ts.
/// </summary>
public static class CurrencyCatalog
{
    private static readonly Dictionary<string, int> Decimales = new(StringComparer.Ordinal)
    {
        ["PEN"] = 2,
        ["USD"] = 2,
        ["MXN"] = 2,
        ["BRL"] = 2,
        ["ARS"] = 2,
        ["VES"] = 2,
        ["CLP"] = 0,
        ["COP"] = 0
    };

    public static bool IsSupported(string? currencyIso) => currencyIso is not null && Decimales.ContainsKey(currencyIso);

    public static int GetDecimals(string currencyIso) =>
        Decimales.TryGetValue(currencyIso, out var decimales)
            ? decimales
            : throw new ArgumentOutOfRangeException(nameof(currencyIso), currencyIso, "Moneda no soportada.");
}
