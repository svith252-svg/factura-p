import { formatMoneyMinor } from '@/domain/currency';
import { buildQrSvg, escapeHtml } from '@/services/pdf/qrSvg';

export interface ReceiptPdfSnapshot {
  issuerProfile: {
    tradeName: string;
    legalName: string;
    taxIdLabel: string;
    taxIdNumber: string;
    logoDataUri?: string | null;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    brandPrimaryHex?: string;
    ticketWidthMm?: number;
  };
  documentMeta: {
    documentType: string;
    seriesCode: string;
    correlative?: number | null;
    fullNumber?: string | null;
    localReceiptCode: string;
    issuedAtUtc: string;
    dueDateUtc?: string | null;
    paymentCondition: string;
    referenceFullNumber?: string | null;
    creditNoteReason?: string | null;
    status?: string;
    taxStatus?: string;
  };
  client: {
    clientDocumentType: string;
    clientDocumentNumber?: string | null;
    clientName: string;
    clientAddress?: string | null;
  };
  currencyConfig: { currencyIso: string; currencyDecimals: number };
  taxConfig: { taxMode: string; taxRateBps: number };
  items: Array<{
    description: string;
    unit: string;
    quantity: number;
    unitPriceMinor: number;
    discountMinor?: number;
    lineTotalMinor: number;
  }>;
  totals: {
    taxableMinor: number;
    exemptMinor: number;
    unaffectedMinor: number;
    discountTotalMinor: number;
    taxMinor: number;
    totalMinor: number;
    amountInWords: string;
  };
  payments?: Array<{
    paymentMethod: string;
    amountMinor: number;
    tenderedAmountMinor: number;
    changeAmountMinor: number;
    referenceNumber?: string | null;
  }>;
  qr?: { hashCode?: string | null; payload?: string | null } | null;
}

function getReceiptHeading(documentType: string): string {
  switch (documentType) {
    case 'BOLETA':
      return 'BOLETA DE VENTA';
    case 'FACTURA':
      return 'FACTURA';
    case 'NOTA_CREDITO':
      return 'NOTA DE CRÉDITO';
    case 'NOTA_VENTA':
      return 'NOTA DE VENTA';
    case 'RECIBO_ADELANTO':
      return 'RECIBO DE ADELANTO';
    default:
      return documentType;
  }
}

/**
 * Construye el comprobante PDF en formato A4 usando exclusivamente datos del snapshot.
 */
