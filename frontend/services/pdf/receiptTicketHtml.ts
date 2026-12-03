import { formatMoneyMinor } from '@/domain/currency';
import { buildQrSvg, escapeHtml } from '@/services/pdf/qrSvg';
import type { ReceiptPdfSnapshot } from '@/services/pdf/receiptA4Html';

/**
 * Construye ticket térmico de alto contraste configurable en 80 mm o 58 mm.
 */
export function buildReceiptTicketHtml(snapshot: ReceiptPdfSnapshot, widthMm: 80 | 58 = 80): string {
  const currency = snapshot.currencyConfig.currencyIso || 'PEN';
  const displayNumber = snapshot.documentMeta.fullNumber || snapshot.documentMeta.localReceiptCode;
  const qrPayload = snapshot.qr?.payload || `${snapshot.issuerProfile.taxIdNumber}|${displayNumber}|${snapshot.totals.totalMinor}`;
  const qrSvg = buildQrSvg(qrPayload, 120);
  const pageWidth = widthMm === 58 ? '58mm' : '80mm';
  const isProvisional = !snapshot.documentMeta.fullNumber;
  const isVoided = snapshot.documentMeta.status === 'ANULADO' || snapshot.documentMeta.status === 'ANULADO_POR_NC';

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<style>
  @page { size: ${pageWidth} auto; margin: 3mm; }
  * { box-sizing: border-box; }
  body { width: ${pageWidth}; margin: 0 auto; padding: 3mm; font-family: Arial, Helvetica, sans-serif; color: #000000; font-size: ${widthMm === 58 ? '9.5px' : '11px'}; line-height: 1.3; }
  .center { text-align: center; }
  .bold { font-weight: 700; }
  .line { border-top: 1px dashed #000000; margin: 6px 0; }
  .row { display: flex; justify-content: space-between; gap: 4px; }
  .banner { border: 1px solid #000000; text-align: center; padding: 3px; font-weight: 700; margin: 4px 0; }
  .item { margin-bottom: 4px; }
  .qr-wrap { display: flex; justify-content: center; margin: 8px 0; }
</style>
</head>
<body>
  <div class="center bold" style="font-size:13px">${escapeHtml(snapshot.issuerProfile.tradeName)}</div>
  <div class="center">${escapeHtml(snapshot.issuerProfile.legalName)}</div>
  <div class="center">${escapeHtml(snapshot.issuerProfile.taxIdLabel)}: ${escapeHtml(snapshot.issuerProfile.taxIdNumber)}</div>
  ${snapshot.issuerProfile.address ? `<div class="center">${escapeHtml(snapshot.issuerProfile.address)}</div>` : ''}
  <div class="line"></div>
  <div class="center bold">${escapeHtml(snapshot.documentMeta.documentType)}</div>
  <div class="center bold" style="font-size:12px">${escapeHtml(displayNumber)}</div>
  ${isVoided ? '<div class="banner">ANULADO</div>' : isProvisional ? '<div class="banner">CONSTANCIA PROVISIONAL</div>' : ''}
  <div class="line"></div>
  <div><strong>Fecha:</strong> ${escapeHtml(snapshot.documentMeta.issuedAtUtc.slice(0, 16).replace('T', ' '))}</div>
  <div><strong>Cliente:</strong> ${escapeHtml(snapshot.client.clientName)}</div>
  ${snapshot.client.clientDocumentNumber ? `<div><strong>${escapeHtml(snapshot.client.clientDocumentType)}:</strong> ${escapeHtml(snapshot.client.clientDocumentNumber)}</div>` : ''}
  <div><strong>Condición:</strong> ${escapeHtml(snapshot.documentMeta.paymentCondition)}</div>
  <div class="line"></div>
  ${snapshot.items
    .map(
      (it) => `<div class="item">
        <div class="bold">${escapeHtml(it.description)}</div>
        <div class="row">
          <span>${escapeHtml(it.quantity)} ${escapeHtml(it.unit)} x ${escapeHtml(formatMoneyMinor(it.unitPriceMinor, currency))}</span>
          <span class="bold">${escapeHtml(formatMoneyMinor(it.lineTotalMinor, currency))}</span>
        </div>
      </div>`
    )
    .join('')}
  <div class="line"></div>
  <div class="row"><span>Op. Gravada</span><span>${escapeHtml(formatMoneyMinor(snapshot.totals.taxableMinor, currency))}</span></div>
  <div class="row"><span>IGV</span><span>${escapeHtml(formatMoneyMinor(snapshot.totals.taxMinor, currency))}</span></div>
  <div class="row bold" style="font-size:12.5px"><span>TOTAL</span><span>${escapeHtml(formatMoneyMinor(snapshot.totals.totalMinor, currency))}</span></div>
  <div style="margin-top:4px;font-size:9.5px">${escapeHtml(snapshot.totals.amountInWords)}</div>
  ${
    snapshot.payments && snapshot.payments.length > 0
      ? `<div class="line"></div>${snapshot.payments
          .map(
            (p) =>
              `<div class="row"><span>${escapeHtml(p.paymentMethod)}</span><span>${escapeHtml(formatMoneyMinor(p.amountMinor, currency))}</span></div>`
          )
          .join('')}`
      : ''
  }
  <div class="qr-wrap">${qrSvg}</div>
  <div class="center" style="font-size:9px">Representación impresa del comprobante</div>
</body>
</html>`;
}
