import { and, desc, eq, isNull, like, or } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';

import { db } from '@/database/client';
import { listCashCategories } from '@/database/repositories/cashflowRepository';
import { getBusinessProfile } from '@/database/repositories/settingsRepository';
import {
  cashMovements,
  documentSeries,
  quotePaymentSchedules,
  quotes,
  receiptItems,
  receiptPayments,
  receipts,
  syncOutbox,
} from '@/database/schema';
import { getCurrencyDecimals } from '@/domain/currency';
import type { ClientDocumentType, DocumentType, TaxAffectation, TaxMode } from '@/domain/schemas/masters';
import { amountToWords } from '@/services/billing/amountToWords';
import { validateReceiptFiscalRules } from '@/services/billing/fiscalValidation';
import { calculateQuoteFinancials, type DiscountType } from '@/services/calculator/financial';

export type ReceiptRow = typeof receipts.$inferSelect;
export type ReceiptItemRow = typeof receiptItems.$inferSelect;
export type ReceiptPaymentRow = typeof receiptPayments.$inferSelect;

export interface FullReceipt {
  receipt: ReceiptRow;
  items: ReceiptItemRow[];
  payments: ReceiptPaymentRow[];
}

export interface EmitReceiptInput {
  documentSeriesId: string;
  documentType: DocumentType;
  quoteId?: string | null;
  scheduleId?: string | null;
  clientId?: string | null;
  clientDocumentType: ClientDocumentType;
  clientDocumentNumber?: string | null;
  clientName: string;
  clientAddress?: string | null;
  paymentCondition: 'CONTADO' | 'CREDITO';
  dueDateUtc?: string | null;
  currencyIso?: string;
  taxMode?: TaxMode;
  taxRateBps?: number;
  allowOverInvoicingWithReason?: boolean;
  overInvoicingReason?: string | null;
  isDemo?: boolean;
  items: Array<{
    productId?: string | null;
    quoteItemId?: string | null;
    description: string;
    unit: string;
    quantity: number;
    unitPriceMinor: number;
    discountType: DiscountType;
    discountBps: number;
    discountFixedMinor: number;
    taxAffectation: TaxAffectation;
  }>;
  payments: Array<{
    financialAccountId: string;
    cashSessionId?: string | null;
    paymentMethod: string;
    amountMinor: number;
    tenderedAmountMinor: number;
    referenceNumber?: string | null;
  }>;
}

export async function listReceipts(companyId: string, search?: string, typeFilter?: string): Promise<ReceiptRow[]> {
  const filters = [eq(receipts.companyId, companyId), isNull(receipts.deletedAtUtc)];
  if (typeFilter && typeFilter !== 'TODOS') {
    filters.push(eq(receipts.documentType, typeFilter));
  }
  const term = search?.trim();
  if (term && term.length > 0) {
    filters.push(
      or(
        like(receipts.clientName, `%${term}%`),
        like(receipts.localReceiptCode, `%${term}%`),
        like(receipts.fullNumber, `%${term}%`)
      )!
    );
  }
  return db.select().from(receipts).where(and(...filters)).orderBy(desc(receipts.issuedAtUtc));
}

export async function getFullReceipt(receiptId: string): Promise<FullReceipt | null> {
  const rows = await db.select().from(receipts).where(eq(receipts.id, receiptId));
  const receipt = rows[0];
  if (!receipt) return null;

  const [items, payments] = await Promise.all([
    db.select().from(receiptItems).where(eq(receiptItems.receiptId, receiptId)),
    db.select().from(receiptPayments).where(eq(receiptPayments.receiptId, receiptId)),
  ]);
  return {
    receipt,
    items: items.sort((a, b) => a.lineOrder - b.lineOrder),
    payments,
  };
}