export function buildReceiptA4Html(snapshot: ReceiptPdfSnapshot): string {
  const brand = /^#[0-9A-Fa-f]{6}$/.test(snapshot.issuerProfile.brandPrimaryHex ?? '')
    ? snapshot.issuerProfile.brandPrimaryHex!
    : '#1F4E79';
  const currency = snapshot.currencyConfig.currencyIso || 'PEN';
  const isVoided = snapshot.documentMeta.status === 'ANULADO' || snapshot.documentMeta.status === 'ANULADO_POR_NC';
  const isProvisional = !snapshot.documentMeta.fullNumber;
  const watermark = isVoided
    ? 'ANULADO'
    : isProvisional
      ? 'CONSTANCIA PROVISIONAL — PENDIENTE DE NUMERACIÓN OFICIAL'
      : '';

  const displayNumber = snapshot.documentMeta.fullNumber || snapshot.documentMeta.localReceiptCode;
  const qrPayload = snapshot.qr?.payload || `${snapshot.issuerProfile.taxIdNumber}|${displayNumber}|${snapshot.totals.totalMinor}`;
  const qrSvg = buildQrSvg(qrPayload, 112);
  const logoHtml = snapshot.issuerProfile.logoDataUri
    ? `<img src="${escapeHtml(snapshot.issuerProfile.logoDataUri)}" class="logo" alt="Logo" />`
    : '';

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111827; font-size: 11px; line-height: 1.4; margin: 0; position: relative; }
  .watermark { position: fixed; top: 42%; left: 8%; width: 84%; text-align: center; font-size: 26px; font-weight: 800; color: rgba(185, 28, 28, 0.16); transform: rotate(-26deg); pointer-events: none; z-index: 999; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid ${brand}; padding-bottom: 10px; margin-bottom: 12px; gap: 12px; }
  .brand-box { display: flex; gap: 10px; align-items: center; flex: 1; }
  .logo { max-width: 72px; max-height: 72px; object-fit: contain; }
  .company-title { font-size: 16px; font-weight: 700; color: ${brand}; }
  .fiscal-box { border: 2px solid ${brand}; border-radius: 6px; padding: 10px 14px; text-align: center; min-width: 195px; }
  .fiscal-ruc { font-size: 11px; font-weight: 700; }
  .fiscal-type { font-size: 12px; font-weight: 800; color: ${brand}; margin: 4px 0; }
  .fiscal-num { font-size: 14px; font-weight: 800; }
  .meta-box { background: #F8FAFC; border: 1px solid #E5E7EB; border-radius: 6px; padding: 8px 10px; margin-bottom: 12px; display: flex; justify-content: space-between; gap: 12px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th { background: ${brand}; color: #FFFFFF; padding: 6px; text-align: left; font-size: 10px; }
  td { border-bottom: 1px solid #E5E7EB; padding: 5px 6px; }
  .num { text-align: right; white-space: nowrap; }
  .center { text-align: center; }
  .bold { font-weight: 700; }
  .footer-grid { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; break-inside: avoid; page-break-inside: avoid; }
  .qr-box { display: flex; gap: 10px; align-items: center; flex: 1; border: 1px solid #E5E7EB; border-radius: 6px; padding: 8px; }
  .totals-box { width: 255px; border: 1px solid #E5E7EB; border-radius: 6px; padding: 8px 10px; background: #F9FAFB; }
  .total-row { display: flex; justify-content: space-between; margin-bottom: 3px; }
  .total-final { border-top: 2px solid ${brand}; padding-top: 5px; margin-top: 5px; font-size: 13px; font-weight: 800; color: ${brand}; }
  .words-box { margin-bottom: 8px; padding: 6px 10px; background: #F1F5F9; border-radius: 4px; font-weight: 700; font-size: 10.5px; }
</style>
</head>
<body>
  ${watermark ? `<div class="watermark">${escapeHtml(watermark)}</div>` : ''}
  <header class="header">
    <div class="brand-box">
      ${logoHtml}
      <div>
        <div class="company-title">${escapeHtml(snapshot.issuerProfile.tradeName)}</div>
        <div>${escapeHtml(snapshot.issuerProfile.legalName)}</div>
        ${snapshot.issuerProfile.address ? `<div>${escapeHtml(snapshot.issuerProfile.address)}</div>` : ''}
        <div>${escapeHtml(snapshot.issuerProfile.phone ?? '')}${snapshot.issuerProfile.email ? ` · ${escapeHtml(snapshot.issuerProfile.email)}` : ''}</div>
      </div>
    </div>
    <div class="fiscal-box">
      <div class="fiscal-ruc">${escapeHtml(snapshot.issuerProfile.taxIdLabel)}: ${escapeHtml(snapshot.issuerProfile.taxIdNumber)}</div>
      <div class="fiscal-type">${escapeHtml(getReceiptHeading(snapshot.documentMeta.documentType))}</div>
      <div class="fiscal-num">${escapeHtml(displayNumber)}</div>
    </div>
  </header>

  <section class="meta-box">
    <div>
      <div><strong>Cliente:</strong> ${escapeHtml(snapshot.client.clientName)}</div>
      <div><strong>${escapeHtml(snapshot.client.clientDocumentType)}:</strong> ${escapeHtml(snapshot.client.clientDocumentNumber ?? 'N/D')}</div>
      ${snapshot.client.clientAddress ? `<div><strong>Dirección:</strong> ${escapeHtml(snapshot.client.clientAddress)}</div>` : ''}
      ${snapshot.documentMeta.referenceFullNumber ? `<div><strong>Doc. referencia:</strong> ${escapeHtml(snapshot.documentMeta.referenceFullNumber)}</div>` : ''}
      ${snapshot.documentMeta.creditNoteReason ? `<div><strong>Motivo NC:</strong> ${escapeHtml(snapshot.documentMeta.creditNoteReason)}</div>` : ''}
    </div>
    <div>
      <div><strong>Fecha emisión:</strong> ${escapeHtml(snapshot.documentMeta.issuedAtUtc.slice(0, 10))}</div>
      <div><strong>Condición:</strong> ${escapeHtml(snapshot.documentMeta.paymentCondition)}</div>
      ${snapshot.documentMeta.dueDateUtc ? `<div><strong>Vencimiento:</strong> ${escapeHtml(snapshot.documentMeta.dueDateUtc.slice(0, 10))}</div>` : ''}
      <div><strong>Moneda:</strong> ${escapeHtml(currency)}</div>
    </div>
  </section>

  <table>
    <thead>
      <tr>
        <th class="center" style="width:50px">Cant.</th>
        <th class="center" style="width:52px">Und</th>
        <th>Descripción</th>
        <th class="num" style="width:84px">P. Unit.</th>
        <th class="num" style="width:90px">Total</th>
      </tr>
    </thead>
    <tbody>
      ${snapshot.items
        .map(
          (it) => `<tr>
            <td class="center">${escapeHtml(it.quantity)}</td>
            <td class="center">${escapeHtml(it.unit)}</td>
            <td>${escapeHtml(it.description)}</td>
            <td class="num">${escapeHtml(formatMoneyMinor(it.unitPriceMinor, currency))}</td>
            <td class="num bold">${escapeHtml(formatMoneyMinor(it.lineTotalMinor, currency))}</td>
          </tr>`
        )
        .join('')}
    </tbody>
  </table>

  <div class="words-box">${escapeHtml(snapshot.totals.amountInWords)}</div>

  <footer class="footer-grid">
    <div class="qr-box">
      <div>${qrSvg}</div>
      <div>
        <div><strong>Verificación offline</strong></div>
        ${snapshot.qr?.hashCode ? `<div>Hash: ${escapeHtml(snapshot.qr.hashCode.slice(0, 24))}...</div>` : ''}
        ${snapshot.payments && snapshot.payments.length > 0 ? `<div style="margin-top:4px"><strong>Pagos:</strong> ${snapshot.payments.map((p) => `${escapeHtml(p.paymentMethod)} (${escapeHtml(formatMoneyMinor(p.amountMinor, currency))}${p.changeAmountMinor > 0 ? `, vuelto ${escapeHtml(formatMoneyMinor(p.changeAmountMinor, currency))}` : ''})`).join(' · ')}</div>` : ''}
      </div>
    </div>
    <div class="totals-box">
      <div class="total-row"><span>Op. Gravada</span><span>${escapeHtml(formatMoneyMinor(snapshot.totals.taxableMinor, currency))}</span></div>
      ${snapshot.totals.exemptMinor > 0 ? `<div class="total-row"><span>Op. Exonerada</span><span>${escapeHtml(formatMoneyMinor(snapshot.totals.exemptMinor, currency))}</span></div>` : ''}
      ${snapshot.totals.unaffectedMinor > 0 ? `<div class="total-row"><span>Op. Inafecta</span><span>${escapeHtml(formatMoneyMinor(snapshot.totals.unaffectedMinor, currency))}</span></div>` : ''}
      <div class="total-row"><span>IGV (${(snapshot.taxConfig.taxRateBps / 100).toFixed(2)} %)</span><span>${escapeHtml(formatMoneyMinor(snapshot.totals.taxMinor, currency))}</span></div>
      <div class="total-row total-final"><span>IMPORTE TOTAL</span><span>${escapeHtml(formatMoneyMinor(snapshot.totals.totalMinor, currency))}</span></div>
    </div>
  </footer>
</body>
</html>`;
}
