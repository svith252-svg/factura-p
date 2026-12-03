import { and, desc, eq, isNull, like, or } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';

import { db } from '@/database/client';
import { getBusinessProfile } from '@/database/repositories/settingsRepository';
import {
  clients,
  quoteConditions,
  quoteDimensions,
  quoteItems,
  quotePaymentSchedules,
  quotes,
  syncOutbox,
} from '@/database/schema';
import { getCurrencyDecimals } from '@/domain/currency';
import type { TaxAffectation, TaxMode } from '@/domain/schemas/masters';
import {
  calculateQuoteFinancials,
  type DiscountType,
  type RoundingMode,
} from '@/services/calculator/financial';

export type QuoteRow = typeof quotes.$inferSelect;
export type QuoteDimensionRow = typeof quoteDimensions.$inferSelect;
export type QuoteItemRow = typeof quoteItems.$inferSelect;
export type QuoteConditionRow = typeof quoteConditions.$inferSelect;
export type QuotePaymentScheduleRow = typeof quotePaymentSchedules.$inferSelect;

export interface FullQuote {
  quote: QuoteRow;
  dimensions: QuoteDimensionRow[];
  items: QuoteItemRow[];
  conditions: QuoteConditionRow[];
  paymentSchedules: QuotePaymentScheduleRow[];
}

export interface QuoteDraftInput {
  id?: string;
  localCode?: string;
  clientId: string;
  templateId?: string | null;
  projectName: string;
  projectAddress?: string | null;
  currencyIso: string;
  taxMode: TaxMode;
  taxRateBps: number;
  globalDiscountType: DiscountType;
  globalDiscountBps: number;
  globalDiscountFixedMinor: number;
  issuedAtUtc: string;
  validityDays: number;
  notes?: string | null;
  isDemo?: boolean;
  dimensions: Array<{
    id?: string;
    key: string;
    label: string;
    unit: string;
    isDerived: boolean;
    isManualOverride: boolean;
    formula?: string | null;
    value: number;
    displayOrder: number;
  }>;
  items: Array<{
    id?: string;
    templateItemId?: string | null;
    productId?: string | null;
    name: string;
    conceptType: string;
    inclusionRule: string;
    unit: string;
    formulaUsed?: string | null;
    baseQuantity: number;
    applyWaste: boolean;
    wasteBps: number;
    roundingMode: RoundingMode;
    commercialStep?: number | null;
    roundingDecimals?: number | null;
    catalogPurchasePriceMinor: number;
    originalUnitPriceMinor: number;
    appliedUnitPriceMinor: number;
    lineDiscountType: DiscountType;
    lineDiscountBps: number;
    lineDiscountFixedMinor: number;
    taxAffectation: TaxAffectation;
    isIncluded: boolean;
    exclusionReason?: string | null;
    isManual: boolean;
    isQuantityManual: boolean;
    isEligibleForGlobalDiscount: boolean;
    displayOrder: number;
  }>;
  conditions: Array<{
    id?: string;
    title: string;
    body: string;
    displayOrder: number;
  }>;
  paymentSchedules: Array<{
    id?: string;
    installmentNumber: number;
    title: string;
    percentageBps: number;
    dueAmountMinor: number;
    dueDateUtc: string;
  }>;
}

export async function listQuotes(
  companyId: string,
  search?: string,
  statusFilter?: string
): Promise<Array<QuoteRow & { clientName: string }>> {
  const term = search?.trim();
  const conditionsList = [eq(quotes.companyId, companyId), isNull(quotes.deletedAtUtc)];
  if (statusFilter && statusFilter !== 'TODOS') {
    conditionsList.push(eq(quotes.status, statusFilter));
  }
  if (term && term.length > 0) {
    conditionsList.push(
      or(like(quotes.projectName, `%${term}%`), like(quotes.localCode, `%${term}%`), like(quotes.quoteNumber, `%${term}%`))!
    );
  }

  const [quoteRows, clientRows] = await Promise.all([
    db.select().from(quotes).where(and(...conditionsList)).orderBy(desc(quotes.updatedAtUtc)),
    db.select({ id: clients.id, name: clients.name }).from(clients).where(eq(clients.companyId, companyId)),
  ]);

  const clientMap = new Map(clientRows.map((c) => [c.id, c.name]));
  return quoteRows.map((q) => ({ ...q, clientName: clientMap.get(q.clientId) ?? 'Cliente' }));
}

