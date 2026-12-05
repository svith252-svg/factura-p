using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Security.Cryptography.Xml;
using System.Xml;

namespace Quotes.Infrastructure.Billing.Sunat;

public static class XmlDsigSigner
{
    public static string Sign(string xml, X509Certificate2 certificate)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(xml);
        ArgumentNullException.ThrowIfNull(certificate);

        using var privateKey = certificate.GetRSAPrivateKey()
            ?? throw new CryptographicException("El certificado no tiene una clave privada RSA.");
        var document = new XmlDocument { PreserveWhitespace = true, XmlResolver = null };
        document.LoadXml(xml);

        var signature = new SignedXml(document)
        {
            SigningKey = privateKey
        };
        signature.SignedInfo!.CanonicalizationMethod = SignedXml.XmlDsigCanonicalizationUrl;
        signature.SignedInfo.SignatureMethod = SignedXml.XmlDsigRSASHA256Url;

        var reference = new Reference { Uri = string.Empty, DigestMethod = SignedXml.XmlDsigSHA256Url };
        reference.AddTransform(new XmlDsigEnvelopedSignatureTransform());
        reference.AddTransform(new XmlDsigC14NTransform());
        signature.AddReference(reference);

        var keyInfo = new KeyInfo();
        keyInfo.AddClause(new KeyInfoX509Data(certificate));
        signature.KeyInfo = keyInfo;
        signature.ComputeSignature();

        var signatureElement = signature.GetXml();
        var namespaceManager = new XmlNamespaceManager(document.NameTable);
        namespaceManager.AddNamespace("ext", "urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2");
        var extensionContent = document.SelectSingleNode("//ext:ExtensionContent", namespaceManager);
        if (extensionContent is null)
        {
            document.DocumentElement!.AppendChild(document.ImportNode(signatureElement, true));
        }
        else
        {
            extensionContent.AppendChild(document.ImportNode(signatureElement, true));
        }

        return document.OuterXml;
    }
}
