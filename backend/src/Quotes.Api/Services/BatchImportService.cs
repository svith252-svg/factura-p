using System.Globalization;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Xml.Linq;
using FluentValidation;
using Quotes.Application.Common;
using Quotes.Application.Features.Integrations;
using Quotes.Domain.Common;

namespace Quotes.Api.Services;

public sealed record BatchImportRowResult(
    int RowNumber,
    string Status,
    Guid? ReceiptId,
    string? ReceiptNumber,
    string? Error);

public sealed record BatchImportResponse(
    int TotalRows,
    int EnqueuedRows,
    int FailedRows,
    IReadOnlyList<BatchImportRowResult> Rows);

public sealed class BatchImportService
{
    private const int MaximumFileBytes = 10 * 1024 * 1024;
    private const int MaximumRows = 500;
    private const long MaximumUncompressedBytes = 20 * 1024 * 1024;
    private static readonly string[] RequiredHeaders =
    [
        "documentType",
        "client.documentType",
        "client.documentNumber",
        "client.name",
        "item.description",
        "item.unitCode",
        "item.quantity",
        "item.unitPrice",
        "item.taxAffectation",
        "payment.condition"
    ];

    private readonly PublicBillingService _billingService;

    public BatchImportService(PublicBillingService billingService)
    {
        _billingService = billingService;
    }

    public async Task<BatchImportResponse> ImportAsync(
        string fileName,
        byte[] content,
        CancellationToken ct)
    {
        if (content.Length == 0 || content.Length > MaximumFileBytes)
        {
            throw AppException.BadRequest("BATCH_FILE_SIZE_INVALID", "El archivo debe tener contenido y no exceder 10 MB.");
        }

        var extension = Path.GetExtension(fileName);
        IReadOnlyList<SpreadsheetRow> rows = extension.ToLowerInvariant() switch
        {
            ".csv" => ParseCsv(content),
            ".xlsx" => ParseXlsx(content),
            _ => throw AppException.BadRequest("BATCH_FILE_TYPE_UNSUPPORTED", "El archivo debe tener formato CSV o XLSX.")
        };
        if (rows.Count < 2)
        {
            throw AppException.BadRequest("BATCH_FILE_EMPTY", "El archivo debe incluir encabezados y al menos una fila.");
        }

        if (rows.Count - 1 > MaximumRows)
        {
            throw AppException.BadRequest("BATCH_ROW_LIMIT_EXCEEDED", $"El archivo no puede superar {MaximumRows} filas de datos.");
        }

        var headers = rows[0].Values.Select(value => value.Trim()).ToArray();
        ValidateHeaders(headers);
        var contentHash = Convert.ToHexString(SHA256.HashData(content)).ToLowerInvariant();
        var results = new List<BatchImportRowResult>(rows.Count - 1);
        var enqueued = 0;

        foreach (var row in rows.Skip(1))
        {
            ct.ThrowIfCancellationRequested();
            if (row.Values.All(string.IsNullOrWhiteSpace))
            {
                continue;
            }

            var cells = headers.Select((header, index) => (header, value: index < row.Values.Length ? row.Values[index].Trim() : string.Empty))
                .ToDictionary(item => item.header, item => item.value, StringComparer.OrdinalIgnoreCase);
            try
            {
                var request = ToRequest(cells);
                var result = await _billingService.EmitAsync(request, $"batch:{contentHash}:{row.RowNumber}", ct);
                results.Add(new BatchImportRowResult(
                    row.RowNumber,
                    "QUEUED",
                    result.Id,
                    result.FullNumber ?? result.LocalReceiptCode,
                    null));
                enqueued++;
            }
            catch (AppException exception)
            {
                results.Add(new BatchImportRowResult(row.RowNumber, "REJECTED", null, null, exception.Message));
            }
            catch (ValidationException exception)
            {
                var message = string.Join(" ", exception.Errors.Select(error => error.ErrorMessage).Distinct());
                results.Add(new BatchImportRowResult(row.RowNumber, "REJECTED", null, null, message));
            }
        }

        return new BatchImportResponse(results.Count, enqueued, results.Count - enqueued, results);
    }