export async function getFullQuote(quoteId: string): Promise<FullQuote | null> {
  const rows = await db.select().from(quotes).where(eq(quotes.id, quoteId));
  const quote = rows[0];
  if (!quote) return null;

  const [dimensions, items, conditions, paymentSchedules] = await Promise.all([
    db.select().from(quoteDimensions).where(eq(quoteDimensions.quoteId, quoteId)),
    db.select().from(quoteItems).where(eq(quoteItems.quoteId, quoteId)),
    db.select().from(quoteConditions).where(eq(quoteConditions.quoteId, quoteId)),
    db
      .select()
      .from(quotePaymentSchedules)
      .where(and(eq(quotePaymentSchedules.quoteId, quoteId), isNull(quotePaymentSchedules.deletedAtUtc))),
  ]);

  return {
    quote,
    dimensions: dimensions.sort((a, b) => a.displayOrder - b.displayOrder),
    items: items.sort((a, b) => a.displayOrder - b.displayOrder),
    conditions: conditions.sort((a, b) => a.displayOrder - b.displayOrder),
    paymentSchedules: paymentSchedules.sort((a, b) => a.installmentNumber - b.installmentNumber),
  };
}

export async function saveOrEmitQuoteOffline(
  companyId: string,
  userId: string,
  input: QuoteDraftInput,
  options: { emitNow: boolean; existing?: QuoteRow; enqueueOutbox?: boolean }
): Promise<string> {
  const now = new Date().toISOString();
  const id = options.existing?.id ?? input.id ?? uuidv7();
  const localCode =
    options.existing?.localCode ?? input.localCode ?? `PEND-COT-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`;

  const itemIds = input.items.map((i) => i.id || uuidv7());
  const calc = calculateQuoteFinancials({
    lines: input.items.map((item, idx) => ({
      id: itemIds[idx]!,
      baseQuantity: item.baseQuantity,
      applyWaste: item.applyWaste,
      wasteBps: item.wasteBps,
      roundingMode: item.roundingMode,
      commercialStep: item.commercialStep,
      roundingDecimals: item.roundingDecimals,
      unitPriceMinor: item.appliedUnitPriceMinor,
      lineDiscountType: item.lineDiscountType,
      lineDiscountBps: item.lineDiscountBps,
      lineDiscountFixedMinor: item.lineDiscountFixedMinor,
      taxAffectation: item.taxAffectation,
      isIncluded: item.isIncluded,
      isEligibleForGlobalDiscount: item.isEligibleForGlobalDiscount,
    })),
    globalDiscountType: input.globalDiscountType,
    globalDiscountBps: input.globalDiscountBps,
    globalDiscountFixedMinor: input.globalDiscountFixedMinor,
    taxMode: input.taxMode,
    taxRateBps: input.taxRateBps,
  });

  if (input.paymentSchedules.length > 0) {
    const sum = input.paymentSchedules.reduce((acc, s) => acc + s.dueAmountMinor, 0);
    if (sum !== calc.totalFinalMinor) {
      throw new Error(`La suma de cuotas (${sum}) debe coincidir con el total final (${calc.totalFinalMinor}).`);
    }
  }

  const validUntilUtc = new Date(Date.parse(input.issuedAtUtc) + input.validityDays * 86_400_000).toISOString();
  const currencyDecimals = getCurrencyDecimals(input.currencyIso);

  const normalizedDims = input.dimensions.map((d, idx) => ({
    id: d.id || uuidv7(),
    key: d.key,
    label: d.label,
    unit: d.unit,
    isDerived: d.isDerived,
    isManualOverride: d.isManualOverride,
    formula: d.formula ?? null,
    value: d.value,
    displayOrder: d.displayOrder ?? idx + 1,
  }));

  const normalizedItems = input.items.map((item, idx) => {
    const out = calc.lines[idx]!;
    return {
      id: itemIds[idx]!,
      templateItemId: item.templateItemId ?? null,
      productId: item.productId ?? null,
      name: item.name.trim(),
      conceptType: item.conceptType,
      inclusionRule: item.inclusionRule,
      unit: item.unit.trim(),
      formulaUsed: item.formulaUsed ?? null,
      baseQuantity: out.baseQuantity,
      applyWaste: item.applyWaste,
      wasteBps: item.wasteBps,
      quantityWithWaste: out.quantityWithWaste,
      roundingMode: item.roundingMode,
      commercialStep: item.commercialStep ?? null,
      roundingDecimals: item.roundingDecimals ?? null,
      finalQuantity: out.finalQuantity,
      catalogPurchasePriceMinor: item.catalogPurchasePriceMinor,
      originalUnitPriceMinor: item.originalUnitPriceMinor,
      appliedUnitPriceMinor: item.appliedUnitPriceMinor,
      lineDiscountType: item.lineDiscountType,
      lineDiscountBps: item.lineDiscountBps,
      lineDiscountMinor: out.lineDiscountMinor,
      lineGrossMinor: out.lineGrossMinor,
      lineNetMinor: out.lineNetMinor,
      taxAffectation: item.taxAffectation,
      isIncluded: item.isIncluded,
      exclusionReason: item.exclusionReason ?? null,
      isManual: item.isManual,
      isQuantityManual: item.isQuantityManual,
      isEligibleForGlobalDiscount: item.isEligibleForGlobalDiscount,
      displayOrder: item.displayOrder ?? idx + 1,
    };
  });

  const normalizedConds = input.conditions.map((c, idx) => ({
    id: c.id || uuidv7(),
    title: c.title.trim(),
    body: c.body.trim(),
    displayOrder: c.displayOrder ?? idx + 1,
  }));

  const normalizedSchedules = input.paymentSchedules.map((p) => ({
    id: p.id || uuidv7(),
    installmentNumber: p.installmentNumber,
    title: p.title.trim(),
    percentageBps: p.percentageBps,
    dueAmountMinor: p.dueAmountMinor,
    dueDateUtc: p.dueDateUtc,
  }));

  let snapshotJson: string | null = options.existing?.snapshotJson ?? null;
  if (options.emitNow) {
    const [profile, clientRows] = await Promise.all([
      getBusinessProfile(companyId),
      db.select().from(clients).where(eq(clients.id, input.clientId)),
    ]);
    const client = clientRows[0];
    snapshotJson = JSON.stringify({
      schemaVersion: '1.0.0',
      capturedAtUtc: now,
      quoteMeta: {
        id,
        localCode,
        quoteNumber: options.existing?.quoteNumber ?? null,
        projectName: input.projectName.trim(),
        projectAddress: input.projectAddress?.trim() || null,
        issuedAtUtc: input.issuedAtUtc,
        validUntilUtc,
        validityDays: input.validityDays,
        notes: input.notes?.trim() || null,
        isDemo: Boolean(input.isDemo),
      },
      issuerProfile: profile
        ? {
            tradeName: profile.tradeName,
            legalName: profile.legalName,
            taxIdLabel: profile.taxIdLabel,
            taxIdNumber: profile.taxIdNumber,
            logoUrl: profile.logoUrl,
            signatureUrl: profile.signatureUrl,
            phone: profile.phone,
            whatsApp: profile.whatsApp,
            email: profile.email,
            address: profile.address,
            website: profile.website,
            managerName: profile.managerName,
            managerTitle: profile.managerTitle,
            brandPrimaryHex: profile.brandPrimaryHex,
            pdfPreferencesJson: profile.pdfPreferencesJson,
          }
        : null,
      client: client
        ? {
            id: client.id,
            documentType: client.documentType,
            documentNumber: client.documentNumber,
            name: client.name,
            phone: client.phone,
            email: client.email,
            address: client.address,
          }
        : null,
      dimensions: normalizedDims.map((d) => ({ key: d.key, label: d.label, unit: d.unit, value: d.value })),
      currencyConfig: { currencyIso: input.currencyIso, currencyDecimals },
      taxConfig: { taxMode: input.taxMode, taxRateBps: input.taxRateBps },
      items: normalizedItems.map((i) => ({
        id: i.id,
        name: i.name,
        type: i.conceptType,
        unit: i.unit,
        isIncluded: i.isIncluded,
        isManual: i.isManual,
        isQuantityManual: i.isQuantityManual,
        formulaUsed: i.formulaUsed,
        baseQty: i.baseQuantity,
        wastePercent: i.wasteBps / 100,
        finalQty: i.finalQuantity,
        catalogPurchasePriceMinor: i.catalogPurchasePriceMinor,
        originalUnitPriceMinor: i.originalUnitPriceMinor,
        appliedUnitPriceMinor: i.appliedUnitPriceMinor,
        lineGrossMinor: i.lineGrossMinor,
        lineDiscountMinor: i.lineDiscountMinor,
        lineNetMinor: i.lineNetMinor,
        taxAffectation: i.taxAffectation,
      })),
      globalDiscount: {
        globalDiscountType: input.globalDiscountType,
        globalDiscountBps: input.globalDiscountBps,
        globalDiscountMinor: calc.globalDiscountMinor,
      },
      totals: {
        subtotalMinor: calc.eligibleSubtotalMinor,
        lineDiscountTotalMinor: calc.lineDiscountTotalMinor,
        globalDiscountMinor: calc.globalDiscountMinor,
        additionalChargesMinor: calc.nonEligibleChargesMinor,
        taxableBaseMinor: calc.taxableBaseMinor,
        taxAmountMinor: calc.taxAmountMinor,
        totalFinalMinor: calc.totalFinalMinor,
      },
      paymentSchedule: normalizedSchedules,
      conditions: normalizedConds.map((c) => ({ title: c.title, body: c.body })),
      demoDiscrepancyNotice: input.isDemo
        ? 'Total calculado real: S/ 13,407.00 — Diferencia de +S/ 200.00 respecto al total de referencia del documento (S/ 13,207.00) correspondiente al transporte.'
        : null,
    });
  }

  const enqueue = options.enqueueOutbox !== false;
  const status = options.emitNow ? 'EMITIDO' : 'BORRADOR';

  const syncPayload = {
    localCode,
    clientId: input.clientId,
    templateId: input.templateId ?? null,
    projectName: input.projectName.trim(),
    projectAddress: input.projectAddress?.trim() || null,
    currencyIso: input.currencyIso,
    taxMode: input.taxMode,
    taxRateBps: input.taxRateBps,
    globalDiscountType: input.globalDiscountType,
    globalDiscountBps: input.globalDiscountBps,
    globalDiscountFixedMinor: calc.globalDiscountMinor,
    issuedAtUtc: input.issuedAtUtc,
    validityDays: input.validityDays,
    notes: input.notes?.trim() || null,
    isDemo: Boolean(input.isDemo),
    dimensions: normalizedDims,
    items: normalizedItems.map((i, idx) => ({
      ...i,
      lineDiscountFixedMinor: input.items[idx]?.lineDiscountFixedMinor ?? i.lineDiscountMinor,
    })),
    conditions: normalizedConds,
    paymentSchedules: normalizedSchedules,
  };

  await db.transaction(async (tx) => {
    const headerValues = {
      localCode,
      clientId: input.clientId,
      templateId: input.templateId ?? null,
      projectName: input.projectName.trim(),
      projectAddress: input.projectAddress?.trim() || null,
      status,
      currencyIso: input.currencyIso,
      currencyDecimals,
      taxMode: input.taxMode,
      taxRateBps: input.taxRateBps,
      subtotalMinor: calc.eligibleSubtotalMinor,
      lineDiscountTotalMinor: calc.lineDiscountTotalMinor,
      globalDiscountType: input.globalDiscountType,
      globalDiscountBps: input.globalDiscountBps,
      globalDiscountMinor: calc.globalDiscountMinor,
      additionalChargesMinor: calc.nonEligibleChargesMinor,
      taxableBaseMinor: calc.taxableBaseMinor,
      taxAmountMinor: calc.taxAmountMinor,
      totalFinalMinor: calc.totalFinalMinor,
      issuedAtUtc: input.issuedAtUtc,
      validUntilUtc,
      validityDays: input.validityDays,
      notes: input.notes?.trim() || null,
      snapshotJson,
      isDemo: Boolean(input.isDemo),
      updatedAtUtc: now,
      syncStatus: enqueue ? 'pending' : 'synced',
    };

    if (options.existing) {
      await tx.update(quotes).set(headerValues).where(eq(quotes.id, id));
      await tx.delete(quoteDimensions).where(eq(quoteDimensions.quoteId, id));
      await tx.delete(quoteItems).where(eq(quoteItems.quoteId, id));
      await tx.delete(quoteConditions).where(eq(quoteConditions.quoteId, id));
      await tx.delete(quotePaymentSchedules).where(eq(quotePaymentSchedules.quoteId, id));
    } else {
      await tx.insert(quotes).values({
        id,
        companyId,
        version: 1,
        createdAtUtc: now,
        deletedAtUtc: null,
        quoteNumber: null,
        createdByUserId: userId,
        ...headerValues,
      });
    }

    if (normalizedDims.length > 0) {
      await tx.insert(quoteDimensions).values(normalizedDims.map((d) => ({ ...d, quoteId: id })));
    }
    if (normalizedItems.length > 0) {
      await tx.insert(quoteItems).values(normalizedItems.map((i) => ({ ...i, quoteId: id })));
    }
    if (normalizedConds.length > 0) {
      await tx.insert(quoteConditions).values(normalizedConds.map((c) => ({ ...c, quoteId: id })));
    }
    if (normalizedSchedules.length > 0) {
      await tx.insert(quotePaymentSchedules).values(
        normalizedSchedules.map((p) => ({
          ...p,
          companyId,
          version: 1,
          createdAtUtc: now,
          updatedAtUtc: now,
          deletedAtUtc: null,
          syncStatus: enqueue ? 'pending' : 'synced',
          quoteId: id,
          paidAmountMinor: 0,
          status: 'PENDIENTE',
        }))
      );
    }

    if (enqueue) {
      await tx.insert(syncOutbox).values({
        idempotencyKey: uuidv7(),
        entityType: 'Quote',
        entityId: id,
        operation: options.emitNow ? 'EMIT_QUOTE' : 'UPSERT',
        baseVersion: options.existing?.version ?? 0,
        payloadJson: JSON.stringify(syncPayload),
        status: 'PENDING',
        retryCount: 0,
        nextRetryAtUtc: null,
        errorCode: null,
        errorMessage: null,
        createdAtUtc: now,
        updatedAtUtc: now,
      });
    }
  });

  return id;
}

