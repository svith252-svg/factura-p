namespace Quotes.Domain.Services.Validation;

/// <summary>
/// Validaciones de documentos peruanos. Debe producir el mismo resultado que
/// frontend/domain/validation/peruDocuments.ts.
/// </summary>
public static class PeruDocumentValidator
{
    private static readonly int[] PesosRuc = { 5, 4, 3, 2, 7, 6, 5, 4, 3, 2 };
    private static readonly string[] PrefijosRuc = { "10", "15", "17", "20" };

    public static bool IsValidDni(string? value) =>
        value is { Length: 8 } && value.All(char.IsAsciiDigit);

    /// <summary>
    /// RUC de 11 digitos con prefijo valido y digito verificador Modulo 11.
    /// </summary>
    public static bool IsValidRuc(string? value)
    {
        if (value is not { Length: 11 } || !value.All(char.IsAsciiDigit)) return false;
        if (!PrefijosRuc.Contains(value[..2])) return false;

        var suma = 0;
        for (var i = 0; i < 10; i++)
        {
            suma += (value[i] - '0') * PesosRuc[i];
        }

        var digito = 11 - (suma % 11);
        if (digito == 10) digito = 0;
        else if (digito == 11) digito = 1;

        return digito == value[10] - '0';
    }

    /// <summary>
    /// Celular peruano: 9 digitos iniciando en 9 (se admite prefijo +51 o 51).
    /// </summary>
    public static bool IsValidMobile(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return false;
        var limpio = new string(value.Where(c => !char.IsWhiteSpace(c)).ToArray());
        if (limpio.StartsWith("+51")) limpio = limpio[3..];
        else if (limpio.Length == 11 && limpio.StartsWith("51")) limpio = limpio[2..];
        return limpio.Length == 9 && limpio[0] == '9' && limpio.All(char.IsAsciiDigit);
    }
}
