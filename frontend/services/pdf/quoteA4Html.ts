import { formatMoneyMinor } from '@/domain/currency';
import { escapeHtml } from '@/services/pdf/qrSvg';

export interface QuotePdfSnapshot {
  quoteMeta: {
    localCode: string;
    quoteNumber?: string | null;
    projectName: string;
    projectAddress?: string | null;
    issuedAtUtc: string;
    validUntilUtc: string;
    validityDays: number;
    notes?: string | null;
    status?: string;
    isDemo?: boolean;
  };
  issuerProfile: {
    tradeName: string;
    legalName: string;
    taxIdLabel: string;
    taxIdNumber: string;
    logoDataUri?: string | null;
    signatureDataUri?: string | null;
    phone?: string | null;
    whatsApp?: string | null;
    email?: string | null;
    address?: string | null;
    website?: string | null;
    managerName?: string | null;
    managerTitle?: string | null;
    brandPrimaryHex?: string;
    bankInfoText?: string | null;
    pdfPreferences?: {
      showDimensions?: boolean;
      showConditions?: boolean;
      showPaymentSchedule?: boolean;
      showUnitPrices?: boolean;
      showSignatures?: boolean;
    };
  };
  client: {
    documentType: string;
    documentNumber?: string | null;
    name: string;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
  };
  dimensions?: Array<{ key: string; label: string; unit: string; value: number }>;
  currencyConfig: { currencyIso: string; currencyDecimals: number };
  taxConfig: { taxMode: string; taxRateBps: number };
  items: Array<{
    name: string;
    type?: string;
    unit: string;
    isIncluded: boolean;
    finalQty: number;
    appliedUnitPriceMinor: number;
    lineDiscountMinor?: number;
    lineNetMinor: number;
  }>;
  totals: {
    subtotalMinor: number;
    lineDiscountTotalMinor: number;
    globalDiscountMinor: number;
    additionalChargesMinor: number;
    taxableBaseMinor: number;
    taxAmountMinor: number;
    totalFinalMinor: number;
  };
  paymentSchedule?: Array<{
    installmentNumber: number;
    title: string;
    percentageBps: number;
    dueAmountMinor: number;
    dueDateUtc: string;
  }>;
  conditions?: Array<{ title: string; body: string }>;
  demoDiscrepancyNotice?: string | null;
}

/**
 * Construye el documento HTML A4 de cotización consumiendo únicamente datos ya calculados en el snapshot.
 */