export async function changeQuoteStatusOffline(quote: QuoteRow, newStatus: string): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction(async (tx) => {
    await tx
      .update(quotes)
      .set({ status: newStatus, updatedAtUtc: now, syncStatus: 'pending' })
      .where(eq(quotes.id, quote.id));

    await tx.insert(syncOutbox).values({
      idempotencyKey: uuidv7(),
      entityType: 'Quote',
      entityId: quote.id,
      operation: 'SET_QUOTE_STATUS',
      baseVersion: quote.version,
      payloadJson: JSON.stringify({ status: newStatus }),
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

export async function duplicateQuoteOffline(companyId: string, userId: string, sourceId: string): Promise<string> {
  const full = await getFullQuote(sourceId);
  if (!full) throw new Error('No se encontró el presupuesto a duplicar.');

  return saveOrEmitQuoteOffline(
    companyId,
    userId,
    {
      clientId: full.quote.clientId,
      templateId: full.quote.templateId,
      projectName: `${full.quote.projectName} (Copia)`,
      projectAddress: full.quote.projectAddress,
      currencyIso: full.quote.currencyIso,
      taxMode: full.quote.taxMode as TaxMode,
      taxRateBps: full.quote.taxRateBps,
      globalDiscountType: full.quote.globalDiscountType as DiscountType,
      globalDiscountBps: full.quote.globalDiscountBps,
      globalDiscountFixedMinor: full.quote.globalDiscountMinor,
      issuedAtUtc: new Date().toISOString(),
      validityDays: full.quote.validityDays,
      notes: full.quote.notes,
      isDemo: false,
      dimensions: full.dimensions,
      items: full.items.map((i) => ({
        templateItemId: i.templateItemId,
        productId: i.productId,
        name: i.name,
        conceptType: i.conceptType,
        inclusionRule: i.inclusionRule,
        unit: i.unit,
        formulaUsed: i.formulaUsed,
        baseQuantity: i.baseQuantity,
        applyWaste: i.applyWaste,
        wasteBps: i.wasteBps,
        roundingMode: i.roundingMode as RoundingMode,
        commercialStep: i.commercialStep,
        roundingDecimals: i.roundingDecimals,
        catalogPurchasePriceMinor: i.catalogPurchasePriceMinor,
        originalUnitPriceMinor: i.originalUnitPriceMinor,
        appliedUnitPriceMinor: i.appliedUnitPriceMinor,
        lineDiscountType: i.lineDiscountType as DiscountType,
        lineDiscountBps: i.lineDiscountBps,
        lineDiscountFixedMinor: i.lineDiscountMinor,
        taxAffectation: i.taxAffectation as TaxAffectation,
        isIncluded: i.isIncluded,
        exclusionReason: i.exclusionReason,
        isManual: i.isManual,
        isQuantityManual: i.isQuantityManual,
        isEligibleForGlobalDiscount: i.isEligibleForGlobalDiscount,
        displayOrder: i.displayOrder,
      })),
      conditions: full.conditions,
      paymentSchedules: full.paymentSchedules,
    },
    { emitNow: false }
  );
}
