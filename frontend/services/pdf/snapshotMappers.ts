import type { ClientRow } from '@/database/repositories/clientsRepository';
import type { FullQuote } from '@/database/repositories/quotesRepository';
import type { FullReceipt } from '@/database/repositories/receiptsRepository';
import type { BusinessProfileRow } from '@/database/repositories/settingsRepository';
import type { QuotePdfSnapshot } from '@/services/pdf/quoteA4Html';
import type { ReceiptPdfSnapshot } from '@/services/pdf/receiptA4Html';

export function mapQuoteToPdfSnapshot(
  full: FullQuote,
  profile: BusinessProfileRow | null,
  client: ClientRow | null
): QuotePdfSnapshot {
  if (full.quote.snapshotJson) {
    try {
      const parsed = JSON.parse(full.quote.snapshotJson) as QuotePdfSnapshot;
      if (parsed?.quoteMeta && parsed?.items && parsed?.totals) {
        return {
          ...parsed,
          quoteMeta: {
            ...parsed.quoteMeta,
            status: full.quote.status,
            isDemo: full.quote.isDemo,
          },
          demoDiscrepancyNotice:
            parsed.demoDiscrepancyNotice ??
            (full.quote.isDemo
              ? 'Total calculado real: S/ 13,407.00 — Diferencia de +S/ 200.00 respecto al total de referencia del documento (S/ 13,207.00) correspondiente al transporte.'
              : null),
        };
      }
    } catch {
      // Si el snapshot local estuviera vacio, se mapea desde las filas guardadas.
    }
  }

  return {
    quoteMeta: {
      localCode: full.quote.localCode,
      quoteNumber: full.quote.quoteNumber,
      projectName: full.quote.projectName,
      projectAddress: full.quote.projectAddress,
      issuedAtUtc: full.quote.issuedAtUtc,
      validUntilUtc: full.quote.validUntilUtc,
      validityDays: full.quote.validityDays,
      notes: full.quote.notes,
      status: full.quote.status,
      isDemo: full.quote.isDemo,
    },
    issuerProfile: {
      tradeName: profile?.tradeName ?? 'Facturalo Obras',
      legalName: profile?.legalName ?? 'Empresa Constructora',
      taxIdLabel: profile?.taxIdLabel ?? 'RUC',
      taxIdNumber: profile?.taxIdNumber ?? '00000000000',
      phone: profile?.phone,
      email: profile?.email,
      address: profile?.address,
      managerName: profile?.managerName,
      managerTitle: profile?.managerTitle,
      brandPrimaryHex: profile?.brandPrimaryHex ?? '#1F4E79',
    },
    client: {
      documentType: client?.documentType ?? 'SIN_DOCUMENTO',
      documentNumber: client?.documentNumber,
      name: client?.name ?? 'Cliente',
      phone: client?.phone,
      email: client?.email,
      address: client?.address,
    },
    dimensions: full.dimensions.map((d) => ({
      key: d.key,
      label: d.label,
      unit: d.unit,
      value: d.value,
    })),
    currencyConfig: {
      currencyIso: full.quote.currencyIso,
      currencyDecimals: full.quote.currencyDecimals,
    },
    taxConfig: {
      taxMode: full.quote.taxMode,
      taxRateBps: full.quote.taxRateBps,
    },
    items: full.items.map((i) => ({
      name: i.name,
      type: i.conceptType,
      unit: i.unit,
      isIncluded: i.isIncluded,
      finalQty: i.finalQuantity,
      appliedUnitPriceMinor: i.appliedUnitPriceMinor,
      lineDiscountMinor: i.lineDiscountMinor,
      lineNetMinor: i.lineNetMinor,
    })),
    totals: {
      subtotalMinor: full.quote.subtotalMinor,
      lineDiscountTotalMinor: full.quote.lineDiscountTotalMinor,
      globalDiscountMinor: full.quote.globalDiscountMinor,
      additionalChargesMinor: full.quote.additionalChargesMinor,
      taxableBaseMinor: full.quote.taxableBaseMinor,
      taxAmountMinor: full.quote.taxAmountMinor,
      totalFinalMinor: full.quote.totalFinalMinor,
    },
    paymentSchedule: full.paymentSchedules.map((p) => ({
      installmentNumber: p.installmentNumber,
      title: p.title,
      percentageBps: p.percentageBps,
      dueAmountMinor: p.dueAmountMinor,
      dueDateUtc: p.dueDateUtc,
    })),
    conditions: full.conditions.map((c) => ({ title: c.title, body: c.body })),
    demoDiscrepancyNotice: full.quote.isDemo
      ? 'Total calculado real: S/ 13,407.00 — Diferencia de +S/ 200.00 respecto al total de referencia del documento (S/ 13,207.00) correspondiente al transporte.'
      : null,
  };
}