export async function emitReceiptOffline(
  companyId: string,
  userId: string,
  input: EmitReceiptInput
): Promise<string> {
  const profile = await getBusinessProfile(companyId);
  if (!profile) {
    throw new Error('Sincroniza primero el perfil de negocio antes de emitir comprobantes.');
  }

  const seriesRows = await db.select().from(documentSeries).where(eq(documentSeries.id, input.documentSeriesId));
  const series = seriesRows[0];
  if (!series) throw new Error('Selecciona una serie válida.');

  const currencyIso = input.currencyIso || profile.currencyIso;
  const currencyDecimals = getCurrencyDecimals(currencyIso);
  const taxMode = input.taxMode ?? (profile.taxMode as TaxMode);
  const taxRateBps = input.taxRateBps ?? profile.taxRateBps;

  const calc = calculateQuoteFinancials({
    lines: input.items.map((i, idx) => ({
      id: String(idx),
      baseQuantity: i.quantity,
      applyWaste: false,
      wasteBps: 0,
      roundingMode: 'NONE',
      unitPriceMinor: i.unitPriceMinor,
      lineDiscountType: i.discountType,
      lineDiscountBps: i.discountBps,
      lineDiscountFixedMinor: i.discountFixedMinor,
      taxAffectation: i.taxAffectation,
      isIncluded: true,
      isEligibleForGlobalDiscount: true,
    })),
    globalDiscountType: 'NONE',
    globalDiscountBps: 0,
    globalDiscountFixedMinor: 0,
    taxMode,
    taxRateBps,
  });

  if (calc.totalFinalMinor <= 0) {
    throw new Error('El total del comprobante debe ser mayor a cero.');
  }

  let quoteTotal: number | null = null;
  let previouslyInvoiced = 0;
  if (input.quoteId) {
    const qRows = await db.select().from(quotes).where(eq(quotes.id, input.quoteId));
    const q = qRows[0];
    if (q) {
      quoteTotal = q.totalFinalMinor;
      const existingRecs = await db.select().from(receipts).where(eq(receipts.quoteId, q.id));
      const activeRecs = existingRecs.filter(
        (r) => r.status === 'EMITIDO' || r.status === 'ANULADO_POR_NC' || r.status === 'PENDIENTE_EMISION_OFICIAL'
      );
      previouslyInvoiced =
        activeRecs
          .filter((r) => r.documentType === 'BOLETA' || r.documentType === 'FACTURA' || r.documentType === 'NOTA_VENTA')
          .reduce((acc, r) => acc + r.totalAmountMinor, 0) -
        activeRecs.filter((r) => r.documentType === 'NOTA_CREDITO').reduce((acc, r) => acc + r.totalAmountMinor, 0);
    }
  }

  validateReceiptFiscalRules({
    documentType: input.documentType,
    totalAmountMinor: calc.totalFinalMinor,
    boletaIdThresholdMinor: profile.boletaIdThresholdMinor,
    countryCode: profile.countryCode,
    clientDocumentType: input.clientDocumentType,
    clientDocumentNumber: input.clientDocumentNumber,
    clientName: input.clientName,
    quoteId: input.quoteId,
    quoteTotalFinalMinor: quoteTotal,
    previouslyInvoicedNetMinor: previouslyInvoiced,
    allowOverInvoicingWithReason: input.allowOverInvoicingWithReason,
    overInvoicingReason: input.overInvoicingReason,
  });

  if (input.paymentCondition === 'CONTADO') {
    const sumPayments = input.payments.reduce((acc, p) => acc + p.amountMinor, 0);
    if (sumPayments !== calc.totalFinalMinor) {
      throw new Error('La suma de los pagos debe igualar exactamente el total del comprobante.');
    }
  } else if (!input.dueDateUtc) {
    throw new Error('Indica la fecha de vencimiento para ventas al crédito.');
  }

  const now = new Date().toISOString();
  const id = uuidv7();
  const localReceiptCode = `PEND-${series.seriesCode}-${id.replace(/-/g, '').slice(0, 4).toUpperCase()}`;
  const amountWords = amountToWords(calc.totalFinalMinor, currencyIso);

  const incomeCats = (await listCashCategories(companyId)).filter((c) => c.movementType === 'INGRESO');
  const incomeCatId = incomeCats[0]?.id ?? '00000000-0000-0000-0000-000000000000';

  const builtItems = input.items.map((src, idx) => {
    const lineOut = calc.lines[idx]!;
    let itemTax = 0;
    if (src.taxAffectation === 'GRAVADO' && taxMode === 'IMPUESTO_ANADIDO') {
      itemTax = Math.round((lineOut.lineNetMinor * taxRateBps) / 10000);
    } else if (src.taxAffectation === 'GRAVADO' && taxMode === 'IMPUESTO_INCLUIDO') {
      const base = Math.round((lineOut.lineNetMinor * 10000) / (10000 + taxRateBps));
      itemTax = lineOut.lineNetMinor - base;
    }
    return {
      id: uuidv7(),
      receiptId: id,
      productId: src.productId ?? null,
      quoteItemId: src.quoteItemId ?? null,
      lineOrder: idx + 1,
      description: src.description.trim(),
      unit: src.unit.trim() || 'und',
      quantity: src.quantity,
      unitPriceMinor: src.unitPriceMinor,
      discountMinor: lineOut.lineDiscountMinor,
      taxAffectation: src.taxAffectation,
      taxAmountMinor: itemTax,
      lineTotalMinor: taxMode === 'IMPUESTO_ANADIDO' ? lineOut.lineNetMinor + itemTax : lineOut.lineNetMinor,
    };
  });

  const builtPayments = input.payments.map((p) => {
    const movId = uuidv7();
    const change = p.paymentMethod === 'EFECTIVO' ? Math.max(0, p.tenderedAmountMinor - p.amountMinor) : 0;
    return {
      payment: {
        id: uuidv7(),
        receiptId: id,
        financialAccountId: p.financialAccountId,
        cashMovementId: movId,
        paymentMethod: p.paymentMethod,
        amountMinor: p.amountMinor,
        tenderedAmountMinor: p.tenderedAmountMinor || p.amountMinor,
        changeAmountMinor: change,
        referenceNumber: p.referenceNumber?.trim() || null,
        paidAtUtc: now,
      },
      movement: {
        id: movId,
        companyId,
        version: 1,
        createdAtUtc: now,
        updatedAtUtc: now,
        deletedAtUtc: null,
        syncStatus: 'synced',
        financialAccountId: p.financialAccountId,
        cashSessionId: p.cashSessionId ?? null,
        categoryId: incomeCatId,
        movementType: 'INGRESO',
        paymentMethod: p.paymentMethod,
        amountMinor: p.amountMinor,
        currencyIso,
        exchangeRate: null,
        appliedQuoteAmountMinor: p.amountMinor,
        occurredAtUtc: now,
        description: `Cobro provisional ${localReceiptCode} (${input.clientName.trim()})`,
        referenceNumber: p.referenceNumber?.trim() || null,
        quoteId: input.quoteId ?? null,
        quotePaymentScheduleId: input.scheduleId ?? null,
        receiptId: id,
        clientId: input.clientId ?? null,
        supplierName: null,
        transferGroupId: null,
        reversalOfMovementId: null,
        reversalReason: null,
        status: 'CONFIRMADO',
        attachmentUrl: null,
        createdByUserId: userId,
        isDemo: Boolean(input.isDemo),
      },
    };
  });

  const snapshotJson = JSON.stringify({
    schemaVersion: '1.0.0',
    capturedAtUtc: now,
    issuerProfile: {
      tradeName: profile.tradeName,
      legalName: profile.legalName,
      taxIdLabel: profile.taxIdLabel,
      taxIdNumber: profile.taxIdNumber,
      logoUrl: profile.logoUrl,
      phone: profile.phone,
      email: profile.email,
      address: profile.address,
      brandPrimaryHex: profile.brandPrimaryHex,
      ticketWidthMm: profile.ticketWidthMm,
    },
    documentMeta: {
      documentType: input.documentType,
      seriesCode: series.seriesCode,
      correlative: null,
      fullNumber: null,
      localReceiptCode,
      issuedAtUtc: now,
      dueDateUtc: input.dueDateUtc ?? null,
      paymentCondition: input.paymentCondition,
      referenceFullNumber: null,
      creditNoteReason: null,
    },
    client: {
      clientDocumentType: input.clientDocumentType,
      clientDocumentNumber: input.clientDocumentNumber?.trim() || null,
      clientName: input.clientName.trim(),
      clientAddress: input.clientAddress?.trim() || null,
    },
    currencyConfig: { currencyIso, currencyDecimals },
    taxConfig: { taxMode, taxRateBps },
    items: builtItems,
    totals: {
      taxableMinor: calc.taxableBaseMinor,
      exemptMinor: calc.exemptNetMinor,
      unaffectedMinor: calc.unaffectedNetMinor,
      discountTotalMinor: calc.lineDiscountTotalMinor,
      taxMinor: calc.taxAmountMinor,
      totalMinor: calc.totalFinalMinor,
      amountInWords: amountWords,
    },
    payments: builtPayments.map((bp) => bp.payment),
    qr: null,
  });

  await db.transaction(async (tx) => {
    await tx.insert(receipts).values({
      id,
      companyId,
      version: 1,
      createdAtUtc: now,
      updatedAtUtc: now,
      deletedAtUtc: null,
      syncStatus: 'pending',
      documentSeriesId: input.documentSeriesId,
      documentType: input.documentType,
      seriesCode: series.seriesCode,
      correlative: null,
      fullNumber: null,
      localReceiptCode,
      quoteId: input.quoteId ?? null,
      clientId: input.clientId ?? null,
      clientDocumentType: input.clientDocumentType,
      clientDocumentNumber: input.clientDocumentNumber?.trim() || null,
      clientName: input.clientName.trim(),
      clientAddress: input.clientAddress?.trim() || null,
      issuedAtUtc: now,
      dueDateUtc: input.dueDateUtc ?? null,
      currencyIso,
      currencyDecimals,
      taxMode,
      taxRateBps,
      taxableAmountMinor: calc.taxableBaseMinor,
      exemptAmountMinor: calc.exemptNetMinor,
      unaffectedAmountMinor: calc.unaffectedNetMinor,
      discountTotalMinor: calc.lineDiscountTotalMinor,
      taxAmountMinor: calc.taxAmountMinor,
      totalAmountMinor: calc.totalFinalMinor,
      amountInWords: amountWords,
      paymentCondition: input.paymentCondition,
      status: 'PENDIENTE_EMISION_OFICIAL',
      referenceReceiptId: null,
      creditNoteReasonCode: null,
      creditNoteReasonDescription: null,
      voidReason: null,
      voidedAtUtc: null,
      taxStatus: 'PENDIENTE_SYNC',
      hashCode: null,
      qrPayload: null,
      snapshotJson,
      issuedByUserId: userId,
      isDemo: Boolean(input.isDemo),
    });

    await tx.insert(receiptItems).values(builtItems);
    if (builtPayments.length > 0) {
      await tx.insert(receiptPayments).values(builtPayments.map((bp) => bp.payment));
      await tx.insert(cashMovements).values(builtPayments.map((bp) => bp.movement));
    }

    if (input.scheduleId && input.paymentCondition === 'CONTADO') {
      const schRows = await tx.select().from(quotePaymentSchedules).where(eq(quotePaymentSchedules.id, input.scheduleId));
      const sch = schRows[0];
      if (sch) {
        const nextPaid = Math.min(sch.dueAmountMinor, sch.paidAmountMinor + calc.totalFinalMinor);
        await tx
          .update(quotePaymentSchedules)
          .set({
            paidAmountMinor: nextPaid,
            status: nextPaid >= sch.dueAmountMinor ? 'PAGADO' : 'PARCIAL',
            updatedAtUtc: now,
          })
          .where(eq(quotePaymentSchedules.id, sch.id));
      }
    }

    await tx.insert(syncOutbox).values({
      idempotencyKey: uuidv7(),
      entityType: 'Receipt',
      entityId: id,
      operation: 'EMIT_RECEIPT',
      baseVersion: 0,
      payloadJson: JSON.stringify({
        documentSeriesId: input.documentSeriesId,
        documentType: input.documentType,
        localReceiptCode,
        quoteId: input.quoteId ?? null,
        clientId: input.clientId ?? null,
        clientDocumentType: input.clientDocumentType,
        clientDocumentNumber: input.clientDocumentNumber?.trim() || null,
        clientName: input.clientName.trim(),
        clientAddress: input.clientAddress?.trim() || null,
        issuedAtUtc: now,
        dueDateUtc: input.dueDateUtc ?? null,
        currencyIso,
        taxMode,
        taxRateBps,
        paymentCondition: input.paymentCondition,
        allowOverInvoicingWithReason: Boolean(input.allowOverInvoicingWithReason),
        overInvoicingReason: input.overInvoicingReason ?? null,
        isDemo: Boolean(input.isDemo),
        items: input.items,
        payments: input.payments,
      }),
      status: 'PENDING',
      retryCount: 0,
      nextRetryAtUtc: null,
      errorCode: null,
      errorMessage: null,
      createdAtUtc: now,
      updatedAtUtc: now,
    });
  });

  return id;
}

