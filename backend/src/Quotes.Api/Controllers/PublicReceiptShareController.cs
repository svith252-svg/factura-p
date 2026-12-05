using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QRCoder;
using Quotes.Api.Services;

namespace Quotes.Api.Controllers;

/// <summary>Acceso público temporal a los comprobantes compartidos por sus titulares.</summary>
[ApiController]
[AllowAnonymous]
[Route("api/v1/public/receipts/share")]
public sealed class PublicReceiptShareController : ControllerBase
{
    private readonly IReceiptDeliveryService _service;

    public PublicReceiptShareController(IReceiptDeliveryService service)
    {
        _service = service;
    }

    /// <summary>Presenta una vista imprimible del comprobante correspondiente al enlace temporal.</summary>
    [HttpGet("{token}")]
    [Produces("text/html")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ViewReceipt(string token, CancellationToken cancellationToken)
    {
        var receipt = await _service.GetSharedReceiptAsync(token, cancellationToken);
        Response.Headers["Cache-Control"] = "private, no-store";
        Response.Headers["Referrer-Policy"] = "no-referrer";
        Response.Headers["X-Content-Type-Options"] = "nosniff";

        var nonce = Convert.ToBase64String(RandomNumberGenerator.GetBytes(18));
        Response.Headers["Content-Security-Policy"] =
            $"default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'nonce-{nonce}'; " +
            "base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
        return Content(BuildHtml(receipt, nonce), "text/html; charset=utf-8");
    }

    /// <summary>Descarga el XML fiscal asociado al enlace temporal, si está disponible.</summary>
    [HttpGet("{token}/xml")]
    [Produces("application/xml")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DownloadXml(string token, CancellationToken cancellationToken)
    {
        var (content, fileName) = await _service.OpenSharedXmlAsync(token, cancellationToken);
        Response.Headers["Cache-Control"] = "private, no-store";
        Response.Headers["Referrer-Policy"] = "no-referrer";
        return File(content, "application/xml", fileName);
    }

    private static string BuildHtml(ReceiptShareDocument receipt, string nonce)
    {
        var encoded = HtmlEncoder.Default;
        var qrPayload = string.IsNullOrWhiteSpace(receipt.QrPayload) ? receipt.DocumentNumber : receipt.QrPayload;
        using var qrData = QRCodeGenerator.GenerateQrCode(qrPayload, QRCodeGenerator.ECCLevel.M);
        using var qrRenderer = new SvgQRCode(qrData);
        var qrSvg = qrRenderer.GetGraphic(5);
        var qrSvgBase64 = Convert.ToBase64String(Encoding.UTF8.GetBytes(qrSvg));
        var items = string.Join(
            Environment.NewLine,
            receipt.Items.Select(item =>
                $"<tr><td>{encoded.Encode(item.Description)}</td>" +
                $"<td class=\"number\">{item.Quantity.ToString("0.####", CultureInfo.InvariantCulture)} {encoded.Encode(item.Unit)}</td>" +
                $"<td class=\"number\">{FormatAmount(item.LineTotalMinor, receipt.CurrencyIso, receipt.CurrencyDecimals)}</td></tr>"));
        var xmlLink = receipt.XmlUrl is null
            ? "<p class=\"muted\">El XML estará disponible cuando termine su procesamiento fiscal.</p>"
            : "<p><a href=\"xml\">Descargar XML fiscal</a></p>";
        var phone = string.IsNullOrWhiteSpace(receipt.IssuerPhone)
            ? string.Empty
            : $"<p>{encoded.Encode(receipt.IssuerPhone)}</p>";
        var address = string.IsNullOrWhiteSpace(receipt.IssuerAddress)
            ? string.Empty
            : $"<p>{encoded.Encode(receipt.IssuerAddress)}</p>";
        var clientAddress = string.IsNullOrWhiteSpace(receipt.ClientAddress)
            ? string.Empty
            : $"<p>{encoded.Encode(receipt.ClientAddress)}</p>";
        var nonceValue = encoded.Encode(nonce);

        return $$"""
            <!doctype html>
            <html lang="es">
            <head>
              <meta charset="utf-8">
              <meta name="viewport" content="width=device-width, initial-scale=1">
              <title>Comprobante {{encoded.Encode(receipt.DocumentNumber)}}</title>
              <style>
                * { box-sizing: border-box; }
                body { margin: 0; padding: 1rem; color: #17212b; font: 14px/1.45 Arial, sans-serif; background: #f3f5f7; }
                .toolbar { display: flex; justify-content: center; gap: .75rem; margin: 0 auto 1rem; }
                button { border: 1px solid #687786; border-radius: 4px; background: #fff; padding: .6rem 1rem; color: #17212b; cursor: pointer; }
                .receipt { width: min(100%, 80mm); margin: auto; padding: 1.25rem; background: #fff; box-shadow: 0 2px 12px #0002; }
                .a4 .receipt { width: min(100%, 190mm); padding: 18mm; }
                h1, h2, p { margin: 0 0 .45rem; }
                h1 { font-size: 1.25rem; } h2 { margin-top: 1.2rem; font-size: 1rem; }
                .center { text-align: center; } .muted { color: #596673; }
                table { width: 100%; margin-top: .75rem; border-collapse: collapse; }
                th, td { padding: .45rem .25rem; text-align: left; vertical-align: top; border-bottom: 1px solid #dfe4e8; }
                .number { text-align: right; white-space: nowrap; }
                .totals { margin-top: .75rem; text-align: right; }
                .total { font-size: 1.15rem; font-weight: 700; }
                .qr { display: block; width: 38mm; height: 38mm; margin: 1rem auto .4rem; }
                a { color: #174f7a; }
                @media print {
                  body { padding: 0; background: #fff; }
                  .toolbar { display: none; }
                  .receipt { width: {{receipt.TicketWidthMm}}mm; margin: 0; padding: 3mm; box-shadow: none; }
                  .a4 .receipt { width: 190mm; padding: 10mm; }
                  a { color: inherit; text-decoration: none; }
                }
              </style>
            </head>
            <body class="ticket">
              <nav class="toolbar" aria-label="Opciones de impresión">
                <button id="layout" type="button">Cambiar a formato A4</button>
                <button id="print" type="button">Imprimir o guardar como PDF</button>
              </nav>
              <main class="receipt">
                <header class="center">
                  <h1>{{encoded.Encode(receipt.IssuerName)}}</h1>
                  <p>{{encoded.Encode(receipt.IssuerTaxId)}}</p>
                  {{address}}{{phone}}
                </header>
                <hr>
                <h2>{{encoded.Encode(receipt.DocumentType)}} {{encoded.Encode(receipt.DocumentNumber)}}</h2>
                <p>Fecha: {{receipt.IssuedAtUtc.ToString("dd/MM/yyyy HH:mm", CultureInfo.GetCultureInfo("es-PE"))}} UTC</p>
                <h2>Cliente</h2>
                <p>{{encoded.Encode(receipt.ClientName)}}</p>
                <p>{{encoded.Encode(receipt.ClientDocumentNumber ?? "Sin documento")}}</p>
                {{clientAddress}}
                <table>
                  <thead><tr><th>Descripción</th><th class="number">Cantidad</th><th class="number">Importe</th></tr></thead>
                  <tbody>{{items}}</tbody>
                </table>
                <section class="totals">
                  <p>Descuento: {{FormatAmount(receipt.DiscountTotalMinor, receipt.CurrencyIso, receipt.CurrencyDecimals)}}</p>
                  <p>Impuesto: {{FormatAmount(receipt.TaxAmountMinor, receipt.CurrencyIso, receipt.CurrencyDecimals)}}</p>
                  <p class="total">Total: {{FormatAmount(receipt.TotalAmountMinor, receipt.CurrencyIso, receipt.CurrencyDecimals)}}</p>
                  <p>{{encoded.Encode(receipt.AmountInWords)}}</p>
                </section>
                <img class="qr" src="data:image/svg+xml;base64,{{qrSvgBase64}}" alt="Código QR del comprobante">
                {{xmlLink}}
                <footer class="center muted"><small>Documento electrónico compartido mediante enlace temporal.</small></footer>
              </main>
              <script nonce="{{nonceValue}}">
                document.getElementById('layout').addEventListener('click', function () {
                  document.body.classList.toggle('a4');
                  this.textContent = document.body.classList.contains('a4') ? 'Cambiar a formato ticket' : 'Cambiar a formato A4';
                });
                document.getElementById('print').addEventListener('click', function () { window.print(); });
              </script>
            </body>
            </html>
            """;
    }

    private static string FormatAmount(long amountMinor, string currencyIso, int currencyDecimals)
    {
        var decimals = Math.Clamp(currencyDecimals, 0, 4);
        var amount = amountMinor / (decimal)Math.Pow(10, decimals);
        return $"{WebUtility.HtmlEncode(currencyIso)} {WebUtility.HtmlEncode(amount.ToString($"N{decimals}", CultureInfo.GetCultureInfo("es-PE")))}";
    }
}