    private static PublicReceiptEmitRequest ToRequest(IReadOnlyDictionary<string, string> cells)
    {
        if (!decimal.TryParse(cells.GetValueOrDefault("item.quantity"), NumberStyles.Number, CultureInfo.InvariantCulture, out var quantity) ||
            !decimal.TryParse(cells.GetValueOrDefault("item.unitPrice"), NumberStyles.Number, CultureInfo.InvariantCulture, out var unitPrice))
        {
            throw AppException.BadRequest("BATCH_ROW_NUMBER_INVALID", "Cantidad y precio deben ser números válidos.");
        }

        DateTime? dueDate = null;
        var dueDateText = cells.GetValueOrDefault("payment.dueDateUtc");
        if (!string.IsNullOrWhiteSpace(dueDateText))
        {
            if (!DateTime.TryParse(dueDateText, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal, out var parsedDueDate))
            {
                throw AppException.BadRequest("BATCH_ROW_DATE_INVALID", "La fecha de vencimiento debe ser ISO 8601.");
            }

            dueDate = DateTime.SpecifyKind(parsedDueDate, DateTimeKind.Utc);
        }

        decimal? paidAmount = null;
        var paidAmountText = cells.GetValueOrDefault("payment.paidAmount");
        if (!string.IsNullOrWhiteSpace(paidAmountText))
        {
            if (!decimal.TryParse(paidAmountText, NumberStyles.Number, CultureInfo.InvariantCulture, out var parsedAmount))
            {
                throw AppException.BadRequest("BATCH_ROW_AMOUNT_INVALID", "El monto pagado debe ser un número válido.");
            }

            paidAmount = parsedAmount;
        }

        return new PublicReceiptEmitRequest(
            RequiredValue(cells, "documentType"),
            cells.GetValueOrDefault("series"),
            cells.GetValueOrDefault("currency"),
            new PublicBillingClient(
                RequiredValue(cells, "client.documentType"),
                cells.GetValueOrDefault("client.documentNumber"),
                RequiredValue(cells, "client.name")),
            [
                new PublicBillingItem(
                    RequiredValue(cells, "item.description"),
                    RequiredValue(cells, "item.unitCode"),
                    quantity,
                    unitPrice,
                    RequiredValue(cells, "item.taxAffectation"))
            ],
            new PublicBillingPayment(
                RequiredValue(cells, "payment.condition"),
                cells.GetValueOrDefault("payment.method"),
                paidAmount,
                dueDate));
    }

    private static string RequiredValue(IReadOnlyDictionary<string, string> cells, string key) =>
        !string.IsNullOrWhiteSpace(cells.GetValueOrDefault(key))
            ? cells[key]
            : throw AppException.BadRequest("BATCH_ROW_REQUIRED_VALUE", $"La columna {key} es obligatoria.");

    private static void ValidateHeaders(IReadOnlyList<string> headers)
    {
        var duplicate = headers.GroupBy(header => header, StringComparer.OrdinalIgnoreCase)
            .FirstOrDefault(group => group.Count() > 1);
        if (duplicate is not null)
        {
            throw AppException.BadRequest("BATCH_HEADERS_DUPLICATED", $"La columna {duplicate.Key} está duplicada.");
        }

        var missing = RequiredHeaders.Where(header => !headers.Contains(header, StringComparer.OrdinalIgnoreCase)).ToArray();
        if (missing.Length > 0)
        {
            throw AppException.BadRequest(
                "BATCH_HEADERS_MISSING",
                $"Faltan columnas requeridas: {string.Join(", ", missing)}.");
        }
    }