export async function issueCreditNoteOffline(
  reference: ReceiptRow,
  userId: string,
  input: {
    documentSeriesId?: string | null;
    creditNoteReasonCode: string;
    creditNoteReasonDescription: string;
    refundCashNow: boolean;
    refundAccountId?: string | null;
    refundCashSessionId?: string | null;
    partialAmountMinor?: number | null;
  }
): Promise<string> {
  const ncTotal = input.partialAmountMinor ?? reference.totalAmountMinor;
  if (ncTotal <= 0 || ncTotal > reference.totalAmountMinor) {
    throw new Error('Monto de Nota de Crédito inválido.');
  }

  const now = new Date().toISOString();
  const ncId = uuidv7();
  const seriesPrefix = reference.documentType === 'FACTURA' ? 'FC' : 'BC';
  const localCode = `PEND-${seriesPrefix}01-${ncId.replace(/-/g, '').slice(0, 4).toUpperCase()}`;

  await db.transaction(async (tx) => {
    await tx.insert(receipts).values({
      id: ncId,
      companyId: reference.companyId,
      version: 1,
      createdAtUtc: now,
      updatedAtUtc: now,
      deletedAtUtc: null,
      syncStatus: 'pending',
      documentSeriesId: input.documentSeriesId ?? reference.documentSeriesId,
      documentType: 'NOTA_CREDITO',
      seriesCode: `${seriesPrefix}01`,
      correlative: null,
      fullNumber: null,
      localReceiptCode: localCode,
      quoteId: reference.quoteId,
      clientId: reference.clientId,
      clientDocumentType: reference.clientDocumentType,
      clientDocumentNumber: reference.clientDocumentNumber,
      clientName: reference.clientName,
      clientAddress: reference.clientAddress,
      issuedAtUtc: now,
      dueDateUtc: null,
      currencyIso: reference.currencyIso,
      currencyDecimals: reference.currencyDecimals,
      taxMode: reference.taxMode,
      taxRateBps: reference.taxRateBps,
      taxableAmountMinor: ncTotal - Math.round((ncTotal * reference.taxRateBps) / (10000 + reference.taxRateBps)),
      exemptAmountMinor: 0,
      unaffectedAmountMinor: 0,
      discountTotalMinor: 0,
      taxAmountMinor: Math.round((ncTotal * reference.taxRateBps) / (10000 + reference.taxRateBps)),
      totalAmountMinor: ncTotal,
      amountInWords: amountToWords(ncTotal, reference.currencyIso),
      paymentCondition: reference.paymentCondition,
      status: 'PENDIENTE_EMISION_OFICIAL',
      referenceReceiptId: reference.id,
      creditNoteReasonCode: input.creditNoteReasonCode,
      creditNoteReasonDescription: input.creditNoteReasonDescription.trim(),
      voidReason: null,
      voidedAtUtc: null,
      taxStatus: 'PENDIENTE_SYNC',
      hashCode: null,
      qrPayload: null,
      snapshotJson: null,
      issuedByUserId: userId,
      isDemo: reference.isDemo,
    });

    if (ncTotal === reference.totalAmountMinor) {
      await tx
        .update(receipts)
        .set({ status: 'ANULADO_POR_NC', updatedAtUtc: now })
        .where(eq(receipts.id, reference.id));
    }

    if (input.refundCashNow && input.refundAccountId) {
      const expenseCats = (await listCashCategories(reference.companyId)).filter((c) => c.movementType === 'EGRESO');
      const devCat = expenseCats.find((c) => c.name.includes('Devolucion')) ?? expenseCats[0];
      await tx.insert(cashMovements).values({
        id: uuidv7(),
        companyId: reference.companyId,
        version: 1,
        createdAtUtc: now,
        updatedAtUtc: now,
        deletedAtUtc: null,
        syncStatus: 'synced',
        financialAccountId: input.refundAccountId,
        cashSessionId: input.refundCashSessionId ?? null,
        categoryId: devCat?.id ?? '00000000-0000-0000-0000-000000000000',
        movementType: 'EGRESO',
        paymentMethod: 'EFECTIVO',
        amountMinor: ncTotal,
        currencyIso: reference.currencyIso,
        exchangeRate: null,
        appliedQuoteAmountMinor: ncTotal,
        occurredAtUtc: now,
        description: `Devolución por NC ${localCode}`,
        referenceNumber: null,
        quoteId: reference.quoteId,
        quotePaymentScheduleId: null,
        receiptId: ncId,
        clientId: reference.clientId,
        supplierName: null,
        transferGroupId: null,
        reversalOfMovementId: null,
        reversalReason: null,
        status: 'CONFIRMADO',
        attachmentUrl: null,
        createdByUserId: userId,
        isDemo: reference.isDemo,
      });
    }

    await tx.insert(syncOutbox).values({
      idempotencyKey: uuidv7(),
      entityType: 'Receipt',
      entityId: ncId,
      operation: 'ISSUE_CREDIT_NOTE',
      baseVersion: 0,
      payloadJson: JSON.stringify({
        referenceReceiptId: reference.id,
        request: input,
      }),
      status: 'PENDING',
      retryCount: 0,
      nextRetryAtUtc: null,
      errorCode: null,
      errorMessage: null,
      createdAtUtc: now,
      updatedAtUtc: now,
    });
  });

  return ncId;
}

