import { and, asc, desc, eq, isNull, or } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';

import { db } from '@/database/client';
import { getFullQuote } from '@/database/repositories/quotesRepository';
import {
  cashCategories,
  cashMovements,
  cashSessions,
  clients,
  financialAccounts,
  quotePaymentSchedules,
  quotes,
  receipts,
  syncMediaQueue,
  syncOutbox,
} from '@/database/schema';
import {
  calculateArqueo,
  calculateProjectProfitability,
  type ProjectProfitabilitySummary,
} from '@/services/cashflow/cashMath';

export type FinancialAccountRow = typeof financialAccounts.$inferSelect;
export type CashCategoryRow = typeof cashCategories.$inferSelect;
export type CashSessionRow = typeof cashSessions.$inferSelect;
export type CashMovementRow = typeof cashMovements.$inferSelect;

export interface AccountWithBalance extends FinancialAccountRow {
  currentBalanceMinor: number;
}

export function isInflowMovementType(type: string): boolean {
  return type === 'INGRESO' || type === 'TRANSFERENCIA_ENTRADA' || type === 'AJUSTE_SOBRANTE';
}

export async function listAccountsWithBalance(companyId: string): Promise<AccountWithBalance[]> {
  const [accounts, movs] = await Promise.all([
    db
      .select()
      .from(financialAccounts)
      .where(and(eq(financialAccounts.companyId, companyId), isNull(financialAccounts.deletedAtUtc)))
      .orderBy(asc(financialAccounts.displayOrder), asc(financialAccounts.name)),
    db
      .select({
        financialAccountId: cashMovements.financialAccountId,
        movementType: cashMovements.movementType,
        amountMinor: cashMovements.amountMinor,
      })
      .from(cashMovements)
      .where(and(eq(cashMovements.companyId, companyId), isNull(cashMovements.deletedAtUtc))),
  ]);

  const deltas = new Map<string, number>();
  for (const m of movs) {
    const prev = deltas.get(m.financialAccountId) ?? 0;
    deltas.set(m.financialAccountId, prev + (isInflowMovementType(m.movementType) ? m.amountMinor : -m.amountMinor));
  }

  return accounts.map((a) => ({
    ...a,
    currentBalanceMinor: a.initialBalanceMinor + (deltas.get(a.id) ?? 0),
  }));
}

