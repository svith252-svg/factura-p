import { and, asc, eq, isNull } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';

import { db } from '@/database/client';
import {
  businessProfiles,
  commercialConditions,
  documentSeries,
  syncMediaQueue,
  syncOutbox,
} from '@/database/schema';
import { getCurrencyDecimals } from '@/domain/currency';
import type {
  BusinessProfileFormValues,
  CommercialConditionFormValues,
  DocumentSeriesFormValues,
} from '@/domain/schemas/masters';

export type BusinessProfileRow = typeof businessProfiles.$inferSelect;
export type DocumentSeriesRow = typeof documentSeries.$inferSelect;
export type CommercialConditionRow = typeof commercialConditions.$inferSelect;

export async function getBusinessProfile(companyId: string): Promise<BusinessProfileRow | null> {
  const rows = await db
    .select()
    .from(businessProfiles)
    .where(and(eq(businessProfiles.companyId, companyId), isNull(businessProfiles.deletedAtUtc)));
  return rows[0] ?? null;
}

function isLocalUri(uri: string | null | undefined): uri is string {
  return Boolean(uri && (uri.startsWith('file://') || uri.startsWith('content://')));
}

export async function saveBusinessProfileOffline(
  existing: BusinessProfileRow,
  values: BusinessProfileFormValues
): Promise<void> {
  const now = new Date().toISOString();
  const idempotencyKey = uuidv7();
  const currencyDecimals = getCurrencyDecimals(values.currencyIso);

  const payload = {
    tradeName: values.tradeName.trim(),
    legalName: values.legalName.trim(),
    taxIdLabel: values.taxIdLabel.trim(),
    taxIdNumber: values.taxIdNumber.trim(),
    logoUrl: values.logoUrl ?? null,
    signatureUrl: values.signatureUrl ?? null,
    phone: values.phone?.trim() || null,
    whatsApp: values.whatsApp?.trim() || null,
    email: values.email?.trim()?.toLowerCase() || null,
    address: values.address?.trim() || null,
    website: values.website?.trim() || null,
    managerName: values.managerName?.trim() || null,
    managerTitle: values.managerTitle?.trim() || null,
    bankInfoJson: existing.bankInfoJson,
    brandPrimaryHex: values.brandPrimaryHex.toUpperCase(),
    countryCode: values.countryCode,
    currencyIso: values.currencyIso,
    taxMode: values.taxMode,
    taxRateBps: values.taxRateBps,
    boletaIdThresholdMinor: values.boletaIdThresholdMinor,
    pdfPreferencesJson: existing.pdfPreferencesJson,
    ticketWidthMm: values.ticketWidthMm,
  };

  await db.transaction(async (tx) => {
    await tx
      .update(businessProfiles)
      .set({
        ...payload,
        currencyDecimals,
        updatedAtUtc: now,
        syncStatus: 'pending',
      })
      .where(eq(businessProfiles.id, existing.id));

    if (isLocalUri(values.logoUrl) && values.logoUrl !== existing.logoUrl) {
      await tx.insert(syncMediaQueue).values({
        id: uuidv7(),
        entityType: 'BusinessProfile',
        entityId: existing.id,
        fieldName: 'logoUrl',
        folder: 'logos',
        localUri: values.logoUrl,
        remoteUrl: null,
        status: 'PENDING',
        retryCount: 0,
        errorMessage: null,
        createdAtUtc: now,
        updatedAtUtc: now,
      });
    }

    await tx.insert(syncOutbox).values({
      idempotencyKey,
      entityType: 'BusinessProfile',
      entityId: existing.id,
      operation: 'UPSERT',
      baseVersion: existing.version,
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
}

export async function listDocumentSeries(companyId: string): Promise<DocumentSeriesRow[]> {
  return db
    .select()
    .from(documentSeries)
    .where(and(eq(documentSeries.companyId, companyId), isNull(documentSeries.deletedAtUtc)))
    .orderBy(asc(documentSeries.documentType), asc(documentSeries.seriesCode));
}

export async function saveDocumentSeriesOffline(
  companyId: string,
  values: DocumentSeriesFormValues,
  existing?: DocumentSeriesRow
): Promise<string> {
  const now = new Date().toISOString();
  const id = existing?.id ?? uuidv7();
  const payload = {
    documentType: values.documentType,
    seriesCode: values.seriesCode,
    isDefault: values.isDefault,
    isElectronic: values.isElectronic,
    isActive: values.isActive,
  };

  await db.transaction(async (tx) => {
    if (values.isDefault) {
      await tx
        .update(documentSeries)
        .set({ isDefault: false })
        .where(and(eq(documentSeries.companyId, companyId), eq(documentSeries.documentType, values.documentType)));
    }

    if (existing) {
      await tx
        .update(documentSeries)
        .set({ ...payload, updatedAtUtc: now, syncStatus: 'pending' })
        .where(eq(documentSeries.id, id));
    } else {
      await tx.insert(documentSeries).values({
        id,
        companyId,
        version: 1,
        createdAtUtc: now,
        updatedAtUtc: now,
        deletedAtUtc: null,
        syncStatus: 'pending',
        lastCorrelative: 0,
        ...payload,
      });
    }

    await tx.insert(syncOutbox).values({
      idempotencyKey: uuidv7(),
      entityType: 'DocumentSeries',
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

export async function listCommercialConditions(companyId: string): Promise<CommercialConditionRow[]> {
  return db
    .select()
    .from(commercialConditions)
    .where(and(eq(commercialConditions.companyId, companyId), isNull(commercialConditions.deletedAtUtc)))
    .orderBy(asc(commercialConditions.displayOrder), asc(commercialConditions.title));
}

export async function saveCommercialConditionOffline(
  companyId: string,
  values: CommercialConditionFormValues,
  existing?: CommercialConditionRow
): Promise<string> {
  const now = new Date().toISOString();
  const id = existing?.id ?? uuidv7();
  const payload = {
    title: values.title.trim(),
    body: values.body.trim(),
    displayOrder: values.displayOrder,
    isDefault: values.isDefault,
    isActive: values.isActive,
  };

  await db.transaction(async (tx) => {
    if (existing) {
      await tx
        .update(commercialConditions)
        .set({ ...payload, updatedAtUtc: now, syncStatus: 'pending' })
        .where(eq(commercialConditions.id, id));
    } else {
      await tx.insert(commercialConditions).values({
        id,
        companyId,
        version: 1,
        createdAtUtc: now,
        updatedAtUtc: now,
        deletedAtUtc: null,
        syncStatus: 'pending',
        ...payload,
      });
    }

    await tx.insert(syncOutbox).values({
      idempotencyKey: uuidv7(),
      entityType: 'CommercialCondition',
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

export async function deleteCommercialConditionOffline(condition: CommercialConditionRow): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction(async (tx) => {
    await tx
      .update(commercialConditions)
      .set({ deletedAtUtc: now, updatedAtUtc: now, syncStatus: 'pending' })
      .where(eq(commercialConditions.id, condition.id));

    await tx.insert(syncOutbox).values({
      idempotencyKey: uuidv7(),
      entityType: 'CommercialCondition',
      entityId: condition.id,
      operation: 'SOFT_DELETE',
      baseVersion: condition.version,
      payloadJson: '{}',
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
