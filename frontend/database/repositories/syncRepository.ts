import { and, asc, desc, eq, ne } from 'drizzle-orm';

import { db } from '@/database/client';
import {
  appSettings,
  businessProfiles,
  cashCategories,
  cashMovements,
  cashSessions,
  categories,
  clients,
  commercialConditions,
  documentSeries,
  financialAccounts,
  products,
  quoteConditions,
  quoteDimensions,
  quoteItems,
  quotePaymentSchedules,
  quotes,
  receiptItems,
  receiptPayments,
  receipts,
  serviceTemplates,
  syncMediaQueue,
  syncOutbox,
  syncState,
  templateConditions,
  templateItemDependencies,
  templateItems,
  templateVariables,
} from '@/database/schema';

export type SyncOutboxRow = typeof syncOutbox.$inferSelect;
export type SyncMediaRow = typeof syncMediaQueue.$inferSelect;

export interface SyncCounts {
  pendingOutbox: number;
  failedOutbox: number;
  conflictOutbox: number;
  pendingMedia: number;
  failedMedia: number;
}

export async function getSyncCounts(): Promise<SyncCounts> {
  const outboxRows = await db.select({ status: syncOutbox.status }).from(syncOutbox);
  const mediaRows = await db.select({ status: syncMediaQueue.status }).from(syncMediaQueue);

  let pendingOutbox = 0;
  let failedOutbox = 0;
  let conflictOutbox = 0;
  for (const r of outboxRows) {
    if (r.status === 'PENDING') pendingOutbox++;
    else if (r.status === 'FAILED') failedOutbox++;
    else if (r.status === 'CONFLICT') conflictOutbox++;
  }

  let pendingMedia = 0;
  let failedMedia = 0;
  for (const m of mediaRows) {
    if (m.status === 'PENDING') pendingMedia++;
    else if (m.status === 'FAILED') failedMedia++;
  }

  return { pendingOutbox, failedOutbox, conflictOutbox, pendingMedia, failedMedia };
}

export async function listPendingMedia(): Promise<SyncMediaRow[]> {
  return db
    .select()
    .from(syncMediaQueue)
    .where(eq(syncMediaQueue.status, 'PENDING'))
    .orderBy(asc(syncMediaQueue.createdAtUtc));
}

export async function listOutboxEntries(): Promise<SyncOutboxRow[]> {
  return db.select().from(syncOutbox).orderBy(desc(syncOutbox.createdAtUtc));
}

export async function listMediaEntries(): Promise<SyncMediaRow[]> {
  return db.select().from(syncMediaQueue).orderBy(desc(syncMediaQueue.createdAtUtc));
}

export async function listReadyOutbox(nowIso: string, limit = 50): Promise<SyncOutboxRow[]> {
  const rows = await db
    .select()
    .from(syncOutbox)
    .where(eq(syncOutbox.status, 'PENDING'))
    .orderBy(asc(syncOutbox.createdAtUtc))
    .limit(limit * 2);

  return rows.filter((r) => !r.nextRetryAtUtc || r.nextRetryAtUtc <= nowIso).slice(0, limit);
}

export async function markMediaUploaded(
  mediaId: string,
  entityType: string,
  entityId: string,
  fieldName: string,
  remoteUrl: string,
  nowIso: string
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(syncMediaQueue)
      .set({ status: 'UPLOADED', remoteUrl, errorMessage: null, updatedAtUtc: nowIso })
      .where(eq(syncMediaQueue.id, mediaId));

    if (entityType === 'BusinessProfile') {
      const patch = fieldName === 'signatureUrl' ? { signatureUrl: remoteUrl } : { logoUrl: remoteUrl };
      await tx.update(businessProfiles).set(patch).where(eq(businessProfiles.id, entityId));
    } else if (entityType === 'CashMovement') {
      await tx.update(cashMovements).set({ attachmentUrl: remoteUrl }).where(eq(cashMovements.id, entityId));
    }

    const pendingOps = await tx
      .select()
      .from(syncOutbox)
      .where(and(eq(syncOutbox.entityType, entityType), eq(syncOutbox.entityId, entityId), eq(syncOutbox.status, 'PENDING')));

    for (const op of pendingOps) {
      const payload = JSON.parse(op.payloadJson) as Record<string, unknown>;
      payload[fieldName] = remoteUrl;
      await tx
        .update(syncOutbox)
        .set({ payloadJson: JSON.stringify(payload), updatedAtUtc: nowIso })
        .where(eq(syncOutbox.idempotencyKey, op.idempotencyKey));
    }
  });
}

export async function markMediaFailed(mediaId: string, retryCount: number, errorMessage: string, nowIso: string): Promise<void> {
  await db
    .update(syncMediaQueue)
    .set({ status: 'FAILED', retryCount, errorMessage, updatedAtUtc: nowIso })
    .where(eq(syncMediaQueue.id, mediaId));
}