export async function saveFinancialAccountOffline(
  companyId: string,
  input: {
    name: string;
    accountType: string;
    bankOrProviderName?: string | null;
    accountNumberOrAlias?: string | null;
    currencyIso: string;
    initialBalanceMinor: number;
    requiresCashSession: boolean;
    allowOverdraft: boolean;
    isActive: boolean;
    displayOrder: number;
    isDemo?: boolean;
  },
  existing?: FinancialAccountRow,
  enqueueOutbox = true
): Promise<string> {
  const now = new Date().toISOString();
  const id = existing?.id ?? uuidv7();
  const payload = {
    name: input.name.trim(),
    accountType: input.accountType,
    bankOrProviderName: input.bankOrProviderName?.trim() || null,
    accountNumberOrAlias: input.accountNumberOrAlias?.trim() || null,
    currencyIso: input.currencyIso,
    initialBalanceMinor: input.initialBalanceMinor,
    requiresCashSession: input.requiresCashSession,
    allowOverdraft: input.allowOverdraft,
    isActive: input.isActive,
    displayOrder: input.displayOrder,
    isDemo: Boolean(input.isDemo),
  };

  await db.transaction(async (tx) => {
    if (existing) {
      await tx
        .update(financialAccounts)
        .set({ ...payload, updatedAtUtc: now, syncStatus: enqueueOutbox ? 'pending' : 'synced' })
        .where(eq(financialAccounts.id, id));
    } else {
      await tx.insert(financialAccounts).values({
        id,
        companyId,
        version: 1,
        createdAtUtc: now,
        updatedAtUtc: now,
        deletedAtUtc: null,
        syncStatus: enqueueOutbox ? 'pending' : 'synced',
        ...payload,
      });
    }

    if (enqueueOutbox) {
      await tx.insert(syncOutbox).values({
        idempotencyKey: uuidv7(),
        entityType: 'FinancialAccount',
        entityId: id,
        operation: 'UPSERT',
        baseVersion: existing?.version ?? 0,
        payloadJson: JSON.stringify(payload),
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

export async function listCashCategories(companyId: string): Promise<CashCategoryRow[]> {
  return db
    .select()
    .from(cashCategories)
    .where(and(eq(cashCategories.companyId, companyId), isNull(cashCategories.deletedAtUtc)))
    .orderBy(asc(cashCategories.movementType), asc(cashCategories.name));
}

export async function saveCashCategoryOffline(
  companyId: string,
  input: {
    name: string;
    movementType: 'INGRESO' | 'EGRESO';
    isProjectCost: boolean;
    isActive: boolean;
  },
  existing?: CashCategoryRow
): Promise<string> {
  const now = new Date().toISOString();
  const id = existing?.id ?? uuidv7();
  const payload = {
    name: input.name.trim(),
    movementType: input.movementType,
    isProjectCost: input.isProjectCost,
    isActive: input.isActive,
  };

  await db.transaction(async (tx) => {
    if (existing) {
      await tx
        .update(cashCategories)
        .set({ ...payload, updatedAtUtc: now, syncStatus: 'pending' })
        .where(eq(cashCategories.id, id));
    } else {
      await tx.insert(cashCategories).values({
        id,
        companyId,
        version: 1,
        createdAtUtc: now,
        updatedAtUtc: now,
        deletedAtUtc: null,
        syncStatus: 'pending',
        isSystem: false,
        ...payload,
      });
    }

    await tx.insert(syncOutbox).values({
      idempotencyKey: uuidv7(),
      entityType: 'CashCategory',
      entityId: id,
      operation: 'UPSERT',
      baseVersion: existing?.version ?? 0,
      payloadJson: JSON.stringify(payload),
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

export async function getActiveCashSession(companyId: string, accountId?: string): Promise<CashSessionRow | null> {
  const rows = await db
    .select()
    .from(cashSessions)
    .where(
      and(
        eq(cashSessions.companyId, companyId),
        or(eq(cashSessions.status, 'ABIERTA'), eq(cashSessions.status, 'EN_ARQUEO')),
        isNull(cashSessions.deletedAtUtc)
      )
    )
    .orderBy(desc(cashSessions.openedAtUtc));

  const session = accountId ? rows.find((s) => s.financialAccountId === accountId) : rows[0];
  if (!session) return null;

  const movs = await db
    .select({ movementType: cashMovements.movementType, amountMinor: cashMovements.amountMinor })
    .from(cashMovements)
    .where(and(eq(cashMovements.cashSessionId, session.id), isNull(cashMovements.deletedAtUtc)));

  let inflows = 0;
  let outflows = 0;
  for (const m of movs) {
    if (isInflowMovementType(m.movementType)) inflows += m.amountMinor;
    else outflows += m.amountMinor;
  }

  return {
    ...session,
    expectedClosingAmountMinor: session.openingAmountMinor + inflows - outflows,
  };
}

export async function openCashSessionOffline(
  companyId: string,
  userId: string,
  input: {
    financialAccountId: string;
    openingAmountMinor: number;
    openingDenominationsJson?: string | null;
    openingNotes?: string | null;
    confirmOpeningVariance?: boolean;
  }
): Promise<string> {
  const existingOpen = await getActiveCashSession(companyId, input.financialAccountId);
  if (existingOpen) {
    throw new Error('Ya existe una sesión de caja abierta en esta cuenta.');
  }

  const now = new Date().toISOString();
  const id = uuidv7();
  const payload = {
    financialAccountId: input.financialAccountId,
    openingAmountMinor: input.openingAmountMinor,
    openingDenominationsJson: input.openingDenominationsJson ?? null,
    openingNotes: input.openingNotes?.trim() || null,
    confirmOpeningVariance: Boolean(input.confirmOpeningVariance),
  };

  await db.transaction(async (tx) => {
    await tx.insert(cashSessions).values({
      id,
      companyId,
      version: 1,
      createdAtUtc: now,
      updatedAtUtc: now,
      deletedAtUtc: null,
      syncStatus: 'pending',
      financialAccountId: input.financialAccountId,
      openedByUserId: userId,
      closedByUserId: null,
      openedAtUtc: now,
      closedAtUtc: null,
      openingAmountMinor: input.openingAmountMinor,
      openingVarianceMinor: 0,
      openingDenominationsJson: input.openingDenominationsJson ?? null,
      expectedClosingAmountMinor: input.openingAmountMinor,
      declaredClosingAmountMinor: null,
      discrepancyMinor: null,
      closingDenominationsJson: null,
      status: 'ABIERTA',
      openingNotes: payload.openingNotes,
      closingNotes: null,
    });

    await tx.insert(syncOutbox).values({
      idempotencyKey: uuidv7(),
      entityType: 'CashSession',
      entityId: id,
      operation: 'OPEN_CASH_SESSION',
      baseVersion: 0,
      payloadJson: JSON.stringify(payload),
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

export async function closeCashSessionOffline(
  session: CashSessionRow,
  userId: string,
  currencyIso: string,
  declaredClosingAmountMinor: number,
  closingDenominationsJson: string | null,
  closingNotes: string | null
): Promise<void> {
  const movs = await db
    .select({ movementType: cashMovements.movementType, amountMinor: cashMovements.amountMinor })
    .from(cashMovements)
    .where(and(eq(cashMovements.cashSessionId, session.id), isNull(cashMovements.deletedAtUtc)));

  let inflows = 0;
  let outflows = 0;
  for (const m of movs) {
    if (isInflowMovementType(m.movementType)) inflows += m.amountMinor;
    else outflows += m.amountMinor;
  }

  const arqueo = calculateArqueo(session.openingAmountMinor, inflows, outflows, declaredClosingAmountMinor, closingNotes);
  const now = new Date().toISOString();

  await db.transaction(async (tx) => {
    await tx
      .update(cashSessions)
      .set({
        status: 'CERRADA',
        closedByUserId: userId,
        closedAtUtc: now,
        expectedClosingAmountMinor: arqueo.expectedClosingAmountMinor,
        declaredClosingAmountMinor: arqueo.declaredClosingAmountMinor,
        discrepancyMinor: arqueo.discrepancyMinor,
        closingDenominationsJson,
        closingNotes: closingNotes?.trim() || null,
        updatedAtUtc: now,
        syncStatus: 'pending',
      })
      .where(eq(cashSessions.id, session.id));

    if (arqueo.discrepancyMinor !== 0) {
      const isOver = arqueo.discrepancyMinor > 0;
      const cats = await tx
        .select()
        .from(cashCategories)
        .where(and(eq(cashCategories.companyId, session.companyId), eq(cashCategories.movementType, isOver ? 'INGRESO' : 'EGRESO')));
      const catId = cats[0]?.id ?? '00000000-0000-0000-0000-000000000000';
      await tx.insert(cashMovements).values({
        id: uuidv7(),
        companyId: session.companyId,
        version: 1,
        createdAtUtc: now,
        updatedAtUtc: now,
        deletedAtUtc: null,
        syncStatus: 'synced',
        financialAccountId: session.financialAccountId,
        cashSessionId: session.id,
        categoryId: catId,
        movementType: isOver ? 'AJUSTE_SOBRANTE' : 'AJUSTE_FALTANTE',
        paymentMethod: 'EFECTIVO',
        amountMinor: Math.abs(arqueo.discrepancyMinor),
        currencyIso,
        exchangeRate: null,
        appliedQuoteAmountMinor: null,
        occurredAtUtc: now,
        description: `Ajuste de arqueo: ${closingNotes?.trim() ?? ''}`,
        referenceNumber: null,
        quoteId: null,
        quotePaymentScheduleId: null,
        receiptId: null,
        clientId: null,
        supplierName: null,
        transferGroupId: null,
        reversalOfMovementId: null,
        reversalReason: null,
        status: 'CONFIRMADO',
        attachmentUrl: null,
        createdByUserId: userId,
        isDemo: false,
      });
    }

    await tx.insert(syncOutbox).values({
      idempotencyKey: uuidv7(),
      entityType: 'CashSession',
      entityId: session.id,
      operation: 'CLOSE_CASH_SESSION',
      baseVersion: session.version,
      payloadJson: JSON.stringify({
        declaredClosingAmountMinor,
        closingDenominationsJson,
        closingNotes: closingNotes?.trim() || null,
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
}

export async function listCashMovements(companyId: string, accountId?: string, quoteId?: string): Promise<CashMovementRow[]> {
  const filters = [eq(cashMovements.companyId, companyId), isNull(cashMovements.deletedAtUtc)];
  if (accountId) filters.push(eq(cashMovements.financialAccountId, accountId));
  if (quoteId) filters.push(eq(cashMovements.quoteId, quoteId));
  return db
    .select()
    .from(cashMovements)
    .where(and(...filters))
    .orderBy(desc(cashMovements.occurredAtUtc));
}

export async function createCashMovementOffline(
  companyId: string,
  userId: string,
  input: {
    financialAccountId: string;
    cashSessionId?: string | null;
    categoryId: string;
    movementType: 'INGRESO' | 'EGRESO';
    paymentMethod: string;
    amountMinor: number;
    currencyIso: string;
    exchangeRate?: number | null;
    appliedQuoteAmountMinor?: number | null;
    description: string;
    referenceNumber?: string | null;
    quoteId?: string | null;
    quotePaymentScheduleId?: string | null;
    clientId?: string | null;
    supplierName?: string | null;
    attachmentUri?: string | null;
    isDemo?: boolean;
  }
): Promise<string> {
  const now = new Date().toISOString();
  const id = uuidv7();
  const payload = {
    financialAccountId: input.financialAccountId,
    cashSessionId: input.cashSessionId ?? null,
    categoryId: input.categoryId,
    movementType: input.movementType,
    paymentMethod: input.paymentMethod,
    amountMinor: input.amountMinor,
    exchangeRate: input.exchangeRate ?? null,
    appliedQuoteAmountMinor: input.appliedQuoteAmountMinor ?? null,
    occurredAtUtc: now,
    description: input.description.trim(),
    referenceNumber: input.referenceNumber?.trim() || null,
    quoteId: input.quoteId ?? null,
    quotePaymentScheduleId: input.quotePaymentScheduleId ?? null,
    clientId: input.clientId ?? null,
    supplierName: input.supplierName?.trim() || null,
    attachmentUrl: input.attachmentUri ?? null,
    isDemo: Boolean(input.isDemo),
  };

  await db.transaction(async (tx) => {
    await tx.insert(cashMovements).values({
      id,
      companyId,
      version: 1,
      createdAtUtc: now,
      updatedAtUtc: now,
      deletedAtUtc: null,
      syncStatus: 'pending',
      financialAccountId: input.financialAccountId,
      cashSessionId: input.cashSessionId ?? null,
      categoryId: input.categoryId,
      movementType: input.movementType,
      paymentMethod: input.paymentMethod,
      amountMinor: input.amountMinor,
      currencyIso: input.currencyIso,
      exchangeRate: input.exchangeRate ?? null,
      appliedQuoteAmountMinor: input.appliedQuoteAmountMinor ?? null,
      occurredAtUtc: now,
      description: payload.description,
      referenceNumber: payload.referenceNumber,
      quoteId: input.quoteId ?? null,
      quotePaymentScheduleId: input.quotePaymentScheduleId ?? null,
      receiptId: null,
      clientId: input.clientId ?? null,
      supplierName: payload.supplierName,
      transferGroupId: null,
      reversalOfMovementId: null,
      reversalReason: null,
      status: 'CONFIRMADO',
      attachmentUrl: input.attachmentUri ?? null,
      createdByUserId: userId,
      isDemo: Boolean(input.isDemo),
    });

    if (input.attachmentUri && (input.attachmentUri.startsWith('file://') || input.attachmentUri.startsWith('content://'))) {
      await tx.insert(syncMediaQueue).values({
        id: uuidv7(),
        entityType: 'CashMovement',
        entityId: id,
        fieldName: 'attachmentUrl',
        folder: 'vouchers',
        localUri: input.attachmentUri,
        remoteUrl: null,
        status: 'PENDING',
        retryCount: 0,
        errorMessage: null,
        createdAtUtc: now,
        updatedAtUtc: now,
      });
    }

    await tx.insert(syncOutbox).values({
      idempotencyKey: uuidv7(),
      entityType: 'CashMovement',
      entityId: id,
      operation: 'CREATE_CASH_MOVEMENT',
      baseVersion: 0,
      payloadJson: JSON.stringify(payload),
      status: 'PENDING',
      retryCount: 0,
      nextRetryAtUtc: null,
      errorCode: null,
      errorMessage: null,
      createdAtUtc: now,
      updatedAtUtc: now,
    });

    if (input.movementType === 'INGRESO' && input.quotePaymentScheduleId) {
      const schRows = await tx
        .select()
        .from(quotePaymentSchedules)
        .where(eq(quotePaymentSchedules.id, input.quotePaymentScheduleId));
      const sch = schRows[0];
      if (sch) {
        const applied = input.appliedQuoteAmountMinor ?? input.amountMinor;
        const nextPaid = Math.min(sch.dueAmountMinor, sch.paidAmountMinor + applied);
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
  });

  return id;
}

export async function transferCashOffline(
  companyId: string,
  userId: string,
  input: {
    sourceAccount: AccountWithBalance;
    targetAccount: AccountWithBalance;
    sourceCashSessionId?: string | null;
    targetCashSessionId?: string | null;
    amountMinor: number;
    description: string;
  }
): Promise<void> {
  if (input.sourceAccount.id === input.targetAccount.id) {
    throw new Error('Las cuentas de origen y destino deben ser distintas.');
  }
  if (input.sourceAccount.currencyIso !== input.targetAccount.currencyIso) {
    throw new Error('CURRENCY_MISMATCH_TRANSFER: No se puede transferir entre cuentas de distinta moneda.');
  }
  if (input.amountMinor <= 0) throw new Error('El monto a transferir debe ser mayor a cero.');

  const cats = await listCashCategories(companyId);
  const catId = cats[0]?.id ?? '00000000-0000-0000-0000-000000000000';
  const now = new Date().toISOString();
  const groupId = uuidv7();
  const outId = uuidv7();
  const inId = uuidv7();

  await db.transaction(async (tx) => {
    await tx.insert(cashMovements).values([
      {
        id: outId,
        companyId,
        version: 1,
        createdAtUtc: now,
        updatedAtUtc: now,
        deletedAtUtc: null,
        syncStatus: 'pending',
        financialAccountId: input.sourceAccount.id,
        cashSessionId: input.sourceCashSessionId ?? null,
        categoryId: catId,
        movementType: 'TRANSFERENCIA_SALIDA',
        paymentMethod: 'TRANSFERENCIA',
        amountMinor: input.amountMinor,
        currencyIso: input.sourceAccount.currencyIso,
        exchangeRate: null,
        appliedQuoteAmountMinor: null,
        occurredAtUtc: now,
        description: `Transferencia a ${input.targetAccount.name}: ${input.description.trim()}`,
        referenceNumber: null,
        quoteId: null,
        quotePaymentScheduleId: null,
        receiptId: null,
        clientId: null,
        supplierName: null,
        transferGroupId: groupId,
        reversalOfMovementId: null,
        reversalReason: null,
        status: 'CONFIRMADO',
        attachmentUrl: null,
        createdByUserId: userId,
        isDemo: false,
      },
      {
        id: inId,
        companyId,
        version: 1,
        createdAtUtc: now,
        updatedAtUtc: now,
        deletedAtUtc: null,
        syncStatus: 'pending',
        financialAccountId: input.targetAccount.id,
        cashSessionId: input.targetCashSessionId ?? null,
        categoryId: catId,
        movementType: 'TRANSFERENCIA_ENTRADA',
        paymentMethod: 'TRANSFERENCIA',
        amountMinor: input.amountMinor,
        currencyIso: input.targetAccount.currencyIso,
        exchangeRate: null,
        appliedQuoteAmountMinor: null,
        occurredAtUtc: now,
        description: `Transferencia desde ${input.sourceAccount.name}: ${input.description.trim()}`,
        referenceNumber: null,
        quoteId: null,
        quotePaymentScheduleId: null,
        receiptId: null,
        clientId: null,
        supplierName: null,
        transferGroupId: groupId,
        reversalOfMovementId: null,
        reversalReason: null,
        status: 'CONFIRMADO',
        attachmentUrl: null,
        createdByUserId: userId,
        isDemo: false,
      },
    ]);

    await tx.insert(syncOutbox).values({
      idempotencyKey: uuidv7(),
      entityType: 'CashMovement',
      entityId: outId,
      operation: 'TRANSFER_CASH',
      baseVersion: 0,
      payloadJson: JSON.stringify({
        sourceAccountId: input.sourceAccount.id,
        targetAccountId: input.targetAccount.id,
        sourceCashSessionId: input.sourceCashSessionId ?? null,
        targetCashSessionId: input.targetCashSessionId ?? null,
        amountMinor: input.amountMinor,
        description: input.description.trim(),
        occurredAtUtc: now,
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
}

export async function reverseCashMovementOffline(
  original: CashMovementRow,
  userId: string,
  reversalReason: string,
  cashSessionId?: string | null
): Promise<void> {
  if (reversalReason.trim().length < 5) {
    throw new Error('Ingresa un motivo de al menos 5 caracteres.');
  }
  const now = new Date().toISOString();
  const revId = uuidv7();
  const inverseType = isInflowMovementType(original.movementType) ? 'EGRESO' : 'INGRESO';

  await db.transaction(async (tx) => {
    await tx
      .update(cashMovements)
      .set({ status: 'EXTORNADO', reversalReason: reversalReason.trim(), updatedAtUtc: now })
      .where(eq(cashMovements.id, original.id));

    await tx.insert(cashMovements).values({
      id: revId,
      companyId: original.companyId,
      version: 1,
      createdAtUtc: now,
      updatedAtUtc: now,
      deletedAtUtc: null,
      syncStatus: 'pending',
      financialAccountId: original.financialAccountId,
      cashSessionId: cashSessionId ?? original.cashSessionId,
      categoryId: original.categoryId,
      movementType: inverseType,
      paymentMethod: original.paymentMethod,
      amountMinor: original.amountMinor,
      currencyIso: original.currencyIso,
      exchangeRate: null,
      appliedQuoteAmountMinor: null,
      occurredAtUtc: now,
      description: `Extorno: ${original.description}`,
      referenceNumber: original.referenceNumber,
      quoteId: original.quoteId,
      quotePaymentScheduleId: original.quotePaymentScheduleId,
      receiptId: original.receiptId,
      clientId: original.clientId,
      supplierName: original.supplierName,
      transferGroupId: null,
      reversalOfMovementId: original.id,
      reversalReason: reversalReason.trim(),
      status: 'CONFIRMADO',
      attachmentUrl: null,
      createdByUserId: userId,
      isDemo: original.isDemo,
    });

    await tx.insert(syncOutbox).values({
      idempotencyKey: uuidv7(),
      entityType: 'CashMovement',
      entityId: original.id,
      operation: 'REVERSE_CASH_MOVEMENT',
      baseVersion: original.version,
      payloadJson: JSON.stringify({
        reversalReason: reversalReason.trim(),
        cashSessionId: cashSessionId ?? original.cashSessionId,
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
}

export async function listLocalReceivables(companyId: string) {
  const [schedules, quoteList, clientList] = await Promise.all([
    db
      .select()
      .from(quotePaymentSchedules)
      .where(and(eq(quotePaymentSchedules.companyId, companyId), isNull(quotePaymentSchedules.deletedAtUtc)))
      .orderBy(asc(quotePaymentSchedules.dueDateUtc)),
    db.select().from(quotes).where(and(eq(quotes.companyId, companyId), isNull(quotes.deletedAtUtc))),
    db.select().from(clients).where(eq(clients.companyId, companyId)),
  ]);

  const quoteMap = new Map(quoteList.map((q) => [q.id, q]));
  const clientMap = new Map(clientList.map((c) => [c.id, c]));
  const nowIso = new Date().toISOString();

  return schedules
    .filter((s) => s.paidAmountMinor < s.dueAmountMinor)
    .map((s) => {
      const q = quoteMap.get(s.quoteId);
      const c = q ? clientMap.get(q.clientId) : undefined;
      return {
        schedule: s,
        quote: q ?? null,
        clientName: c?.name ?? 'Cliente',
        balanceMinor: s.dueAmountMinor - s.paidAmountMinor,
        isOverdue: s.dueDateUtc < nowIso,
      };
    });
}

export async function getLocalQuoteFinancialSummary(quoteId: string): Promise<ProjectProfitabilitySummary | null> {
  const full = await getFullQuote(quoteId);
  if (!full) return null;

  const estimatedCost = full.items
    .filter((i) => i.isIncluded)
    .reduce((acc, i) => acc + Math.round(i.finalQuantity * i.catalogPurchasePriceMinor), 0);

  const [movs, recs] = await Promise.all([
    db
      .select()
      .from(cashMovements)
      .where(and(eq(cashMovements.quoteId, quoteId), isNull(cashMovements.deletedAtUtc))),
    db.select().from(receipts).where(eq(receipts.quoteId, quoteId)),
  ]);

  const collected = movs
    .filter((m) => m.movementType === 'INGRESO')
    .reduce((acc, m) => acc + (m.appliedQuoteAmountMinor ?? m.amountMinor), 0);

  const realExpense = movs
    .filter((m) => m.movementType === 'EGRESO')
    .reduce((acc, m) => acc + (m.appliedQuoteAmountMinor ?? m.amountMinor), 0);

  const activeRecs = recs.filter(
    (r) => r.status === 'EMITIDO' || r.status === 'ANULADO_POR_NC' || r.status === 'PENDIENTE_EMISION_OFICIAL'
  );
  const grossInvoiced = activeRecs
    .filter((r) => r.documentType === 'BOLETA' || r.documentType === 'FACTURA' || r.documentType === 'NOTA_VENTA')
    .reduce((acc, r) => acc + r.totalAmountMinor, 0);
  const creditNotes = activeRecs
    .filter((r) => r.documentType === 'NOTA_CREDITO')
    .reduce((acc, r) => acc + r.totalAmountMinor, 0);

  return calculateProjectProfitability(
    full.quote.totalFinalMinor,
    estimatedCost,
    collected,
    grossInvoiced - creditNotes,
    realExpense
  );
}