export function mapReceiptToPdfSnapshot(
  full: FullReceipt,
  profile: BusinessProfileRow | null
): ReceiptPdfSnapshot {
  const { receipt, items, payments } = full;
  if (receipt.snapshotJson) {
    try {
      const parsed = JSON.parse(receipt.snapshotJson) as ReceiptPdfSnapshot;
      if (parsed?.issuerProfile && parsed?.documentMeta && parsed?.totals) {
        return {
          ...parsed,
          documentMeta: {
            ...parsed.documentMeta,
            fullNumber: receipt.fullNumber ?? parsed.documentMeta.fullNumber,
            status: receipt.status,
            taxStatus: receipt.taxStatus,
          },
          qr: parsed.qr ?? (receipt.qrPayload ? { hashCode: receipt.hashCode, payload: receipt.qrPayload } : null),
        };
      }
    } catch {
      // Fallback a filas guardadas.
    }
  }

  return {
    issuerProfile: {
      tradeName: profile?.tradeName ?? 'Facturalo Obras',
      legalName: profile?.legalName ?? 'Empresa Constructora',
      taxIdLabel: profile?.taxIdLabel ?? 'RUC',
      taxIdNumber: profile?.taxIdNumber ?? '00000000000',
      phone: profile?.phone,
      email: profile?.email,
      address: profile?.address,
      brandPrimaryHex: profile?.brandPrimaryHex ?? '#1F4E79',
      ticketWidthMm: profile?.ticketWidthMm ?? 80,
    },
    documentMeta: {
      documentType: receipt.documentType,
      seriesCode: receipt.seriesCode,
      correlative: receipt.correlative,
      fullNumber: receipt.fullNumber,
      localReceiptCode: receipt.localReceiptCode,
      issuedAtUtc: receipt.issuedAtUtc,
      dueDateUtc: receipt.dueDateUtc,
      paymentCondition: receipt.paymentCondition,
      creditNoteReason: receipt.creditNoteReasonCode
        ? `${receipt.creditNoteReasonCode} - ${receipt.creditNoteReasonDescription ?? ''}`
        : null,
      status: receipt.status,
      taxStatus: receipt.taxStatus,
    },
    client: {
      clientDocumentType: receipt.clientDocumentType,
      clientDocumentNumber: receipt.clientDocumentNumber,
      clientName: receipt.clientName,
      clientAddress: receipt.clientAddress,
    },
    currencyConfig: {
      currencyIso: receipt.currencyIso,
      currencyDecimals: receipt.currencyDecimals,
    },
    taxConfig: {
      taxMode: receipt.taxMode,
      taxRateBps: receipt.taxRateBps,
    },
    items: items.map((i) => ({
      description: i.description,
      unit: i.unit,
      quantity: i.quantity,
      unitPriceMinor: i.unitPriceMinor,
      discountMinor: i.discountMinor,
      lineTotalMinor: i.lineTotalMinor,
    })),
    totals: {
      taxableMinor: receipt.taxableAmountMinor,
      exemptMinor: receipt.exemptAmountMinor,
      unaffectedMinor: receipt.unaffectedAmountMinor,
      discountTotalMinor: receipt.discountTotalMinor,
      taxMinor: receipt.taxAmountMinor,
      totalMinor: receipt.totalAmountMinor,
      amountInWords: receipt.amountInWords,
    },
    payments: payments.map((p) => ({
      paymentMethod: p.paymentMethod,
      amountMinor: p.amountMinor,
      tenderedAmountMinor: p.tenderedAmountMinor,
      changeAmountMinor: p.changeAmountMinor,
      referenceNumber: p.referenceNumber,
    })),
    qr: receipt.qrPayload ? { hashCode: receipt.hashCode, payload: receipt.qrPayload } : null,
  };
}