    private static IReadOnlyList<SpreadsheetRow> ParseCsv(byte[] content)
    {
        string text;
        try
        {
            text = new UTF8Encoding(false, true).GetString(content).TrimStart('\uFEFF');
        }
        catch (DecoderFallbackException)
        {
            throw AppException.BadRequest("BATCH_CSV_ENCODING_INVALID", "El archivo CSV debe estar codificado en UTF-8.");
        }

        var parsed = new List<SpreadsheetRow>();
        var row = new List<string>();
        var field = new StringBuilder();
        var inQuotes = false;
        var afterQuote = false;
        var rowNumber = 1;
        for (var index = 0; index < text.Length; index++)
        {
            var character = text[index];
            if (inQuotes)
            {
                if (character == '"' && index + 1 < text.Length && text[index + 1] == '"')
                {
                    field.Append('"');
                    index++;
                }
                else if (character == '"')
                {
                    inQuotes = false;
                    afterQuote = true;
                }
                else
                {
                    field.Append(character);
                }

                continue;
            }

            if (character == '"')
            {
                if (field.Length != 0 || afterQuote)
                {
                    throw AppException.BadRequest("BATCH_CSV_FORMAT_INVALID", "El archivo CSV contiene comillas en una posición inválida.");
                }

                inQuotes = true;
            }
            else if (character == ',')
            {
                row.Add(field.ToString());
                field.Clear();
                afterQuote = false;
            }
            else if (character is '\r' or '\n')
            {
                if (character == '\r' && index + 1 < text.Length && text[index + 1] == '\n')
                {
                    index++;
                }

                row.Add(field.ToString());
                field.Clear();
                parsed.Add(new SpreadsheetRow(rowNumber++, row.ToArray()));
                row.Clear();
                afterQuote = false;
                if (parsed.Count > MaximumRows + 1)
                {
                    throw AppException.BadRequest("BATCH_ROW_LIMIT_EXCEEDED", $"El archivo no puede superar {MaximumRows} filas de datos.");
                }
            }
            else if (afterQuote && character is not (' ' or '\t'))
            {
                throw AppException.BadRequest("BATCH_CSV_FORMAT_INVALID", "El archivo CSV contiene texto inesperado después de una celda entre comillas.");
            }
            else if (!afterQuote)
            {
                field.Append(character);
            }
        }

        if (inQuotes)
        {
            throw AppException.BadRequest("BATCH_CSV_FORMAT_INVALID", "El archivo CSV contiene una celda sin cerrar.");
        }

        if (row.Count > 0 || field.Length > 0 || afterQuote)
        {
            row.Add(field.ToString());
            parsed.Add(new SpreadsheetRow(rowNumber, row.ToArray()));
        }

        return parsed
            .Where(item => item.Values.Length > 1 || item.Values.Any(value => !string.IsNullOrWhiteSpace(value)))
            .ToArray();
    }

