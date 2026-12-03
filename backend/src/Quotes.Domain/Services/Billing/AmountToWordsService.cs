using System.Text;
using Quotes.Domain.Services.Validation;

namespace Quotes.Domain.Services.Billing;

/// <summary>
/// Convierte importes en unidades menores a letras en espanol.
/// Paridad exacta con frontend/services/billing/amountToWords.ts.
/// </summary>
public static class AmountToWordsService
{
    private static readonly string[] Unidades =
    {
        "", "UNO", "DOS", "TRES", "CUATRO", "CINCO", "SEIS", "SIETE", "OCHO", "NUEVE",
        "DIEZ", "ONCE", "DOCE", "TRECE", "CATORCE", "QUINCE", "DIECISEIS", "DIECISIETE", "DIECIOCHO", "DIECINUEVE",
        "VEINTE", "VEINTIUNO", "VEINTIDOS", "VEINTITRES", "VEINTICUATRO", "VEINTICINCO", "VEINTISEIS", "VEINTISIETE", "VEINTIOCHO", "VEINTINUEVE"
    };

    private static readonly string[] Decenas =
    {
        "", "", "VEINTE", "TREINTA", "CUARENTA", "CINCUENTA", "SESENTA", "SETENTA", "OCHENTA", "NOVENTA"
    };

    private static readonly string[] Centenas =
    {
        "", "CIENTO", "DOSCIENTOS", "TRESCIENTOS", "CUATROCIENTOS", "QUINIENTOS",
        "SEISCIENTOS", "SETECIENTOS", "OCHOCIENTOS", "NOVECIENTOS"
    };

    public static string Convert(long amountMinor, string currencyIso)
    {
        var decimals = CurrencyCatalog.GetDecimals(currencyIso);
        var absMinor = Math.Abs(amountMinor);
        var scale = decimals == 0 ? 1L : (long)Math.Pow(10, decimals);
        var integerPart = absMinor / scale;
        var fractionalPart = absMinor % scale;

        var words = integerPart == 0 ? "CERO" : NumberToSpanishWords(integerPart);
        var currencyName = GetCurrencyName(currencyIso, integerPart == 1);

        if (decimals == 0)
        {
            return $"SON: {words} {currencyName}";
        }

        return $"SON: {words} CON {fractionalPart:D2}/100 {currencyName}";
    }

    private static string GetCurrencyName(string currencyIso, bool singular) => currencyIso switch
    {
        "PEN" => singular ? "SOL" : "SOLES",
        "USD" => singular ? "DOLAR AMERICANO" : "DOLARES AMERICANOS",
        "CLP" => singular ? "PESO CHILENO" : "PESOS CHILENOS",
        "COP" => singular ? "PESO COLOMBIANO" : "PESOS COLOMBIANOS",
        "MXN" => singular ? "PESO MEXICANO" : "PESOS MEXICANOS",
        "BRL" => singular ? "REAL BRASILENO" : "REALES BRASILENOS",
        "ARS" => singular ? "PESO ARGENTINO" : "PESOS ARGENTINOS",
        "VES" => singular ? "BOLIVAR" : "BOLIVARES",
        _ => currencyIso
    };

    private static string NumberToSpanishWords(long number)
    {
        if (number == 0) return "CERO";
        var sb = new StringBuilder();

        if (number >= 1_000_000)
        {
            var millions = number / 1_000_000;
            number %= 1_000_000;
            sb.Append(millions == 1 ? "UN MILLON" : $"{ConvertGroup((int)millions, apocopate: true)} MILLONES");
            if (number > 0) sb.Append(' ');
        }

        if (number >= 1_000)
        {
            var thousands = number / 1_000;
            number %= 1_000;
            if (thousands == 1)
                sb.Append("MIL");
            else
                sb.Append($"{ConvertGroup((int)thousands, apocopate: true)} MIL");
            if (number > 0) sb.Append(' ');
        }

        if (number > 0)
        {
            sb.Append(ConvertGroup((int)number, apocopate: false));
        }

        return sb.ToString();
    }

    private static string ConvertGroup(int n, bool apocopate)
    {
        if (n == 0) return string.Empty;
        if (n == 100) return "CIEN";

        var parts = new List<string>(3);
        var hundreds = n / 100;
        var rest = n % 100;

        if (hundreds > 0)
        {
            parts.Add(Centenas[hundreds]);
        }

        if (rest > 0)
        {
            if (rest < 30)
            {
                var u = Unidades[rest];
                if (apocopate && rest == 1) u = "UN";
                else if (apocopate && rest == 21) u = "VEINTIUN";
                parts.Add(u);
            }
            else
            {
                var tens = rest / 10;
                var units = rest % 10;
                if (units == 0)
                {
                    parts.Add(Decenas[tens]);
                }
                else
                {
                    var u = units == 1 && apocopate ? "UN" : Unidades[units];
                    parts.Add($"{Decenas[tens]} Y {u}");
                }
            }
        }

        return string.Join(" ", parts);
    }
}
