using System.IO.Compression;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Xml;
using System.Xml.Linq;
using Quotes.Application.Abstractions;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Enums;

namespace Quotes.Infrastructure.Billing.Sunat;

public sealed class SunatSoapClient(
    HttpClient httpClient,
    ISecretProtector secretProtector,
    IFileStorageService fileStorage) : ISunatSoapClient
{
    private const int MaxSoapResponseBytes = 10 * 1024 * 1024;
    private const int MaxCdrXmlBytes = 10 * 1024 * 1024;
    private static readonly XNamespace SoapNamespace = "http://schemas.xmlsoap.org/soap/envelope/";
    private static readonly XNamespace ServiceNamespace = "http://service.sunat.gob.pe";

    public Task<SunatSubmissionResult> SendBillAsync(
        CompanyFiscalConfig config,
        Guid companyId,
        string fileName,
        byte[] signedXml,
        CancellationToken ct) =>
        SendDocumentAsync("sendBill", config, companyId, fileName, signedXml, ct);

    public Task<SunatSubmissionResult> SendSummaryAsync(
        CompanyFiscalConfig config,
        Guid companyId,
        string fileName,
        byte[] signedXml,
        CancellationToken ct) =>
        SendDocumentAsync("sendSummary", config, companyId, fileName, signedXml, ct);

    public async Task<SunatSubmissionResult> GetStatusAsync(
        CompanyFiscalConfig config,
        Guid companyId,
        string ticket,
        CancellationToken ct)
    {
        var response = await SendSoapRequestAsync(
            "getStatus",
            config,
            ct,
            new XElement(ServiceNamespace + "ticket", ticket));
        if (response.Error is not null)
        {
            return response.Error;
        }

        var body = response.Document!.Descendants().FirstOrDefault(element => element.Name.LocalName == "getStatusResponse");
        var statusCode = body?.Descendants().FirstOrDefault(element => element.Name.LocalName == "statusCode")?.Value;
        var message = body?.Descendants().FirstOrDefault(element => element.Name.LocalName == "statusMessage")?.Value;
        if (string.IsNullOrWhiteSpace(statusCode))
        {
            return Failure("SOAP_FAULT", "SUNAT no devolvio el estado del ticket.", "getStatus", ticket);
        }

        var cdr = await SaveCdrAsync(companyId, body, ct);
        var translation = SunatErrorTranslator.Translate(statusCode, message);
        var pending = statusCode == "98";
        return new SunatSubmissionResult(
            statusCode == "0",
            pending ? TaxStatus.PENDIENTE_ENVIO : translation.TaxStatus,
            statusCode,
            pending ? "El resumen sigue en proceso en SUNAT." : translation.HumanMessage,
            ticket,
            cdr,
            JsonSerializer.Serialize(new { operation = "getStatus", ticket }),
            JsonSerializer.Serialize(new { responseCode = statusCode, message = translation.HumanMessage }));
    }

    public async Task<SunatSubmissionResult> TestConnectionAsync(
        CompanyFiscalConfig config,
        Guid companyId,
        CancellationToken ct)
    {
        var result = await GetStatusAsync(config, companyId, "0000000000", ct);
        var authenticated = result.ResponseCode is not ("HTTP_401" or "HTTP_403" or "SOAP_FAULT" or null)
            && !result.ResponseCode.StartsWith("HTTP_4", StringComparison.OrdinalIgnoreCase)
            && !result.ResponseCode.Contains("Client", StringComparison.OrdinalIgnoreCase)
            && !result.ResponseCode.Contains("Server", StringComparison.OrdinalIgnoreCase);
        return result with
        {
            IsSuccess = authenticated,
            HumanMessage = authenticated
                ? "La conexion con SUNAT y las credenciales SOL respondieron correctamente."
                : result.HumanMessage
        };
    }

    private async Task<SunatSubmissionResult> SendDocumentAsync(
        string operation,
        CompanyFiscalConfig config,
        Guid companyId,
        string fileName,
        byte[] signedXml,
        CancellationToken ct)
    {
        ValidateFileName(fileName);
        if (signedXml.Length > MaxCdrXmlBytes)
        {
            throw new InvalidDataException("El XML fiscal supera el tamano permitido.");
        }

        var zipBytes = CreateZip(fileName, signedXml);
        var response = await SendSoapRequestAsync(
            operation,
            config,
            ct,
            new XElement(ServiceNamespace + "fileName", fileName),
            new XElement(ServiceNamespace + "contentFile", Convert.ToBase64String(zipBytes)));
        if (response.Error is not null)
        {
            return response.Error;
        }

        var body = response.Document!.Descendants().FirstOrDefault(element => element.Name.LocalName == operation + "Response");
        if (operation == "sendSummary")
        {
            var ticket = body?.Descendants().FirstOrDefault(element => element.Name.LocalName == "ticket")?.Value;
            if (string.IsNullOrWhiteSpace(ticket))
            {
                return Failure("SOAP_FAULT", "SUNAT no devolvio el ticket del resumen.", operation, fileName);
            }

            return new SunatSubmissionResult(
                true,
                TaxStatus.PENDIENTE_ENVIO,
                "TICKET_RECEIVED",
                "SUNAT recibio el resumen y asigno un ticket.",
                ticket,
                null,
                JsonSerializer.Serialize(new { operation, fileName }),
                JsonSerializer.Serialize(new { responseCode = "TICKET_RECEIVED" }));
        }

        var applicationResponse = body?.Descendants().FirstOrDefault(element => element.Name.LocalName == "applicationResponse")?.Value;
        if (string.IsNullOrWhiteSpace(applicationResponse))
        {
            var fault = ReadFault(response.Document);
            return Failure(fault.Code ?? "SOAP_FAULT", fault.Message ?? "SUNAT no devolvio el CDR.", operation, fileName);
        }

        var cdrBytes = Convert.FromBase64String(applicationResponse);
        var cdrXml = ReadCdrXml(cdrBytes);
        var cdrDocument = ParseXml(cdrXml);
        var responseCode = cdrDocument.Descendants().FirstOrDefault(element => element.Name.LocalName == "ResponseCode")?.Value;
        var description = cdrDocument.Descendants().FirstOrDefault(element => element.Name.LocalName == "Description")?.Value;
        if (string.IsNullOrWhiteSpace(responseCode))
        {
            return Failure("SOAP_FAULT", "El CDR de SUNAT no contiene codigo de respuesta.", operation, fileName);
        }

        var cdrName = await SaveCdrBytesAsync(companyId, cdrXml, ct);
        var translation = SunatErrorTranslator.Translate(responseCode, description);
        return new SunatSubmissionResult(
            responseCode == "0",
            translation.TaxStatus,
            responseCode,
            translation.HumanMessage,
            fileName,
            cdrName,
            JsonSerializer.Serialize(new { operation, fileName }),
            JsonSerializer.Serialize(new { responseCode, message = translation.HumanMessage }));
    }

    private async Task<(XDocument? Document, SunatSubmissionResult? Error)> SendSoapRequestAsync(
        string operation,
        CompanyFiscalConfig config,
        CancellationToken ct,
        params XElement[] parameters)
    {
        var credentials = GetCredentials(config);
        var endpoint = config.Environment switch
        {
            SunatEnvironment.BETA => "https://e-beta.sunat.gob.pe/ol-ti-itcpfegem-beta/billService",
            SunatEnvironment.PRODUCCION => "https://e-factura.sunat.gob.pe/ol-ti-itcpfegem/billService",
            _ => throw new InvalidOperationException("El entorno SUNAT configurado no es valido.")
        };
        var envelope = new XDocument(
            new XElement(SoapNamespace + "Envelope",
                new XAttribute(XNamespace.Xmlns + "soapenv", SoapNamespace),
                new XAttribute(XNamespace.Xmlns + "ser", ServiceNamespace),
                new XElement(SoapNamespace + "Header"),
                new XElement(SoapNamespace + "Body",
                    new XElement(ServiceNamespace + operation, parameters))));

        using var request = new HttpRequestMessage(HttpMethod.Post, endpoint)
        {
            Content = new StringContent(envelope.ToString(SaveOptions.DisableFormatting), Encoding.UTF8, "text/xml")
        };
        request.Headers.Authorization = new AuthenticationHeaderValue(
            "Basic",
            Convert.ToBase64String(Encoding.UTF8.GetBytes($"{config.Ruc}{credentials.User}:{credentials.Password}")));
        request.Headers.Add("SOAPAction", $"\"{ServiceNamespace}/{operation}\"");

        using var httpResponse = await httpClient.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
        if (!httpResponse.IsSuccessStatusCode)
        {
            var code = $"HTTP_{(int)httpResponse.StatusCode}";
            var translation = SunatErrorTranslator.Translate(code);
            return (null, new SunatSubmissionResult(
                false,
                translation.TaxStatus,
                code,
                translation.HumanMessage,
                null,
                null,
                JsonSerializer.Serialize(new { operation }),
                JsonSerializer.Serialize(new { responseCode = code, message = translation.HumanMessage })));
        }

        var responseBytes = await ReadLimitedAsync(httpResponse.Content, ct);
        var document = ParseXml(responseBytes);
        var fault = ReadFault(document);
        if (fault.Code is not null || fault.Message is not null)
        {
            return (null, Failure(fault.Code ?? "SOAP_FAULT", fault.Message ?? "SUNAT devolvio un error SOAP.", operation, null));
        }

        return (document, null);
    }

    private async Task<string?> SaveCdrAsync(Guid companyId, XElement? responseBody, CancellationToken ct)
    {
        var encoded = responseBody?.Descendants().FirstOrDefault(element => element.Name.LocalName == "content")?.Value;
        if (string.IsNullOrWhiteSpace(encoded))
        {
            return null;
        }

        var xmlBytes = ReadCdrXml(Convert.FromBase64String(encoded));
        return await SaveCdrBytesAsync(companyId, xmlBytes, ct);
    }

    private async Task<string> SaveCdrBytesAsync(Guid companyId, byte[] cdrXml, CancellationToken ct)
    {
        await using var content = new MemoryStream(cdrXml, writable: false);
        return await fileStorage.SavePrivateAsync(content, companyId, "fiscal", ".xml", ct);
    }

    private static byte[] CreateZip(string fileName, byte[] signedXml)
    {
        using var output = new MemoryStream();
        using (var archive = new ZipArchive(output, ZipArchiveMode.Create, leaveOpen: true))
        {
            var entry = archive.CreateEntry(fileName, CompressionLevel.Optimal);
            using var entryStream = entry.Open();
            entryStream.Write(signedXml);
        }

        return output.ToArray();
    }

    private static byte[] ReadCdrXml(byte[] zipBytes)
    {
        using var input = new MemoryStream(zipBytes, writable: false);
        using var archive = new ZipArchive(input, ZipArchiveMode.Read);
        if (archive.Entries.Count > 100)
        {
            throw new InvalidDataException("El CDR contiene demasiados archivos.");
        }

        var entry = archive.Entries.FirstOrDefault(candidate => candidate.FullName.EndsWith(".xml", StringComparison.OrdinalIgnoreCase))
                    ?? throw new InvalidDataException("El archivo CDR no contiene un XML.");
        if (entry.Length > MaxCdrXmlBytes)
        {
            throw new InvalidDataException("El XML del CDR supera el tamano permitido.");
        }

        using var stream = entry.Open();
        using var output = new MemoryStream();
        var buffer = new byte[81920];
        int read;
        while ((read = stream.Read(buffer, 0, buffer.Length)) > 0)
        {
            if (output.Length + read > MaxCdrXmlBytes)
            {
                throw new InvalidDataException("El XML del CDR supera el tamano permitido.");
            }

            output.Write(buffer, 0, read);
        }

        return output.ToArray();
    }

    private static async Task<byte[]> ReadLimitedAsync(HttpContent content, CancellationToken ct)
    {
        if (content.Headers.ContentLength > MaxSoapResponseBytes)
        {
            throw new InvalidDataException("La respuesta SOAP de SUNAT supera el tamano permitido.");
        }

        await using var stream = await content.ReadAsStreamAsync(ct);
        using var output = new MemoryStream();
        var buffer = new byte[81920];
        int read;
        while ((read = await stream.ReadAsync(buffer, ct)) > 0)
        {
            if (output.Length + read > MaxSoapResponseBytes)
            {
                throw new InvalidDataException("La respuesta SOAP de SUNAT supera el tamano permitido.");
            }

            await output.WriteAsync(buffer.AsMemory(0, read), ct);
        }

        return output.ToArray();
    }

    private static XDocument ParseXml(byte[] bytes)
    {
        using var input = new MemoryStream(bytes, writable: false);
        using var reader = XmlReader.Create(input, new XmlReaderSettings
        {
            DtdProcessing = DtdProcessing.Prohibit,
            XmlResolver = null,
            MaxCharactersInDocument = MaxSoapResponseBytes
        });
        return XDocument.Load(reader);
    }

    private static void ValidateFileName(string fileName)
    {
        if (string.IsNullOrWhiteSpace(fileName)
            || fileName.Length > 128
            || !string.Equals(Path.GetFileName(fileName), fileName, StringComparison.Ordinal)
            || !fileName.EndsWith(".xml", StringComparison.OrdinalIgnoreCase))
        {
            throw new ArgumentException("El nombre de archivo fiscal no es valido.", nameof(fileName));
        }
    }

    private (string User, string Password) GetCredentials(CompanyFiscalConfig config)
    {
        if (string.IsNullOrWhiteSpace(config.SolUserEncrypted) || string.IsNullOrWhiteSpace(config.SolPasswordEncrypted))
        {
            throw new InvalidOperationException("La empresa no tiene credenciales SOL configuradas.");
        }

        return (
            secretProtector.Unprotect("sol-user", config.SolUserEncrypted),
            secretProtector.Unprotect("sol-password", config.SolPasswordEncrypted));
    }

    private static (string? Code, string? Message) ReadFault(XDocument document)
    {
        var fault = document.Descendants().FirstOrDefault(element => element.Name.LocalName == "Fault");
        return fault is null
            ? (null, null)
            : (
                fault.Descendants().FirstOrDefault(element => element.Name.LocalName == "faultcode")?.Value ?? "SOAP_FAULT",
                fault.Descendants().FirstOrDefault(element => element.Name.LocalName == "faultstring")?.Value);
    }

    private static SunatSubmissionResult Failure(string code, string message, string operation, string? externalId)
    {
        var translation = SunatErrorTranslator.Translate(code, message);
        return new SunatSubmissionResult(
            false,
            translation.TaxStatus,
            code,
            translation.HumanMessage,
            externalId,
            null,
            JsonSerializer.Serialize(new { operation, externalId }),
            JsonSerializer.Serialize(new { responseCode = code, message = translation.HumanMessage }));
    }
}
