using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Security.Cryptography.Xml;
using System.IO.Compression;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Xml;
using System.Xml.Linq;
using FluentAssertions;
using Quotes.Application.Abstractions;
using Quotes.Domain.Entities.Billing;
using Quotes.Domain.Entities.Settings;
using Quotes.Domain.Enums;
using Quotes.Infrastructure.Billing.Sunat;

namespace Quotes.Tests.Unit;

public sealed class SunatDocumentTests
{
    [Theory]
    [InlineData(DocumentType.FACTURA, "01")]
    [InlineData(DocumentType.BOLETA, "03")]
    public void BuildReceiptXml_IncludesSunatDocumentAndTaxCodes(DocumentType documentType, string expectedCode)
    {
        var receipt = new Receipt
        {
            DocumentType = documentType,
            SeriesCode = documentType == DocumentType.FACTURA ? "F001" : "B001",
            Correlative = 12,
            FullNumber = documentType == DocumentType.FACTURA ? "F001-00000012" : "B001-00000012",
            IssuedAtUtc = new DateTime(2026, 12, 4, 12, 30, 0, DateTimeKind.Utc),
            CurrencyIso = "PEN",
            TotalAmountMinor = 11800,
            TaxableAmountMinor = 10000,
            TaxAmountMinor = 1800,
            ClientDocumentType = ClientDocumentType.RUC,
            ClientDocumentNumber = "20100070970",
            ClientName = "Cliente de prueba",
            Items =
            [
                new ReceiptItem
                {
                    LineOrder = 1,
                    Description = "Servicio",
                    Unit = "und",
                    Quantity = 1,
                    UnitPriceMinor = 10000,
                    TaxAffectation = TaxAffectation.GRAVADO,
                    TaxAffectationSunatCode = "10",
                    TaxAmountMinor = 1800,
                    LineTotalMinor = 11800
                }
            ]
        };
        var issuer = new BusinessProfile
        {
            LegalName = "Emisor de prueba S.A.C.",
            TradeName = "Emisor de prueba",
            TaxIdNumber = "20100070970",
            Address = "Lima",
            Ubigeo = "150101"
        };

        var document = SunatUbl21Builder.BuildReceiptXml(receipt, issuer);
        XNamespace cbc = "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2";
        XNamespace cac = "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2";

        document.Root!.Name.LocalName.Should().Be("Invoice");
        document.Descendants(cbc + "InvoiceTypeCode").Single().Value.Should().Be(expectedCode);
        document.Descendants(cbc + "TaxExemptionReasonCode").Should().OnlyContain(code => code.Value == "10");
        document.Descendants(cac + "AccountingSupplierParty").Should().ContainSingle();
        document.Descendants(cbc + "ID").Should().Contain(element => element.Value == receipt.FullNumber);
    }

    [Fact]
    public void XmlDsigSigner_SignsUblDocumentWithEphemeralCertificate()
    {
        using var key = RSA.Create(2048);
        var request = new CertificateRequest(
            "CN=Factura P Test",
            key,
            HashAlgorithmName.SHA256,
            RSASignaturePadding.Pkcs1);
        using var generated = request.CreateSelfSigned(
            DateTimeOffset.UtcNow.AddMinutes(-1),
            DateTimeOffset.UtcNow.AddDays(1));
        var pfx = generated.Export(X509ContentType.Pfx, "test-password");
        using var certificate = X509CertificateLoader.LoadPkcs12(
            pfx,
            "test-password",
            X509KeyStorageFlags.EphemeralKeySet);

        const string unsignedXml = "<Invoice xmlns=\"urn:test\"><ID>F001-1</ID></Invoice>";
        var signedXml = XmlDsigSigner.Sign(unsignedXml, certificate);

        var document = new XmlDocument { PreserveWhitespace = true };
        document.LoadXml(signedXml);
        var signature = document.GetElementsByTagName("Signature", SignedXml.XmlDsigNamespaceUrl)
            .OfType<XmlElement>()
            .Single();
        var signedXmlDocument = new SignedXml(document);
        signedXmlDocument.LoadXml(signature);

        signedXmlDocument.CheckSignature(certificate, true).Should().BeTrue();
    }

