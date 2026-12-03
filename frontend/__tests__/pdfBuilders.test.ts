import { describe, expect, it } from '@jest/globals';

import { buildQrSvg } from '@/services/pdf/qrSvg';
import { buildQuoteA4Html, type QuotePdfSnapshot } from '@/services/pdf/quoteA4Html';
import { buildReceiptA4Html, type ReceiptPdfSnapshot } from '@/services/pdf/receiptA4Html';
import { buildReceiptTicketHtml } from '@/services/pdf/receiptTicketHtml';

const sampleQuoteSnapshot: QuotePdfSnapshot = {
  quoteMeta: {
    localCode: 'PEND-COT-1001',
    quoteNumber: null,
    projectName: 'Techo <Drywall> & Cobertura',
    projectAddress: 'Av. Los Olivos 100',
    issuedAtUtc: '2026-12-03T10:00:00Z',
    validUntilUtc: '2026-12-18T10:00:00Z',
    validityDays: 15,
    status: 'BORRADOR',
    isDemo: true,
  },
  issuerProfile: {
    tradeName: 'Obras Alfa',
    legalName: 'Empresa Alfa S.A.C.',
    taxIdLabel: 'RUC',
    taxIdNumber: '20100070970',
    brandPrimaryHex: '#1F4E79',
  },
  client: {
    documentType: 'DNI',
    documentNumber: '44556677',
    name: 'Juan Pérez',
  },
  currencyConfig: { currencyIso: 'PEN', currencyDecimals: 2 },
  taxConfig: { taxMode: 'IMPUESTO_INCLUIDO', taxRateBps: 1800 },
  items: [
    {
      name: 'Plancha termoacústica <script>alert(1)</script>',
      type: 'MATERIAL',
      unit: 'pl',
      isIncluded: true,
      finalQty: 24,
      appliedUnitPriceMinor: 14500,
      lineNetMinor: 348000,
    },
  ],
  totals: {
    subtotalMinor: 1340700,
    lineDiscountTotalMinor: 0,
    globalDiscountMinor: 0,
    additionalChargesMinor: 0,
    taxableBaseMinor: 1136186,
    taxAmountMinor: 204514,
    totalFinalMinor: 1340700,
  },
  demoDiscrepancyNotice:
    'Total calculado real: S/ 13,407.00 — Diferencia de +S/ 200.00 respecto al total de referencia del documento (S/ 13,207.00) correspondiente al transporte.',
};

const sampleReceiptSnapshot: ReceiptPdfSnapshot = {
  issuerProfile: {
    tradeName: 'Obras Alfa',
    legalName: 'Empresa Alfa S.A.C.',
    taxIdLabel: 'RUC',
    taxIdNumber: '20100070970',
    brandPrimaryHex: '#1F4E79',
    ticketWidthMm: 80,
  },
  documentMeta: {
    documentType: 'BOLETA',
    seriesCode: 'B001',
    correlative: 143,
    fullNumber: 'B001-00000143',
    localReceiptCode: 'PEND-B001-ABCD',
    issuedAtUtc: '2026-12-03T14:30:00Z',
    paymentCondition: 'CONTADO',
    status: 'EMITIDO',
  },
  client: {
    clientDocumentType: 'DNI',
    clientDocumentNumber: '44556677',
    clientName: 'Juan Pérez',
  },
  currencyConfig: { currencyIso: 'PEN', currencyDecimals: 2 },
  taxConfig: { taxMode: 'IMPUESTO_INCLUIDO', taxRateBps: 1800 },
  items: [
    {
      description: 'Adelanto de obra 50 por ciento',
      unit: 'srv',
      quantity: 1,
      unitPriceMinor: 50000,
      lineTotalMinor: 50000,
    },
  ],
  totals: {
    taxableMinor: 42373,
    exemptMinor: 0,
    unaffectedMinor: 0,
    discountTotalMinor: 0,
    taxMinor: 7627,
    totalMinor: 50000,
    amountInWords: 'SON: QUINIENTOS CON 00/100 SOLES',
  },
  payments: [
    {
      paymentMethod: 'EFECTIVO',
      amountMinor: 50000,
      tenderedAmountMinor: 50000,
      changeAmountMinor: 0,
    },
  ],
  qr: {
    hashCode: 'ABCDEF123456',
    payload: '20100070970|03|B001|00000143|76.27|500.00|2026-12-03|1|44556677|ABCDEF123456',
  },
};

describe('Fase 4 - Generadores PDF A4, Ticket Térmico y QR SVG Offline', () => {
  it('genera SVG QR vectorial válido offline', () => {
    const svg = buildQrSvg('20100070970|03|B001|00000143|76.27|500.00|2026-12-03|1|44556677|ABCDEF123456', 120);
    expect(svg).toContain('<svg');
    expect(svg).toContain('width="120"');
    expect(svg).toContain('<rect');
    expect(svg).toContain('</svg>');
  });

  it('genera PDF A4 de cotización escapando HTML y mostrando marca de agua BORRADOR y nota demo', () => {
    const html = buildQuoteA4Html(sampleQuoteSnapshot);
    expect(html).toContain('BORRADOR — SIN VALIDEZ COMERCIAL');
    expect(html).toContain('S/ 13,407.00');
    expect(html).toContain('table-header-group');
    expect(html).toContain('break-inside: avoid');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('genera PDF A4 y Ticket 80mm / 58mm con QR SVG y marcas de agua provisional / anulado', () => {
    const a4Official = buildReceiptA4Html(sampleReceiptSnapshot);
    expect(a4Official).toContain('B001-00000143');
    expect(a4Official).toContain('SON: QUINIENTOS CON 00/100 SOLES');
    expect(a4Official).toContain('<svg');
    expect(a4Official).not.toContain('CONSTANCIA PROVISIONAL');

    const a4Provisional = buildReceiptA4Html({
      ...sampleReceiptSnapshot,
      documentMeta: { ...sampleReceiptSnapshot.documentMeta, fullNumber: null },
    });
    expect(a4Provisional).toContain('CONSTANCIA PROVISIONAL — PENDIENTE DE NUMERACIÓN OFICIAL');

    const a4Voided = buildReceiptA4Html({
      ...sampleReceiptSnapshot,
      documentMeta: { ...sampleReceiptSnapshot.documentMeta, status: 'ANULADO_POR_NC' },
    });
    expect(a4Voided).toContain('>ANULADO<');

    const t80 = buildReceiptTicketHtml(sampleReceiptSnapshot, 80);
    const t58 = buildReceiptTicketHtml(sampleReceiptSnapshot, 58);
    expect(t80).toContain('size: 80mm auto');
    expect(t58).toContain('size: 58mm auto');
    expect(t80).toContain('<svg');
  });
});