    private static IReadOnlyList<SpreadsheetRow> ParseXlsx(byte[] content)
    {
        try
        {
            using var archive = new ZipArchive(new MemoryStream(content, writable: false), ZipArchiveMode.Read);
            if (archive.Entries.Sum(entry => entry.Length) > MaximumUncompressedBytes)
            {
                throw AppException.BadRequest("BATCH_XLSX_SIZE_INVALID", "El contenido descomprimido del XLSX excede 20 MB.");
            }

            var workbook = LoadXml(archive, "xl/workbook.xml");
            var firstSheet = workbook.Descendants().FirstOrDefault(element => element.Name.LocalName == "sheet")
                             ?? throw AppException.BadRequest("BATCH_XLSX_SHEET_MISSING", "El archivo XLSX no contiene hojas.");
            var relationshipId = firstSheet.Attributes().FirstOrDefault(attribute => attribute.Name.LocalName == "id")?.Value
                                 ?? throw AppException.BadRequest("BATCH_XLSX_SHEET_INVALID", "No se pudo identificar la primera hoja del XLSX.");
            var relationships = LoadXml(archive, "xl/_rels/workbook.xml.rels");
            var target = relationships.Descendants().FirstOrDefault(element =>
                    element.Name.LocalName == "Relationship" &&
                    (string?)element.Attribute("Id") == relationshipId)
                ?.Attribute("Target")?.Value
                ?? throw AppException.BadRequest("BATCH_XLSX_SHEET_INVALID", "No se encontró la primera hoja del XLSX.");
            var sheetPath = new Uri(new Uri("https://workbook.invalid/xl/workbook.xml"), target).AbsolutePath.TrimStart('/');
            var sheet = LoadXml(archive, sheetPath);
            var sharedStrings = ReadSharedStrings(archive);
            var rows = new List<SpreadsheetRow>();
            foreach (var row in sheet.Descendants().Where(element => element.Name.LocalName == "row"))
            {
                var rowNumber = int.TryParse((string?)row.Attribute("r"), out var parsedNumber) ? parsedNumber : rows.Count + 1;
                var values = new SortedDictionary<int, string>();
                foreach (var cell in row.Elements().Where(element => element.Name.LocalName == "c"))
                {
                    if (cell.Elements().Any(element => element.Name.LocalName == "f"))
                    {
                        throw AppException.BadRequest("BATCH_XLSX_FORMULA_UNSUPPORTED", "El archivo XLSX no debe contener fórmulas en la primera hoja.");
                    }

                    var reference = (string?)cell.Attribute("r") ?? string.Empty;
                    var column = GetColumnIndex(reference);
                    var type = (string?)cell.Attribute("t");
                    var value = type switch
                    {
                        "inlineStr" => string.Concat(cell.Descendants().Where(element => element.Name.LocalName == "t").Select(element => element.Value)),
                        "s" => ResolveSharedString(cell, sharedStrings),
                        _ => cell.Elements().FirstOrDefault(element => element.Name.LocalName == "v")?.Value ?? string.Empty
                    };
                    values[column] = value;
                }

                var width = values.Count == 0 ? 0 : values.Keys.Max() + 1;
                var cells = Enumerable.Range(0, width).Select(index => values.GetValueOrDefault(index, string.Empty)).ToArray();
                rows.Add(new SpreadsheetRow(rowNumber, cells));
                if (rows.Count > MaximumRows + 1)
                {
                    throw AppException.BadRequest("BATCH_ROW_LIMIT_EXCEEDED", $"El archivo no puede superar {MaximumRows} filas de datos.");
                }
            }

            return rows.Where(item => item.Values.Length > 0).ToArray();
        }
        catch (InvalidDataException)
        {
            throw AppException.BadRequest("BATCH_XLSX_FORMAT_INVALID", "El archivo XLSX no tiene una estructura válida.");
        }
        catch (UriFormatException)
        {
            throw AppException.BadRequest("BATCH_XLSX_SHEET_INVALID", "La ruta de la primera hoja del XLSX no es válida.");
        }
    }

    private static XDocument LoadXml(ZipArchive archive, string entryName)
    {
        var entry = archive.GetEntry(entryName)
                    ?? throw AppException.BadRequest("BATCH_XLSX_STRUCTURE_INVALID", $"Falta el componente XLSX {entryName}.");
        if (entry.Length > MaximumUncompressedBytes)
        {
            throw AppException.BadRequest("BATCH_XLSX_SIZE_INVALID", "Un componente del XLSX excede 20 MB.");
        }

        using var stream = entry.Open();
        return XDocument.Load(stream);
    }

    private static IReadOnlyList<string> ReadSharedStrings(ZipArchive archive)
    {
        var entry = archive.GetEntry("xl/sharedStrings.xml");
        if (entry is null)
        {
            return Array.Empty<string>();
        }

        using var stream = entry.Open();
        var document = XDocument.Load(stream);
        return document.Descendants()
            .Where(element => element.Name.LocalName == "si")
            .Select(item => string.Concat(item.Descendants().Where(element => element.Name.LocalName == "t").Select(element => element.Value)))
            .ToArray();
    }

    private static string ResolveSharedString(XElement cell, IReadOnlyList<string> sharedStrings)
    {
        var indexText = cell.Elements().FirstOrDefault(element => element.Name.LocalName == "v")?.Value;
        if (!int.TryParse(indexText, NumberStyles.None, CultureInfo.InvariantCulture, out var index) ||
            index < 0 ||
            index >= sharedStrings.Count)
        {
            throw AppException.BadRequest("BATCH_XLSX_SHARED_STRING_INVALID", "El XLSX contiene una referencia de texto inválida.");
        }

        return sharedStrings[index];
    }

    private static int GetColumnIndex(string cellReference)
    {
        var columnNumber = 0;
        foreach (var character in cellReference.TakeWhile(char.IsLetter))
        {
            columnNumber = checked(columnNumber * 26 + char.ToUpperInvariant(character) - 'A' + 1);
        }

        return columnNumber > 0 ? columnNumber - 1 : 0;
    }

    private sealed record SpreadsheetRow(int RowNumber, string[] Values);
}