    [Theory]
    [InlineData("RC", "urn:sunat:names:specification:ubl:peru:schema:xsd:SummaryDocuments-1", "SummaryDocuments")]
    [InlineData("RA", "urn:sunat:names:specification:ubl:peru:schema:xsd:VoidedDocuments-1", "VoidedDocuments")]
    public void BuildSummaryXml_UsesTheSummaryOrVoidedDocumentSchema(string type, string expectedNamespace, string expectedRoot)
    {
        var summary = new SunatDailySummary
        {
            SummaryType = type,
            ReferenceDate = new DateTime(2026, 12, 4, 0, 0, 0, DateTimeKind.Utc),
            Identifier = $"{type}-20261204-001"
        };
        var receipt = new Receipt
        {
            DocumentType = DocumentType.BOLETA,
            SeriesCode = "B001",
            Correlative = 1,
            FullNumber = "B001-00000001",
            ClientDocumentType = ClientDocumentType.SIN_DOCUMENTO,
            ClientName = "Cliente",
            CurrencyIso = "PEN",
            TotalAmountMinor = 11800,
            TaxAmountMinor = 1800,
            VoidReason = "Anulacion de prueba",
            Items =
            [
                new ReceiptItem
                {
                    LineOrder = 1,
                    Description = "Servicio",
                    Quantity = 1,
                    UnitSunatCode = "NIU",
                    TaxAffectationSunatCode = "10",
                    TaxAmountMinor = 1800,
                    LineTotalMinor = 11800
                }
            ]
        };
        var issuer = new BusinessProfile
        {
            LegalName = "Emisor S.A.C.",
            TradeName = "Emisor",
            TaxIdNumber = "20100070970"
        };

        var document = SunatUbl21Builder.BuildSummaryXml(summary, issuer, [receipt]);

        document.Root!.Name.LocalName.Should().Be(expectedRoot);
        document.Root.Name.NamespaceName.Should().Be(expectedNamespace);
        document.Descendants().Should().Contain(element => element.Value == receipt.FullNumber
            || element.Value == receipt.Correlative.GetValueOrDefault().ToString());
    }

    [Fact]
    public void BuildReceiptXml_IncludesValidatedCreditInstallmentTerms()
    {
        var receipt = new Receipt
        {
            DocumentType = DocumentType.FACTURA,
            SeriesCode = "F001",
            Correlative = 1,
            FullNumber = "F001-00000001",
            IssuedAtUtc = DateTime.UtcNow,
            PaymentCondition = PaymentCondition.CREDITO,
            CreditInstallmentsJson = """[{"amountMinor":11800,"dueDate":"2027-01-15"}]""",
            CurrencyIso = "PEN",
            TotalAmountMinor = 11800
        };
        var issuer = new BusinessProfile
        {
            LegalName = "Emisor S.A.C.",
            TradeName = "Emisor",
            TaxIdNumber = "20100070970"
        };

        var document = SunatUbl21Builder.BuildReceiptXml(receipt, issuer);
        XNamespace cbc = "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2";

        document.Descendants(cbc + "PaymentMeansID").Should().Contain(element => element.Value == "Cuota001");
        document.Descendants(cbc + "PaymentDueDate").Single().Value.Should().Be("2027-01-15");
    }

    [Theory]
    [InlineData("0", TaxStatus.ACEPTADO_FISCAL, false)]
    [InlineData("0100", TaxStatus.RECHAZADO_FISCAL, false)]
    [InlineData("HTTP_503", TaxStatus.PENDIENTE_ENVIO, true)]
    public void SunatErrorTranslator_MapsAcceptanceBusinessAndTransientErrors(
        string code,
        TaxStatus expectedStatus,
        bool expectedRetry)
    {
        var result = SunatErrorTranslator.Translate(code, "Mensaje de prueba.");

        result.TaxStatus.Should().Be(expectedStatus);
        result.IsRetryable.Should().Be(expectedRetry);
        result.HumanMessage.Should().NotBeNullOrWhiteSpace();
    }