export interface SyncReconciliationPayload {
  quoteNumber?: string | null;
  seriesCode?: string | null;
  correlative?: number | null;
  fullNumber?: string | null;
  hashCode?: string | null;
  qrPayload?: string | null;
  taxStatus?: string | null;
  snapshotJson?: string | null;
}

export async function markOutboxDone(
  idempotencyKey: string,
  entityType: string,
  entityId: string,
  serverVersion: number,
  nowIso: string,
  reconciliation?: SyncReconciliationPayload | null
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(syncOutbox)
      .set({ status: 'DONE', errorCode: null, errorMessage: null, updatedAtUtc: nowIso })
      .where(eq(syncOutbox.idempotencyKey, idempotencyKey));

    if (entityType === 'Quote' && reconciliation?.quoteNumber) {
      await tx
        .update(quotes)
        .set({
          quoteNumber: reconciliation.quoteNumber,
          snapshotJson: reconciliation.snapshotJson ?? undefined,
          status: 'EMITIDO',
          updatedAtUtc: nowIso,
        })
        .where(eq(quotes.id, entityId));
    } else if (entityType === 'Receipt' && reconciliation?.fullNumber) {
      await tx
        .update(receipts)
        .set({
          seriesCode: reconciliation.seriesCode ?? undefined,
          correlative: reconciliation.correlative ?? undefined,
          fullNumber: reconciliation.fullNumber,
          hashCode: reconciliation.hashCode ?? undefined,
          qrPayload: reconciliation.qrPayload ?? undefined,
          taxStatus: reconciliation.taxStatus ?? 'ACEPTADO_DEMO',
          snapshotJson: reconciliation.snapshotJson ?? undefined,
          status: 'EMITIDO',
          updatedAtUtc: nowIso,
        })
        .where(eq(receipts.id, entityId));
    }

    // Solo marcar synced si no hay otra operacion pendiente posterior para la misma entidad.
    const remaining = await tx
      .select({ idempotencyKey: syncOutbox.idempotencyKey })
      .from(syncOutbox)
      .where(
        and(
          eq(syncOutbox.entityType, entityType),
          eq(syncOutbox.entityId, entityId),
          eq(syncOutbox.status, 'PENDING'),
          ne(syncOutbox.idempotencyKey, idempotencyKey)
        )
      );

    if (remaining.length > 0) return;

    const patch = serverVersion > 0 ? { syncStatus: 'synced', version: serverVersion } : { syncStatus: 'synced' };
    switch (entityType) {
      case 'BusinessProfile':
        await tx.update(businessProfiles).set(patch).where(eq(businessProfiles.id, entityId));
        break;
      case 'CommercialCondition':
        await tx.update(commercialConditions).set(patch).where(eq(commercialConditions.id, entityId));
        break;
      case 'Category':
        await tx.update(categories).set(patch).where(eq(categories.id, entityId));
        break;
      case 'Product':
        await tx.update(products).set(patch).where(eq(products.id, entityId));
        break;
      case 'Client':
        await tx.update(clients).set(patch).where(eq(clients.id, entityId));
        break;
      case 'DocumentSeries':
        await tx.update(documentSeries).set(patch).where(eq(documentSeries.id, entityId));
        break;
      case 'ServiceTemplate':
        await tx.update(serviceTemplates).set(patch).where(eq(serviceTemplates.id, entityId));
        break;
      case 'Quote':
        await tx.update(quotes).set(patch).where(eq(quotes.id, entityId));
        break;
      case 'FinancialAccount':
        await tx.update(financialAccounts).set(patch).where(eq(financialAccounts.id, entityId));
        break;
      case 'CashCategory':
        await tx.update(cashCategories).set(patch).where(eq(cashCategories.id, entityId));
        break;
      case 'CashSession':
        await tx.update(cashSessions).set(patch).where(eq(cashSessions.id, entityId));
        break;
      case 'CashMovement':
        await tx.update(cashMovements).set(patch).where(eq(cashMovements.id, entityId));
        break;
      case 'Receipt':
        await tx.update(receipts).set(patch).where(eq(receipts.id, entityId));
        break;
    }
  });
}