export async function voidReceiptOffline(receipt: ReceiptRow, voidReason: string): Promise<void> {
  if (voidReason.trim().length < 5) {
    throw new Error('Ingresa un motivo de anulación de al menos 5 caracteres.');
  }
  if (receipt.documentType !== 'NOTA_VENTA' && receipt.documentType !== 'RECIBO_ADELANTO') {
    throw new Error('Las Boletas y Facturas deben anularse mediante Nota de Crédito.');
  }
  const now = new Date().toISOString();

  await db.transaction(async (tx) => {
    await tx
      .update(receipts)
      .set({
        status: 'ANULADO',
        voidReason: voidReason.trim(),
        voidedAtUtc: now,
        updatedAtUtc: now,
        syncStatus: 'pending',
      })
      .where(eq(receipts.id, receipt.id));

    await tx.insert(syncOutbox).values({
      idempotencyKey: uuidv7(),
      entityType: 'Receipt',
      entityId: receipt.id,
      operation: 'VOID_RECEIPT',
      baseVersion: receipt.version,
      payloadJson: JSON.stringify({ voidReason: voidReason.trim() }),
      status: 'PENDING',
      retryCount: 0,
      nextRetryAtUtc: null,
      errorCode: null,
      errorMessage: null,
      createdAtUtc: now,
      updatedAtUtc: now,
    });
  });
}