    [Fact]
    public async Task SunatSoapClient_ZipsSignedXmlAndStoresAcceptedCdr()
    {
        var companyId = Guid.NewGuid();
        var cdrXml = Encoding.UTF8.GetBytes(
            "<ApplicationResponse><ResponseCode>0</ResponseCode><Description>Aceptado</Description></ApplicationResponse>");
        var cdrZip = CreateZip("R-20100070970-F001-00000001.xml", cdrXml);
        var handler = new StubHttpMessageHandler(async request =>
        {
            request.RequestUri!.AbsoluteUri.Should().Be(
                "https://e-beta.sunat.gob.pe/ol-ti-itcpfegem-beta/billService");
            request.Headers.Authorization!.Parameter.Should().Be(
                Convert.ToBase64String(Encoding.UTF8.GetBytes("20100070970MODDATOS:secret")));
            var envelope = XDocument.Parse(await request.Content!.ReadAsStringAsync());
            var contentFile = envelope.Descendants().Single(element => element.Name.LocalName == "contentFile").Value;
            using var archive = new ZipArchive(new MemoryStream(Convert.FromBase64String(contentFile)));
            archive.Entries.Select(entry => entry.FullName).Should().ContainSingle()
                .Which.Should().Be("R-20100070970-F001-00000001.xml");
            using var entryStream = archive.Entries.Single().Open();
            using var reader = new StreamReader(entryStream);
            (await reader.ReadToEndAsync()).Should().Be("<Invoice />");

            var responseXml = $"""
                <soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
                  <soap:Body><sendBillResponse xmlns="http://service.sunat.gob.pe">
                    <applicationResponse>{Convert.ToBase64String(cdrZip)}</applicationResponse>
                  </sendBillResponse></soap:Body>
                </soap:Envelope>
                """;
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(responseXml, Encoding.UTF8, "text/xml")
            };
        });
        var storage = new StubFileStorage();
        using var client = new HttpClient(handler);
        var soapClient = new SunatSoapClient(client, new StubSecretProtector(), storage);
        var config = new CompanyFiscalConfig
        {
            Ruc = "20100070970",
            SolUserEncrypted = "encrypted-user",
            SolPasswordEncrypted = "encrypted-password",
            Environment = SunatEnvironment.BETA
        };

        var result = await soapClient.SendBillAsync(
            config,
            companyId,
            "R-20100070970-F001-00000001.xml",
            Encoding.UTF8.GetBytes("<Invoice />"),
            CancellationToken.None);

        result.IsSuccess.Should().BeTrue();
        result.TaxStatus.Should().Be(TaxStatus.ACEPTADO_FISCAL);
        result.CdrFileName.Should().NotBeNullOrWhiteSpace();
        storage.SavedContent.Should().Equal(cdrXml);
    }

    private static byte[] CreateZip(string name, byte[] content)
    {
        using var output = new MemoryStream();
        using (var archive = new ZipArchive(output, ZipArchiveMode.Create, leaveOpen: true))
        {
            using var entry = archive.CreateEntry(name).Open();
            entry.Write(content);
        }

        return output.ToArray();
    }

    private sealed class StubHttpMessageHandler(
        Func<HttpRequestMessage, Task<HttpResponseMessage>> send) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken) => send(request);
    }

    private sealed class StubSecretProtector : ISecretProtector
    {
        public string Protect(string purpose, string value) => value;
        public string Unprotect(string purpose, string protectedValue) => protectedValue switch
        {
            "encrypted-user" => "MODDATOS",
            "encrypted-password" => "secret",
            _ => throw new InvalidOperationException("Unexpected test secret.")
        };
    }

    private sealed class StubFileStorage : IFileStorageService
    {
        public byte[]? SavedContent { get; private set; }

        public async Task<string> SavePrivateAsync(
            Stream content,
            Guid companyId,
            string folder,
            string extension,
            CancellationToken cancellationToken)
        {
            using var output = new MemoryStream();
            await content.CopyToAsync(output, cancellationToken);
            SavedContent = output.ToArray();
            return "cdr.xml";
        }

        public Task<Stream?> OpenPrivateReadAsync(
            Guid companyId,
            string folder,
            string fileName,
            CancellationToken cancellationToken) => Task.FromResult<Stream?>(null);
    }
}
