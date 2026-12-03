import { describe, expect, it } from '@jest/globals';

import { amountToWords } from '@/services/billing/amountToWords';
import { validateReceiptFiscalRules } from '@/services/billing/fiscalValidation';
import { buildQrPayload } from '@/services/billing/qrPayload';
import {
  calculateArqueo,
  calculateProjectProfitability,
  getDenominationsForCurrency,
} from '@/services/cashflow/cashMath';

describe('Fase 3 - Caja, Rentabilidad, Letras, QR y Reglas Fiscales', () => {
  it('calcula el arqueo esperado y exige nota cuando hay diferencia', () => {
    const ok = calculateArqueo(50000, 120000, 35000, 134000, 'Faltante de S/ 10.00');
    expect(ok.expectedClosingAmountMinor).toBe(135000);
    expect(ok.declaredClosingAmountMinor).toBe(134000);
    expect(ok.discrepancyMinor).toBe(-1000);

    expect(() => calculateArqueo(50000, 120000, 35000, 134000, '')).toThrow(
      'CLOSING_NOTES_REQUIRED_ON_DISCREPANCY'
    );
    expect(getDenominationsForCurrency('PEN').length).toBeGreaterThan(5);
    expect(getDenominationsForCurrency('USD').length).toBeGreaterThan(3);
  });

  it('calcula rentabilidad y desviación por obra con paridad C#', () => {
    const s = calculateProjectProfitability(1_000_000, 450_000, 600_000, 600_000, 420_000);
    expect(s.receivableMinor).toBe(400_000);
    expect(s.pendingToInvoiceMinor).toBe(400_000);
    expect(s.projectCashFlowMinor).toBe(180_000);
    expect(s.projectedProfitMinor).toBe(580_000);
    expect(s.realMarginPercent).toBe(58);
    expect(s.costDeviationMinor).toBe(-30_000);
  });

  it('convierte montos a letras exactamente igual que AmountToWordsService', () => {
    expect(amountToWords(1320700, 'PEN')).toBe('SON: TRECE MIL DOSCIENTOS SIETE CON 00/100 SOLES');
    expect(amountToWords(150, 'PEN')).toBe('SON: UNO CON 50/100 SOL');
    expect(amountToWords(10000, 'USD')).toBe('SON: CIEN CON 00/100 DOLARES AMERICANOS');
    expect(amountToWords(45000, 'CLP')).toBe('SON: CUARENTA Y CINCO MIL PESOS CHILENOS');
  });

  it('genera el payload QR estándar y valida reglas fiscales', () => {
    expect(
      buildQrPayload({
        issuerTaxId: '20100070970',
        documentType: 'BOLETA',
        seriesCode: 'B001',
        correlative: 143,
        currencyIso: 'PEN',
        taxAmountMinor: 18000,
        totalAmountMinor: 118000,
        issuedAtUtc: '2026-12-03T15:00:00Z',
        clientDocType: 'DNI',
        clientDocumentNumber: '44556677',
        hashCode: 'ABCDEF1234567890',
      })
    ).toBe('20100070970|03|B001|00000143|180.00|1180.00|2026-12-03|1|44556677|ABCDEF123456');

    expect(() =>
      validateReceiptFiscalRules({
        documentType: 'BOLETA',
        totalAmountMinor: 75000,
        boletaIdThresholdMinor: 70000,
        countryCode: 'PE',
        clientDocumentType: 'SIN_DOCUMENTO',
        clientName: 'Cliente',
      })
    ).toThrow('El monto supera el umbral legal');

    expect(() =>
      validateReceiptFiscalRules({
        documentType: 'FACTURA',
        totalAmountMinor: 20000,
        boletaIdThresholdMinor: 70000,
        countryCode: 'PE',
        clientDocumentType: 'RUC',
        clientDocumentNumber: '20100070971',
        clientName: 'Empresa',
      })
    ).toThrow('RUC válido');

    expect(() =>
      validateReceiptFiscalRules({
        documentType: 'BOLETA',
        totalAmountMinor: 60000,
        boletaIdThresholdMinor: 70000,
        countryCode: 'PE',
        clientDocumentType: 'DNI',
        clientDocumentNumber: '44556677',
        clientName: 'Cliente',
        quoteId: 'q1',
        quoteTotalFinalMinor: 100000,
        previouslyInvoicedNetMinor: 50000,
      })
    ).toThrow('supera el total del presupuesto');
  });
});