export async function markOutboxTerminalError(
  idempotencyKey: string,
  entityType: string,
  entityId: string,
  status: 'CONFLICT' | 'FAILED',
  errorCode: string,
  errorMessage: string,
  nowIso: string
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(syncOutbox)
      .set({ status, errorCode, errorMessage, updatedAtUtc: nowIso })
      .where(eq(syncOutbox.idempotencyKey, idempotencyKey));

    const patch = { syncStatus: 'error' };
    switch (entityType) {
      case 'BusinessProfile':
        await tx.update(businessProfiles).set(patch).where(eq(businessProfiles.id, entityId));
        break;
      case 'CommercialCondition':
        await tx.update(commercialConditions).set(patch).where(eq(commercialConditions.id, entityId));
        break;
      case 'Category':
        await tx.update(categories).set(patch).where(eq(categories.id, entityId));
        break;
      case 'Product':
        await tx.update(products).set(patch).where(eq(products.id, entityId));
        break;
      case 'Client':
        await tx.update(clients).set(patch).where(eq(clients.id, entityId));
        break;
      case 'DocumentSeries':
        await tx.update(documentSeries).set(patch).where(eq(documentSeries.id, entityId));
        break;
      case 'ServiceTemplate':
        await tx.update(serviceTemplates).set(patch).where(eq(serviceTemplates.id, entityId));
        break;
      case 'Quote':
        await tx.update(quotes).set(patch).where(eq(quotes.id, entityId));
        break;
      case 'FinancialAccount':
        await tx.update(financialAccounts).set(patch).where(eq(financialAccounts.id, entityId));
        break;
      case 'CashCategory':
        await tx.update(cashCategories).set(patch).where(eq(cashCategories.id, entityId));
        break;
      case 'CashSession':
        await tx.update(cashSessions).set(patch).where(eq(cashSessions.id, entityId));
        break;
      case 'CashMovement':
        await tx.update(cashMovements).set(patch).where(eq(cashMovements.id, entityId));
        break;
      case 'Receipt':
        await tx.update(receipts).set(patch).where(eq(receipts.id, entityId));
        break;
    }
  });
}

export async function scheduleOutboxRetry(
  idempotencyKey: string,
  retryCount: number,
  nextRetryAtUtc: string,
  errorCode: string,
  errorMessage: string,
  nowIso: string
): Promise<void> {
  await db
    .update(syncOutbox)
    .set({
      retryCount,
      nextRetryAtUtc,
      errorCode,
      errorMessage,
      updatedAtUtc: nowIso,
    })
    .where(eq(syncOutbox.idempotencyKey, idempotencyKey));
}

export async function retryOutboxEntry(idempotencyKey: string, nowIso: string): Promise<void> {
  await db
    .update(syncOutbox)
    .set({
      status: 'PENDING',
      nextRetryAtUtc: null,
      errorCode: null,
      errorMessage: null,
      updatedAtUtc: nowIso,
    })
    .where(eq(syncOutbox.idempotencyKey, idempotencyKey));
}

export async function retryMediaEntry(mediaId: string, nowIso: string): Promise<void> {
  await db
    .update(syncMediaQueue)
    .set({ status: 'PENDING', errorMessage: null, updatedAtUtc: nowIso })
    .where(eq(syncMediaQueue.id, mediaId));
}

export async function getSyncStateValue(key: string): Promise<string | null> {
  const rows = await db.select().from(syncState).where(eq(syncState.key, key));
  return rows[0]?.value ?? null;
}

export async function setSyncStateValue(key: string, value: string, nowIso: string): Promise<void> {
  await db
    .insert(syncState)
    .values({ key, value, updatedAtUtc: nowIso })
    .onConflictDoUpdate({
      target: syncState.key,
      set: { value, updatedAtUtc: nowIso },
    });
}

export async function getAppSetting(key: string): Promise<string | null> {
  const rows = await db.select().from(appSettings).where(eq(appSettings.key, key));
  return rows[0]?.value ?? null;
}

export async function setAppSetting(key: string, value: string, nowIso: string): Promise<void> {
  await db
    .insert(appSettings)
    .values({ key, value, updatedAtUtc: nowIso })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value, updatedAtUtc: nowIso },
    });
}

export interface PullChangesPayload {
  businessProfiles: Array<typeof businessProfiles.$inferInsert & { id: string }>;
  commercialConditions: Array<typeof commercialConditions.$inferInsert & { id: string }>;
  categories: Array<typeof categories.$inferInsert & { id: string }>;
  products: Array<typeof products.$inferInsert & { id: string }>;
  clients: Array<typeof clients.$inferInsert & { id: string }>;
  documentSeries: Array<typeof documentSeries.$inferInsert & { id: string }>;
}

/**
 * Aplica un lote descargado desde /api/v1/sync/pull y guarda el nuevo cursor en una sola transaccion.
 */