export function buildQuoteA4Html(snapshot: QuotePdfSnapshot): string {
  const brand = /^#[0-9A-Fa-f]{6}$/.test(snapshot.issuerProfile.brandPrimaryHex ?? '')
    ? snapshot.issuerProfile.brandPrimaryHex!
    : '#1F4E79';
  const currency = snapshot.currencyConfig.currencyIso || 'PEN';
  const prefs = {
    showDimensions: snapshot.issuerProfile.pdfPreferences?.showDimensions ?? true,
    showConditions: snapshot.issuerProfile.pdfPreferences?.showConditions ?? true,
    showPaymentSchedule: snapshot.issuerProfile.pdfPreferences?.showPaymentSchedule ?? true,
    showUnitPrices: snapshot.issuerProfile.pdfPreferences?.showUnitPrices ?? true,
    showSignatures: snapshot.issuerProfile.pdfPreferences?.showSignatures ?? true,
  };

  const isDraft = !snapshot.quoteMeta.quoteNumber || snapshot.quoteMeta.status === 'BORRADOR';
  const isCancelled = snapshot.quoteMeta.status === 'ANULADO';
  const watermarkText = isCancelled
    ? 'ANULADO'
    : isDraft
      ? 'BORRADOR — SIN VALIDEZ COMERCIAL'
      : '';

  const docNumber = snapshot.quoteMeta.quoteNumber || snapshot.quoteMeta.localCode;
  const includedItems = snapshot.items.filter((i) => i.isIncluded);

  const logoHtml = snapshot.issuerProfile.logoDataUri
    ? `<img src="${escapeHtml(snapshot.issuerProfile.logoDataUri)}" class="logo" alt="Logo del negocio" />`
    : '';

  const signatureHtml = snapshot.issuerProfile.signatureDataUri
    ? `<img src="${escapeHtml(snapshot.issuerProfile.signatureDataUri)}" class="signature-img" alt="Firma" />`
    : '<div class="signature-space"></div>';

  const dimensionsHtml =
    prefs.showDimensions && snapshot.dimensions && snapshot.dimensions.length > 0
      ? `<section class="section">
          <h3>Parámetros y dimensiones de obra</h3>
          <div class="dims-grid">
            ${snapshot.dimensions
              .map(
                (d) =>
                  `<div class="dim-pill"><span>${escapeHtml(d.label)}:</span> <strong>${escapeHtml(d.value)} ${escapeHtml(d.unit)}</strong></div>`
              )
              .join('')}
          </div>
        </section>`
      : '';

  const itemsRowsHtml = includedItems
    .map(
      (item, idx) => `
      <tr>
        <td class="num">${idx + 1}</td>
        <td>${escapeHtml(item.name)}${item.type ? `<div class="sub">${escapeHtml(item.type)}</div>` : ''}</td>
        <td class="center">${escapeHtml(item.unit)}</td>
        <td class="num">${escapeHtml(item.finalQty)}</td>
        ${prefs.showUnitPrices ? `<td class="num">${escapeHtml(formatMoneyMinor(item.appliedUnitPriceMinor, currency))}</td>` : ''}
        <td class="num bold">${escapeHtml(formatMoneyMinor(item.lineNetMinor, currency))}</td>
      </tr>`
    )
    .join('');

  const scheduleHtml =
    prefs.showPaymentSchedule && snapshot.paymentSchedule && snapshot.paymentSchedule.length > 0
      ? `<section class="section avoid-break">
          <h3>Cronograma de pagos</h3>
          <table>
            <thead><tr><th>Cuota</th><th>Concepto</th><th class="num">Porcentaje</th><th class="num">Vencimiento</th><th class="num">Monto</th></tr></thead>
            <tbody>
              ${snapshot.paymentSchedule
                .map(
                  (p) => `<tr>
                    <td>${p.installmentNumber}</td>
                    <td>${escapeHtml(p.title)}</td>
                    <td class="num">${(p.percentageBps / 100).toFixed(2)} %</td>
                    <td class="num">${escapeHtml(p.dueDateUtc.slice(0, 10))}</td>
                    <td class="num bold">${escapeHtml(formatMoneyMinor(p.dueAmountMinor, currency))}</td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </section>`
      : '';

  const conditionsHtml =
    prefs.showConditions && snapshot.conditions && snapshot.conditions.length > 0
      ? `<section class="section conditions-block avoid-break">
          <h3>Condiciones comerciales</h3>
          <ul class="cond-list">
            ${snapshot.conditions
              .map((c) => `<li><strong>${escapeHtml(c.title)}:</strong> ${escapeHtml(c.body)}</li>`)
              .join('')}
          </ul>
        </section>`
      : '';

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111827; font-size: 11px; line-height: 1.4; margin: 0; position: relative; }
  .watermark { position: fixed; top: 42%; left: 10%; width: 80%; text-align: center; font-size: 30px; font-weight: 800; color: rgba(185, 28, 28, 0.14); transform: rotate(-28deg); pointer-events: none; z-index: 999; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid ${brand}; padding-bottom: 10px; margin-bottom: 12px; gap: 12px; }
  .brand-box { display: flex; gap: 10px; align-items: center; flex: 1; }
  .logo { max-width: 72px; max-height: 72px; object-fit: contain; }
  .company-title { font-size: 16px; font-weight: 700; color: ${brand}; margin: 0 0 2px 0; }
  .doc-box { border: 2px solid ${brand}; border-radius: 6px; padding: 8px 12px; text-align: center; min-width: 170px; }
  .doc-type { font-size: 11px; font-weight: 700; color: ${brand}; letter-spacing: 0.5px; }
  .doc-num { font-size: 14px; font-weight: 800; margin-top: 3px; }
  .meta-grid { display: flex; justify-content: space-between; gap: 12px; background: #F8FAFC; border: 1px solid #E5E7EB; border-radius: 6px; padding: 8px 10px; margin-bottom: 12px; }
  .meta-col { flex: 1; }
  .demo-notice { background: #FEF3C7; border: 1px solid #F59E0B; color: #92400E; padding: 7px 10px; border-radius: 6px; margin-bottom: 10px; font-size: 10.5px; }
  h3 { font-size: 12px; color: ${brand}; margin: 0 0 6px 0; border-bottom: 1px solid #E5E7EB; padding-bottom: 3px; }
  .section { margin-bottom: 12px; }
  .dims-grid { display: flex; flex-wrap: wrap; gap: 6px; }
  .dim-pill { background: #F1F5F9; padding: 4px 8px; border-radius: 4px; font-size: 10px; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th { background: ${brand}; color: #FFFFFF; padding: 6px; text-align: left; font-size: 10px; }
  td { border-bottom: 1px solid #E5E7EB; padding: 5px 6px; vertical-align: top; }
  .sub { font-size: 9px; color: #6B7280; }
  .num { text-align: right; white-space: nowrap; }
  .center { text-align: center; }
  .bold { font-weight: 700; }
  .totals-box { width: 260px; margin-left: auto; border: 1px solid #E5E7EB; border-radius: 6px; padding: 8px 10px; background: #F9FAFB; break-inside: avoid; page-break-inside: avoid; }
  .total-row { display: flex; justify-content: space-between; margin-bottom: 3px; }
  .total-final { border-top: 2px solid ${brand}; padding-top: 5px; margin-top: 5px; font-size: 13px; font-weight: 800; color: ${brand}; }
  .avoid-break { break-inside: avoid; page-break-inside: avoid; }
  .cond-list { margin: 0; padding-left: 16px; }
  .cond-list li { margin-bottom: 3px; }
  .signature-block { display: flex; justify-content: space-between; margin-top: 22px; gap: 24px; break-inside: avoid; page-break-inside: avoid; }
  .sig-col { flex: 1; text-align: center; }
  .sig-line { border-top: 1px solid #6B7280; padding-top: 4px; font-size: 10px; }
  .signature-img { max-height: 48px; object-fit: contain; }
  .signature-space { height: 42px; }
</style>
</head>
<body>
  ${watermarkText ? `<div class="watermark">${escapeHtml(watermarkText)}</div>` : ''}
  <header class="header">
    <div class="brand-box">
      ${logoHtml}
      <div>
        <div class="company-title">${escapeHtml(snapshot.issuerProfile.tradeName)}</div>
        <div>${escapeHtml(snapshot.issuerProfile.legalName)} · ${escapeHtml(snapshot.issuerProfile.taxIdLabel)}: ${escapeHtml(snapshot.issuerProfile.taxIdNumber)}</div>
        ${snapshot.issuerProfile.address ? `<div>${escapeHtml(snapshot.issuerProfile.address)}</div>` : ''}
        <div>${escapeHtml(snapshot.issuerProfile.phone ?? '')}${snapshot.issuerProfile.email ? ` · ${escapeHtml(snapshot.issuerProfile.email)}` : ''}</div>
      </div>
    </div>
    <div class="doc-box">
      <div class="doc-type">PRESUPUESTO DE OBRA</div>
      <div class="doc-num">${escapeHtml(docNumber)}</div>
      <div class="sub">Emisión: ${escapeHtml(snapshot.quoteMeta.issuedAtUtc.slice(0, 10))}</div>
      <div class="sub">Vigencia: ${escapeHtml(snapshot.quoteMeta.validUntilUtc.slice(0, 10))} (${snapshot.quoteMeta.validityDays} días)</div>
    </div>
  </header>

  ${snapshot.demoDiscrepancyNotice ? `<div class="demo-notice">${escapeHtml(snapshot.demoDiscrepancyNotice)}</div>` : ''}

  <section class="meta-grid avoid-break">
    <div class="meta-col">
      <div><strong>Cliente:</strong> ${escapeHtml(snapshot.client.name)}</div>
      <div><strong>${escapeHtml(snapshot.client.documentType)}:</strong> ${escapeHtml(snapshot.client.documentNumber ?? 'N/D')}</div>
      ${snapshot.client.address ? `<div><strong>Dirección:</strong> ${escapeHtml(snapshot.client.address)}</div>` : ''}
    </div>
    <div class="meta-col">
      <div><strong>Proyecto / Obra:</strong> ${escapeHtml(snapshot.quoteMeta.projectName)}</div>
      ${snapshot.quoteMeta.projectAddress ? `<div><strong>Ubicación de obra:</strong> ${escapeHtml(snapshot.quoteMeta.projectAddress)}</div>` : ''}
      <div><strong>Moneda:</strong> ${escapeHtml(currency)} · <strong>Impuesto:</strong> ${escapeHtml(snapshot.taxConfig.taxMode)}</div>
    </div>
  </section>

  ${dimensionsHtml}

  <section class="section">
    <h3>Detalle de conceptos y partidas</h3>
    <table>
      <thead>
        <tr>
          <th class="num" style="width:28px">#</th>
          <th>Descripción</th>
          <th class="center" style="width:52px">Und</th>
          <th class="num" style="width:60px">Cant.</th>
          ${prefs.showUnitPrices ? '<th class="num" style="width:82px">P. Unit.</th>' : ''}
          <th class="num" style="width:88px">Importe</th>
        </tr>
      </thead>
      <tbody>
        ${itemsRowsHtml}
      </tbody>
    </table>
  </section>

  <section class="totals-box">
    <div class="total-row"><span>Subtotal partidas</span><span>${escapeHtml(formatMoneyMinor(snapshot.totals.subtotalMinor, currency))}</span></div>
    ${snapshot.totals.lineDiscountTotalMinor > 0 ? `<div class="total-row"><span>Desc. por línea</span><span>-${escapeHtml(formatMoneyMinor(snapshot.totals.lineDiscountTotalMinor, currency))}</span></div>` : ''}
    ${snapshot.totals.globalDiscountMinor > 0 ? `<div class="total-row"><span>Descuento global</span><span>-${escapeHtml(formatMoneyMinor(snapshot.totals.globalDiscountMinor, currency))}</span></div>` : ''}
    ${snapshot.totals.additionalChargesMinor > 0 ? `<div class="total-row"><span>Gastos adicionales</span><span>${escapeHtml(formatMoneyMinor(snapshot.totals.additionalChargesMinor, currency))}</span></div>` : ''}
    <div class="total-row"><span>Base imponible</span><span>${escapeHtml(formatMoneyMinor(snapshot.totals.taxableBaseMinor, currency))}</span></div>
    <div class="total-row"><span>Impuesto (${(snapshot.taxConfig.taxRateBps / 100).toFixed(2)} %)</span><span>${escapeHtml(formatMoneyMinor(snapshot.totals.taxAmountMinor, currency))}</span></div>
    <div class="total-row total-final"><span>TOTAL FINAL</span><span>${escapeHtml(formatMoneyMinor(snapshot.totals.totalFinalMinor, currency))}</span></div>
  </section>

  ${scheduleHtml}
  ${conditionsHtml}

  ${snapshot.issuerProfile.bankInfoText ? `<section class="section avoid-break"><h3>Cuentas bancarias</h3><div>${escapeHtml(snapshot.issuerProfile.bankInfoText)}</div></section>` : ''}

  ${
    prefs.showSignatures
      ? `<footer class="signature-block">
          <div class="sig-col">
            ${signatureHtml}
            <div class="sig-line">${escapeHtml(snapshot.issuerProfile.managerName ?? snapshot.issuerProfile.tradeName)}<br />${escapeHtml(snapshot.issuerProfile.managerTitle ?? 'Representante autorizado')}</div>
          </div>
          <div class="sig-col">
            <div class="signature-space"></div>
            <div class="sig-line">Aceptación del cliente<br />${escapeHtml(snapshot.client.name)}</div>
          </div>
        </footer>`
      : ''
  }
</body>
</html>`;
}