export async function applyPullBatch(
  companyId: string,
  changes: {
    businessProfiles: Array<{
      id: string;
      tradeName: string;
      legalName: string;
      taxIdLabel: string;
      taxIdNumber: string;
      logoUrl: string | null;
      signatureUrl: string | null;
      phone: string | null;
      whatsApp: string | null;
      email: string | null;
      address: string | null;
      website: string | null;
      managerName: string | null;
      managerTitle: string | null;
      bankInfoJson: string | null;
      brandPrimaryHex: string;
      countryCode: string;
      currencyIso: string;
      currencyDecimals: number;
      taxMode: string;
      taxRateBps: number;
      boletaIdThresholdMinor: number;
      pdfPreferencesJson: string | null;
      ticketWidthMm: number;
      version: number;
      updatedAtUtc: string;
      deletedAtUtc: string | null;
    }>;
    commercialConditions: Array<{
      id: string;
      title: string;
      body: string;
      displayOrder: number;
      isDefault: boolean;
      isActive: boolean;
      version: number;
      updatedAtUtc: string;
      deletedAtUtc: string | null;
    }>;
    categories: Array<{
      id: string;
      name: string;
      description: string | null;
      isActive: boolean;
      version: number;
      updatedAtUtc: string;
      deletedAtUtc: string | null;
    }>;
    products: Array<{
      id: string;
      categoryId: string | null;
      code: string | null;
      name: string;
      description: string | null;
      unit: string;
      purchasePriceMinor: number;
      salePriceMinor: number;
      taxAffectation: string;
      defaultWasteBps: number;
      commercialYield: number | null;
      commercialStep: number | null;
      isActive: boolean;
      version: number;
      updatedAtUtc: string;
      deletedAtUtc: string | null;
    }>;
    clients: Array<{
      id: string;
      documentType: string;
      documentNumber: string | null;
      name: string;
      phone: string | null;
      email: string | null;
      address: string | null;
      notes: string | null;
      version: number;
      updatedAtUtc: string;
      deletedAtUtc: string | null;
    }>;
    documentSeries: Array<{
      id: string;
      documentType: string;
      seriesCode: string;
      lastCorrelative: number;
      isDefault: boolean;
      isElectronic: boolean;
      isActive: boolean;
      version: number;
      updatedAtUtc: string;
      deletedAtUtc: string | null;
    }>;
    serviceTemplates?: Array<{
      id: string;
      name: string;
      description: string | null;
      categoryName: string | null;
      isActive: boolean;
      isDemo: boolean;
      variables: Array<{
        id: string;
        key: string;
        label: string;
        unit: string;
        isDerived: boolean;
        formula: string | null;
        defaultValue: number;
        minValue: number | null;
        maxValue: number | null;
        displayOrder: number;
      }>;
      items: Array<{
        id: string;
        productId: string | null;
        name: string;
        conceptType: string;
        inclusionRule: string;
        unit: string;
        quantityFormula: string | null;
        defaultQuantity: number;
        applyWaste: boolean;
        wasteBps: number;
        roundingMode: string;
        commercialStep: number | null;
        roundingDecimals: number | null;
        defaultUnitPriceMinor: number;
        taxAffectation: string;
        isEligibleForGlobalDiscount: boolean;
        displayOrder: number;
      }>;
      dependencies: Array<{
        id: string;
        sourceItemId: string;
        dependentItemId: string;
        relationType: string;
        factorOrFormula: string | null;
        isMandatory: boolean;
        updatePolicy: string;
      }>;
      conditions: Array<{
        id: string;
        commercialConditionId: string | null;
        title: string;
        body: string;
        displayOrder: number;
      }>;
      version: number;
      updatedAtUtc: string;
      deletedAtUtc: string | null;
    }>;
    quotes?: Array<{
      id: string;
      localCode: string;
      quoteNumber: string | null;
      clientId: string;
      templateId: string | null;
      projectName: string;
      projectAddress: string | null;
      status: string;
      currencyIso: string;
      currencyDecimals: number;
      taxMode: string;
      taxRateBps: number;
      subtotalMinor: number;
      lineDiscountTotalMinor: number;
      globalDiscountType: string;
      globalDiscountBps: number;
      globalDiscountMinor: number;
      additionalChargesMinor: number;
      taxableBaseMinor: number;
      taxAmountMinor: number;
      totalFinalMinor: number;
      issuedAtUtc: string;
      validUntilUtc: string;
      validityDays: number;
      notes: string | null;
      snapshotJson: string | null;
      createdByUserId: string;
      isDemo: boolean;
      dimensions: Array<{
        id: string;
        key: string;
        label: string;
        unit: string;
        isDerived: boolean;
        isManualOverride: boolean;
        formula: string | null;
        value: number;
        displayOrder: number;
      }>;
      items: Array<{
        id: string;
        templateItemId: string | null;
        productId: string | null;
        name: string;
        conceptType: string;
        inclusionRule: string;
        unit: string;
        formulaUsed: string | null;
        baseQuantity: number;
        applyWaste: boolean;
        wasteBps: number;
        quantityWithWaste: number;
        roundingMode: string;
        commercialStep: number | null;
        roundingDecimals: number | null;
        finalQuantity: number;
        catalogPurchasePriceMinor: number;
        originalUnitPriceMinor: number;
        appliedUnitPriceMinor: number;
        lineDiscountType: string;
        lineDiscountBps: number;
        lineDiscountMinor: number;
        lineGrossMinor: number;
        lineNetMinor: number;
        taxAffectation: string;
        isIncluded: boolean;
        exclusionReason: string | null;
        isManual: boolean;
        isQuantityManual: boolean;
        isEligibleForGlobalDiscount: boolean;
        displayOrder: number;
      }>;
      conditions: Array<{
        id: string;
        title: string;
        body: string;
        displayOrder: number;
      }>;
      version: number;
      updatedAtUtc: string;
      deletedAtUtc: string | null;
    }>;
    quotePaymentSchedules?: Array<{
      id: string;
      quoteId: string;
      installmentNumber: number;
      title: string;
      percentageBps: number;
      dueAmountMinor: number;
      paidAmountMinor: number;
      dueDateUtc: string;
      status: string;
      version: number;
      updatedAtUtc: string;
      deletedAtUtc: string | null;
    }>;
    financialAccounts?: Array<{
      id: string;
      name: string;
      accountType: string;
      bankOrProviderName: string | null;
      accountNumberOrAlias: string | null;
      currencyIso: string;
      initialBalanceMinor: number;
      requiresCashSession: boolean;
      allowOverdraft: boolean;
      isActive: boolean;
      displayOrder: number;
      isDemo: boolean;
      version: number;
      updatedAtUtc: string;
      deletedAtUtc: string | null;
    }>;
    cashCategories?: Array<{
      id: string;
      name: string;
      movementType: string;
      isProjectCost: boolean;
      isSystem: boolean;
      isActive: boolean;
      version: number;
      updatedAtUtc: string;
      deletedAtUtc: string | null;
    }>;
    cashSessions?: Array<{
      id: string;
      financialAccountId: string;
      openedByUserId: string;
      closedByUserId: string | null;
      openedAtUtc: string;
      closedAtUtc: string | null;
      openingAmountMinor: number;
      openingVarianceMinor: number;
      openingDenominationsJson: string | null;
      expectedClosingAmountMinor: number;
      declaredClosingAmountMinor: number | null;
      discrepancyMinor: number | null;
      closingDenominationsJson: string | null;
      status: string;
      openingNotes: string | null;
      closingNotes: string | null;
      version: number;
      updatedAtUtc: string;
      deletedAtUtc: string | null;
    }>;
    cashMovements?: Array<{
      id: string;
      financialAccountId: string;
      cashSessionId: string | null;
      categoryId: string;
      movementType: string;
      paymentMethod: string;
      amountMinor: number;
      currencyIso: string;
      exchangeRate: number | null;
      appliedQuoteAmountMinor: number | null;
      occurredAtUtc: string;
      description: string;
      referenceNumber: string | null;
      quoteId: string | null;
      quotePaymentScheduleId: string | null;
      receiptId: string | null;
      clientId: string | null;
      supplierName: string | null;
      transferGroupId: string | null;
      reversalOfMovementId: string | null;
      reversalReason: string | null;
      status: string;
      attachmentUrl: string | null;
      createdByUserId: string;
      isDemo: boolean;
      version: number;
      updatedAtUtc: string;
      deletedAtUtc: string | null;
    }>;
    receipts?: Array<{
      id: string;
      documentSeriesId: string;
      documentType: string;
      seriesCode: string;
      correlative: number | null;
      fullNumber: string | null;
      localReceiptCode: string;
      quoteId: string | null;
      clientId: string | null;
      clientDocumentType: string;
      clientDocumentNumber: string | null;
      clientName: string;
      clientAddress: string | null;
      issuedAtUtc: string;
      dueDateUtc: string | null;
      currencyIso: string;
      currencyDecimals: number;
      taxMode: string;
      taxRateBps: number;
      taxableAmountMinor: number;
      exemptAmountMinor: number;
      unaffectedAmountMinor: number;
      discountTotalMinor: number;
      taxAmountMinor: number;
      totalAmountMinor: number;
      amountInWords: string;
      paymentCondition: string;
      status: string;
      referenceReceiptId: string | null;
      creditNoteReasonCode: string | null;
      creditNoteReasonDescription: string | null;
      voidReason: string | null;
      voidedAtUtc: string | null;
      taxStatus: string;
      hashCode: string | null;
      qrPayload: string | null;
      snapshotJson: string | null;
      issuedByUserId: string;
      isDemo: boolean;
      items: Array<{
        id: string;
        productId: string | null;
        quoteItemId: string | null;
        lineOrder: number;
        description: string;
        unit: string;
        quantity: number;
        unitPriceMinor: number;
        discountMinor: number;
        taxAffectation: string;
        taxAmountMinor: number;
        lineTotalMinor: number;
      }>;
      payments: Array<{
        id: string;
        financialAccountId: string;
        cashMovementId: string | null;
        paymentMethod: string;
        amountMinor: number;
        tenderedAmountMinor: number;
        changeAmountMinor: number;
        referenceNumber: string | null;
        paidAtUtc: string;
      }>;
      version: number;
      updatedAtUtc: string;
      deletedAtUtc: string | null;
    }>;
  },
  nextCursorUtc: string,
  nextCursorId: string | null,
  nowIso: string
): Promise<void> {
  await db.transaction(async (tx) => {
    for (const bp of changes.businessProfiles) {
      await tx
        .insert(businessProfiles)
        .values({
          ...bp,
          companyId,
          createdAtUtc: bp.updatedAtUtc,
          syncStatus: 'synced',
        })
        .onConflictDoUpdate({
          target: businessProfiles.id,
          set: { ...bp, companyId, syncStatus: 'synced' },
        });
    }

    for (const cc of changes.commercialConditions) {
      await tx
        .insert(commercialConditions)
        .values({ ...cc, companyId, createdAtUtc: cc.updatedAtUtc, syncStatus: 'synced' })
        .onConflictDoUpdate({
          target: commercialConditions.id,
          set: { ...cc, companyId, syncStatus: 'synced' },
        });
    }

    for (const cat of changes.categories) {
      await tx
        .insert(categories)
        .values({ ...cat, companyId, createdAtUtc: cat.updatedAtUtc, syncStatus: 'synced' })
        .onConflictDoUpdate({
          target: categories.id,
          set: { ...cat, companyId, syncStatus: 'synced' },
        });
    }

    for (const prod of changes.products) {
      await tx
        .insert(products)
        .values({ ...prod, companyId, createdAtUtc: prod.updatedAtUtc, syncStatus: 'synced' })
        .onConflictDoUpdate({
          target: products.id,
          set: { ...prod, companyId, syncStatus: 'synced' },
        });
    }

    for (const cli of changes.clients) {
      await tx
        .insert(clients)
        .values({ ...cli, companyId, createdAtUtc: cli.updatedAtUtc, syncStatus: 'synced' })
        .onConflictDoUpdate({
          target: clients.id,
          set: { ...cli, companyId, syncStatus: 'synced' },
        });
    }

    for (const ser of changes.documentSeries) {
      await tx
        .insert(documentSeries)
        .values({ ...ser, companyId, createdAtUtc: ser.updatedAtUtc, syncStatus: 'synced' })
        .onConflictDoUpdate({
          target: documentSeries.id,
          set: { ...ser, companyId, syncStatus: 'synced' },
        });
    }

    for (const tpl of changes.serviceTemplates ?? []) {
      await tx
        .insert(serviceTemplates)
        .values({
          id: tpl.id,
          companyId,
          version: tpl.version,
          createdAtUtc: tpl.updatedAtUtc,
          updatedAtUtc: tpl.updatedAtUtc,
          deletedAtUtc: tpl.deletedAtUtc,
          syncStatus: 'synced',
          name: tpl.name,
          description: tpl.description,
          categoryName: tpl.categoryName,
          isActive: tpl.isActive,
          isDemo: tpl.isDemo,
        })
        .onConflictDoUpdate({
          target: serviceTemplates.id,
          set: {
            version: tpl.version,
            updatedAtUtc: tpl.updatedAtUtc,
            deletedAtUtc: tpl.deletedAtUtc,
            syncStatus: 'synced',
            name: tpl.name,
            description: tpl.description,
            categoryName: tpl.categoryName,
            isActive: tpl.isActive,
            isDemo: tpl.isDemo,
          },
        });
      await tx.delete(templateItemDependencies).where(eq(templateItemDependencies.serviceTemplateId, tpl.id));
      await tx.delete(templateVariables).where(eq(templateVariables.serviceTemplateId, tpl.id));
      await tx.delete(templateItems).where(eq(templateItems.serviceTemplateId, tpl.id));
      await tx.delete(templateConditions).where(eq(templateConditions.serviceTemplateId, tpl.id));
      if (tpl.variables.length > 0) {
        await tx.insert(templateVariables).values(tpl.variables.map((v) => ({ ...v, serviceTemplateId: tpl.id })));
      }
      if (tpl.items.length > 0) {
        await tx.insert(templateItems).values(tpl.items.map((i) => ({ ...i, serviceTemplateId: tpl.id })));
      }
      if (tpl.dependencies.length > 0) {
        await tx.insert(templateItemDependencies).values(tpl.dependencies.map((d) => ({ ...d, serviceTemplateId: tpl.id })));
      }
      if (tpl.conditions.length > 0) {
        await tx.insert(templateConditions).values(tpl.conditions.map((c) => ({ ...c, serviceTemplateId: tpl.id })));
      }
    }

    for (const q of changes.quotes ?? []) {
      await tx
        .insert(quotes)
        .values({
          id: q.id,
          companyId,
          version: q.version,
          createdAtUtc: q.updatedAtUtc,
          updatedAtUtc: q.updatedAtUtc,
          deletedAtUtc: q.deletedAtUtc,
          syncStatus: 'synced',
          localCode: q.localCode,
          quoteNumber: q.quoteNumber,
          clientId: q.clientId,
          templateId: q.templateId,
          projectName: q.projectName,
          projectAddress: q.projectAddress,
          status: q.status,
          currencyIso: q.currencyIso,
          currencyDecimals: q.currencyDecimals,
          taxMode: q.taxMode,
          taxRateBps: q.taxRateBps,
          subtotalMinor: q.subtotalMinor,
          lineDiscountTotalMinor: q.lineDiscountTotalMinor,
          globalDiscountType: q.globalDiscountType,
          globalDiscountBps: q.globalDiscountBps,
          globalDiscountMinor: q.globalDiscountMinor,
          additionalChargesMinor: q.additionalChargesMinor,
          taxableBaseMinor: q.taxableBaseMinor,
          taxAmountMinor: q.taxAmountMinor,
          totalFinalMinor: q.totalFinalMinor,
          issuedAtUtc: q.issuedAtUtc,
          validUntilUtc: q.validUntilUtc,
          validityDays: q.validityDays,
          notes: q.notes,
          snapshotJson: q.snapshotJson,
          createdByUserId: q.createdByUserId,
          isDemo: q.isDemo,
        })
        .onConflictDoUpdate({
          target: quotes.id,
          set: {
            version: q.version,
            updatedAtUtc: q.updatedAtUtc,
            deletedAtUtc: q.deletedAtUtc,
            syncStatus: 'synced',
            quoteNumber: q.quoteNumber,
            status: q.status,
            subtotalMinor: q.subtotalMinor,
            lineDiscountTotalMinor: q.lineDiscountTotalMinor,
            globalDiscountMinor: q.globalDiscountMinor,
            additionalChargesMinor: q.additionalChargesMinor,
            taxableBaseMinor: q.taxableBaseMinor,
            taxAmountMinor: q.taxAmountMinor,
            totalFinalMinor: q.totalFinalMinor,
            snapshotJson: q.snapshotJson,
          },
        });
      await tx.delete(quoteDimensions).where(eq(quoteDimensions.quoteId, q.id));
      await tx.delete(quoteItems).where(eq(quoteItems.quoteId, q.id));
      await tx.delete(quoteConditions).where(eq(quoteConditions.quoteId, q.id));
      if (q.dimensions.length > 0) {
        await tx.insert(quoteDimensions).values(q.dimensions.map((d) => ({ ...d, quoteId: q.id })));
      }
      if (q.items.length > 0) {
        await tx.insert(quoteItems).values(q.items.map((i) => ({ ...i, quoteId: q.id })));
      }
      if (q.conditions.length > 0) {
        await tx.insert(quoteConditions).values(q.conditions.map((c) => ({ ...c, quoteId: q.id })));
      }
    }

    for (const qps of changes.quotePaymentSchedules ?? []) {
      await tx
        .insert(quotePaymentSchedules)
        .values({ ...qps, companyId, createdAtUtc: qps.updatedAtUtc, syncStatus: 'synced' })
        .onConflictDoUpdate({
          target: quotePaymentSchedules.id,
          set: { ...qps, companyId, syncStatus: 'synced' },
        });
    }

    for (const acc of changes.financialAccounts ?? []) {
      await tx
        .insert(financialAccounts)
        .values({
          id: acc.id,
          companyId,
          version: acc.version,
          createdAtUtc: acc.updatedAtUtc,
          updatedAtUtc: acc.updatedAtUtc,
          deletedAtUtc: acc.deletedAtUtc,
          syncStatus: 'synced',
          name: acc.name,
          accountType: acc.accountType,
          bankOrProviderName: acc.bankOrProviderName,
          accountNumberOrAlias: acc.accountNumberOrAlias,
          currencyIso: acc.currencyIso,
          initialBalanceMinor: acc.initialBalanceMinor,
          requiresCashSession: acc.requiresCashSession,
          allowOverdraft: acc.allowOverdraft,
          isActive: acc.isActive,
          displayOrder: acc.displayOrder,
          isDemo: acc.isDemo,
        })
        .onConflictDoUpdate({
          target: financialAccounts.id,
          set: {
            version: acc.version,
            updatedAtUtc: acc.updatedAtUtc,
            deletedAtUtc: acc.deletedAtUtc,
            syncStatus: 'synced',
            name: acc.name,
            accountType: acc.accountType,
            bankOrProviderName: acc.bankOrProviderName,
            accountNumberOrAlias: acc.accountNumberOrAlias,
            currencyIso: acc.currencyIso,
            initialBalanceMinor: acc.initialBalanceMinor,
            requiresCashSession: acc.requiresCashSession,
            allowOverdraft: acc.allowOverdraft,
            isActive: acc.isActive,
            displayOrder: acc.displayOrder,
            isDemo: acc.isDemo,
          },
        });
    }

    for (const cat of changes.cashCategories ?? []) {
      await tx
        .insert(cashCategories)
        .values({ ...cat, companyId, createdAtUtc: cat.updatedAtUtc, syncStatus: 'synced' })
        .onConflictDoUpdate({
          target: cashCategories.id,
          set: { ...cat, companyId, syncStatus: 'synced' },
        });
    }

    for (const ses of changes.cashSessions ?? []) {
      await tx
        .insert(cashSessions)
        .values({ ...ses, companyId, createdAtUtc: ses.updatedAtUtc, syncStatus: 'synced' })
        .onConflictDoUpdate({
          target: cashSessions.id,
          set: { ...ses, companyId, syncStatus: 'synced' },
        });
    }

    for (const mov of changes.cashMovements ?? []) {
      await tx
        .insert(cashMovements)
        .values({ ...mov, companyId, createdAtUtc: mov.updatedAtUtc, syncStatus: 'synced' })
        .onConflictDoUpdate({
          target: cashMovements.id,
          set: { ...mov, companyId, syncStatus: 'synced' },
        });
    }

    for (const rec of changes.receipts ?? []) {
      const recHeader = {
        documentSeriesId: rec.documentSeriesId,
        documentType: rec.documentType,
        seriesCode: rec.seriesCode,
        correlative: rec.correlative,
        fullNumber: rec.fullNumber,
        localReceiptCode: rec.localReceiptCode,
        quoteId: rec.quoteId,
        clientId: rec.clientId,
        clientDocumentType: rec.clientDocumentType,
        clientDocumentNumber: rec.clientDocumentNumber,
        clientName: rec.clientName,
        clientAddress: rec.clientAddress,
        issuedAtUtc: rec.issuedAtUtc,
        dueDateUtc: rec.dueDateUtc,
        currencyIso: rec.currencyIso,
        currencyDecimals: rec.currencyDecimals,
        taxMode: rec.taxMode,
        taxRateBps: rec.taxRateBps,
        taxableAmountMinor: rec.taxableAmountMinor,
        exemptAmountMinor: rec.exemptAmountMinor,
        unaffectedAmountMinor: rec.unaffectedAmountMinor,
        discountTotalMinor: rec.discountTotalMinor,
        taxAmountMinor: rec.taxAmountMinor,
        totalAmountMinor: rec.totalAmountMinor,
        amountInWords: rec.amountInWords,
        paymentCondition: rec.paymentCondition,
        status: rec.status,
        referenceReceiptId: rec.referenceReceiptId,
        creditNoteReasonCode: rec.creditNoteReasonCode,
        creditNoteReasonDescription: rec.creditNoteReasonDescription,
        voidReason: rec.voidReason,
        voidedAtUtc: rec.voidedAtUtc,
        taxStatus: rec.taxStatus,
        hashCode: rec.hashCode,
        qrPayload: rec.qrPayload,
        snapshotJson: rec.snapshotJson,
        issuedByUserId: rec.issuedByUserId,
        isDemo: rec.isDemo,
        version: rec.version,
        updatedAtUtc: rec.updatedAtUtc,
        deletedAtUtc: rec.deletedAtUtc,
      };
      await tx
        .insert(receipts)
        .values({
          id: rec.id,
          companyId,
          createdAtUtc: rec.updatedAtUtc,
          syncStatus: 'synced',
          ...recHeader,
        })
        .onConflictDoUpdate({
          target: receipts.id,
          set: { ...recHeader, companyId, syncStatus: 'synced' },
        });
      await tx.delete(receiptPayments).where(eq(receiptPayments.receiptId, rec.id));
      await tx.delete(receiptItems).where(eq(receiptItems.receiptId, rec.id));
      if (rec.items.length > 0) {
        await tx.insert(receiptItems).values(rec.items.map((it) => ({ ...it, receiptId: rec.id })));
      }
      if (rec.payments.length > 0) {
        await tx.insert(receiptPayments).values(rec.payments.map((p) => ({ ...p, receiptId: rec.id })));
      }
    }

    await tx
      .insert(syncState)
      .values({ key: 'pull_cursor_utc', value: nextCursorUtc, updatedAtUtc: nowIso })
      .onConflictDoUpdate({
        target: syncState.key,
        set: { value: nextCursorUtc, updatedAtUtc: nowIso },
      });

    await tx
      .insert(syncState)
      .values({ key: 'pull_cursor_id', value: nextCursorId ?? '', updatedAtUtc: nowIso })
      .onConflictDoUpdate({
        target: syncState.key,
        set: { value: nextCursorId ?? '', updatedAtUtc: nowIso },
      });
  });
}

export async function clearLocalBusinessData(): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(syncOutbox);
    await tx.delete(syncMediaQueue);
    await tx.delete(syncState);
    await tx.delete(appSettings);
    await tx.delete(receiptPayments);
    await tx.delete(receiptItems);
    await tx.delete(receipts);
    await tx.delete(cashMovements);
    await tx.delete(cashSessions);
    await tx.delete(cashCategories);
    await tx.delete(financialAccounts);
    await tx.delete(quotePaymentSchedules);
    await tx.delete(quoteConditions);
    await tx.delete(quoteItems);
    await tx.delete(quoteDimensions);
    await tx.delete(quotes);
    await tx.delete(templateConditions);
    await tx.delete(templateItemDependencies);
    await tx.delete(templateItems);
    await tx.delete(templateVariables);
    await tx.delete(serviceTemplates);
    await tx.delete(products);
    await tx.delete(categories);
    await tx.delete(clients);
    await tx.delete(commercialConditions);
    await tx.delete(documentSeries);
    await tx.delete(businessProfiles);
  });
}
