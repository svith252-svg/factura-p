import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { eq } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '@/database/client';
import {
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
  templateConditions,
  templateItemDependencies,
  templateItems,
  templateVariables,
} from '@/database/schema';

export type BackupConflictPolicy = 'omitir' | 'actualizar';

const idRecordSchema = z.object({ id: z.string().min(1) }).passthrough();

export const backupEnvelopeSchema = z.object({
  schemaVersion: z.literal('1.0.0'),
  exportedAtUtc: z.string().min(1),
  companyId: z.string().min(1),
  currencyIso: z.string().min(3),
  modules: z.object({
    businessProfiles: z.array(idRecordSchema),
    commercialConditions: z.array(idRecordSchema),
    categories: z.array(idRecordSchema),
    products: z.array(idRecordSchema),
    clients: z.array(idRecordSchema),
    documentSeries: z.array(idRecordSchema),
    serviceTemplates: z.array(
      idRecordSchema.extend({
        variables: z.array(idRecordSchema).optional().default([]),
        items: z.array(idRecordSchema).optional().default([]),
        dependencies: z.array(idRecordSchema).optional().default([]),
        conditions: z.array(idRecordSchema).optional().default([]),
      })
    ),
    quotes: z.array(
      idRecordSchema.extend({
        dimensions: z.array(idRecordSchema).optional().default([]),
        items: z.array(idRecordSchema).optional().default([]),
        conditions: z.array(idRecordSchema).optional().default([]),
        paymentSchedules: z.array(idRecordSchema).optional().default([]),
      })
    ),
    financialAccounts: z.array(idRecordSchema),
    cashCategories: z.array(idRecordSchema),
    cashSessions: z.array(idRecordSchema),
    cashMovements: z.array(idRecordSchema),
    receipts: z.array(
      idRecordSchema.extend({
        items: z.array(idRecordSchema).optional().default([]),
        payments: z.array(idRecordSchema).optional().default([]),
      })
    ),
  }),
});

export type BackupEnvelope = z.infer<typeof backupEnvelopeSchema>;

export interface BackupImportSummary {
  importedCount: number;
  updatedMastersCount: number;
  skippedCount: number;
  protectedRecordsCount: number;
}

/**
 * Valida estrictamente un JSON de respaldo versionado antes de tocar SQLite.
 */
export function validateBackupPayload(rawJson: string): BackupEnvelope {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('BACKUP_CORRUPT_JSON: El archivo JSON está dañado o tiene sintaxis inválida.');
  }

  const res = backupEnvelopeSchema.safeParse(parsed);
  if (!res.success) {
    const first = res.error.issues[0];
    throw new Error(
      `BACKUP_INVALID_SCHEMA: Estructura de respaldo incompatible (${first?.path.join('.') || 'raíz'}: ${first?.message || 'inválido'}).`
    );
  }
  return res.data;
}

/**
 * Genera el JSON completo de respaldo de la empresa desde SQLite.
 */
export async function exportBackupJson(companyId: string): Promise<string> {
  const [
    bps,
    ccs,
    cats,
    prods,
    clis,
    sers,
    tpls,
    tplVars,
    tplItems,
    tplDeps,
    tplConds,
    qRows,
    qDims,
    qItems,
    qConds,
    qScheds,
    accs,
    cCats,
    cSess,
    cMovs,
    recs,
    rItems,
    rPays,
  ] = await Promise.all([
    db.select().from(businessProfiles).where(eq(businessProfiles.companyId, companyId)),
    db.select().from(commercialConditions).where(eq(commercialConditions.companyId, companyId)),
    db.select().from(categories).where(eq(categories.companyId, companyId)),
    db.select().from(products).where(eq(products.companyId, companyId)),
    db.select().from(clients).where(eq(clients.companyId, companyId)),
    db.select().from(documentSeries).where(eq(documentSeries.companyId, companyId)),
    db.select().from(serviceTemplates).where(eq(serviceTemplates.companyId, companyId)),
    db.select().from(templateVariables),
    db.select().from(templateItems),
    db.select().from(templateItemDependencies),
    db.select().from(templateConditions),
    db.select().from(quotes).where(eq(quotes.companyId, companyId)),
    db.select().from(quoteDimensions),
    db.select().from(quoteItems),
    db.select().from(quoteConditions),
    db.select().from(quotePaymentSchedules).where(eq(quotePaymentSchedules.companyId, companyId)),
    db.select().from(financialAccounts).where(eq(financialAccounts.companyId, companyId)),
    db.select().from(cashCategories).where(eq(cashCategories.companyId, companyId)),
    db.select().from(cashSessions).where(eq(cashSessions.companyId, companyId)),
    db.select().from(cashMovements).where(eq(cashMovements.companyId, companyId)),
    db.select().from(receipts).where(eq(receipts.companyId, companyId)),
    db.select().from(receiptItems),
    db.select().from(receiptPayments),
  ]);

  const envelope: BackupEnvelope = {
    schemaVersion: '1.0.0',
    exportedAtUtc: new Date().toISOString(),
    companyId,
    currencyIso: bps[0]?.currencyIso ?? 'PEN',
    modules: {
      businessProfiles: bps,
      commercialConditions: ccs,
      categories: cats,
      products: prods,
      clients: clis,
      documentSeries: sers,
      serviceTemplates: tpls.map((t) => ({
        ...t,
        variables: tplVars.filter((v) => v.serviceTemplateId === t.id),
        items: tplItems.filter((i) => i.serviceTemplateId === t.id),
        dependencies: tplDeps.filter((d) => d.serviceTemplateId === t.id),
        conditions: tplConds.filter((c) => c.serviceTemplateId === t.id),
      })),
      quotes: qRows.map((q) => ({
        ...q,
        dimensions: qDims.filter((d) => d.quoteId === q.id),
        items: qItems.filter((i) => i.quoteId === q.id),
        conditions: qConds.filter((c) => c.quoteId === q.id),
        paymentSchedules: qScheds.filter((s) => s.quoteId === q.id),
      })),
      financialAccounts: accs,
      cashCategories: cCats,
      cashSessions: cSess,
      cashMovements: cMovs,
      receipts: recs.map((r) => ({
        ...r,
        items: rItems.filter((i) => i.receiptId === r.id),
        payments: rPays.filter((p) => p.receiptId === r.id),
      })),
    },
  };

  return JSON.stringify(envelope, null, 2);
}

/**
 * Importa un respaldo validado dentro de una sola transacción SQLite (con rollback completo ante error).
 * Nunca sobrescribe movimientos de caja confirmados ni comprobantes emitidos existentes.
 */
export async function importBackupJson(
  rawJson: string,
  options: { companyId: string; conflictPolicy: BackupConflictPolicy }
): Promise<BackupImportSummary> {
  const envelope = validateBackupPayload(rawJson);
  const summary: BackupImportSummary = {
    importedCount: 0,
    updatedMastersCount: 0,
    skippedCount: 0,
    protectedRecordsCount: 0,
  };

  await db.transaction(async (tx) => {
    const upsertMasterList = async <T extends { id: string }>(
      table: any,
      existingRows: Array<{ id: string }>,
      rows: T[]
    ) => {
      const existingIds = new Set(existingRows.map((r) => r.id));
      for (const row of rows) {
        const scoped = { ...row, companyId: options.companyId };
        if (existingIds.has(row.id)) {
          if (options.conflictPolicy === 'actualizar') {
            await tx.update(table).set(scoped).where(eq(table.id, row.id));
            summary.updatedMastersCount++;
          } else {
            summary.skippedCount++;
          }
        } else {
          await tx.insert(table).values(scoped);
          summary.importedCount++;
        }
      }
    };

    const [
      curBps,
      curCcs,
      curCats,
      curProds,
      curClis,
      curSers,
      curTpls,
      curQuotes,
      curAccs,
      curCCats,
      curSess,
      curMovs,
      curRecs,
    ] = await Promise.all([
      tx.select({ id: businessProfiles.id }).from(businessProfiles),
      tx.select({ id: commercialConditions.id }).from(commercialConditions),
      tx.select({ id: categories.id }).from(categories),
      tx.select({ id: products.id }).from(products),
      tx.select({ id: clients.id }).from(clients),
      tx.select({ id: documentSeries.id }).from(documentSeries),
      tx.select({ id: serviceTemplates.id }).from(serviceTemplates),
      tx.select({ id: quotes.id }).from(quotes),
      tx.select({ id: financialAccounts.id }).from(financialAccounts),
      tx.select({ id: cashCategories.id }).from(cashCategories),
      tx.select({ id: cashSessions.id }).from(cashSessions),
      tx.select({ id: cashMovements.id, status: cashMovements.status }).from(cashMovements),
      tx.select({ id: receipts.id, status: receipts.status }).from(receipts),
    ]);

    await upsertMasterList(businessProfiles, curBps, envelope.modules.businessProfiles);
    await upsertMasterList(commercialConditions, curCcs, envelope.modules.commercialConditions);
    await upsertMasterList(categories, curCats, envelope.modules.categories);
    await upsertMasterList(products, curProds, envelope.modules.products);
    await upsertMasterList(clients, curClis, envelope.modules.clients);
    await upsertMasterList(documentSeries, curSers, envelope.modules.documentSeries);
    await upsertMasterList(financialAccounts, curAccs, envelope.modules.financialAccounts);
    await upsertMasterList(cashCategories, curCCats, envelope.modules.cashCategories);

    const existingTplIds = new Set(curTpls.map((t) => t.id));
    for (const tpl of envelope.modules.serviceTemplates) {
      const { variables, items, dependencies, conditions, ...header } = tpl;
      const scopedHeader = { ...header, companyId: options.companyId };
      if (existingTplIds.has(tpl.id)) {
        if (options.conflictPolicy === 'actualizar') {
          await tx.update(serviceTemplates).set(scopedHeader).where(eq(serviceTemplates.id, tpl.id));
          await tx.delete(templateItemDependencies).where(eq(templateItemDependencies.serviceTemplateId, tpl.id));
          await tx.delete(templateVariables).where(eq(templateVariables.serviceTemplateId, tpl.id));
          await tx.delete(templateItems).where(eq(templateItems.serviceTemplateId, tpl.id));
          await tx.delete(templateConditions).where(eq(templateConditions.serviceTemplateId, tpl.id));
          if (variables.length > 0) await tx.insert(templateVariables).values(variables as any);
          if (items.length > 0) await tx.insert(templateItems).values(items as any);
          if (dependencies.length > 0) await tx.insert(templateItemDependencies).values(dependencies as any);
          if (conditions.length > 0) await tx.insert(templateConditions).values(conditions as any);
          summary.updatedMastersCount++;
        } else {
          summary.skippedCount++;
        }
      } else {
        await tx.insert(serviceTemplates).values(scopedHeader as any);
        if (variables.length > 0) await tx.insert(templateVariables).values(variables as any);
        if (items.length > 0) await tx.insert(templateItems).values(items as any);
        if (dependencies.length > 0) await tx.insert(templateItemDependencies).values(dependencies as any);
        if (conditions.length > 0) await tx.insert(templateConditions).values(conditions as any);
        summary.importedCount++;
      }
    }

    const existingQuoteIds = new Set(curQuotes.map((q) => q.id));
    for (const q of envelope.modules.quotes) {
      if (existingQuoteIds.has(q.id)) {
        summary.skippedCount++;
        continue;
      }
      const { dimensions, items, conditions, paymentSchedules, ...header } = q;
      await tx.insert(quotes).values({ ...header, companyId: options.companyId } as any);
      if (dimensions.length > 0) await tx.insert(quoteDimensions).values(dimensions as any);
      if (items.length > 0) await tx.insert(quoteItems).values(items as any);
      if (conditions.length > 0) await tx.insert(quoteConditions).values(conditions as any);
      if (paymentSchedules.length > 0) {
        await tx
          .insert(quotePaymentSchedules)
          .values(paymentSchedules.map((ps) => ({ ...ps, companyId: options.companyId })) as any);
      }
      summary.importedCount++;
    }

    const existingSessIds = new Set(curSess.map((s) => s.id));
    for (const s of envelope.modules.cashSessions) {
      if (existingSessIds.has(s.id)) {
        summary.skippedCount++;
        continue;
      }
      await tx.insert(cashSessions).values({ ...s, companyId: options.companyId } as any);
      summary.importedCount++;
    }

    // Regla critica: nunca sobrescribir movimientos de caja confirmados existentes.
    const existingMovMap = new Map(curMovs.map((m) => [m.id, m]));
    for (const mov of envelope.modules.cashMovements) {
      if (existingMovMap.has(mov.id)) {
        summary.protectedRecordsCount++;
        continue;
      }
      await tx.insert(cashMovements).values({ ...mov, companyId: options.companyId } as any);
      summary.importedCount++;
    }

    // Regla critica: nunca sobrescribir comprobantes emitidos existentes.
    const existingRecMap = new Map(curRecs.map((r) => [r.id, r]));
    for (const rec of envelope.modules.receipts) {
      if (existingRecMap.has(rec.id)) {
        summary.protectedRecordsCount++;
        continue;
      }
      const { items, payments, ...header } = rec;
      await tx.insert(receipts).values({ ...header, companyId: options.companyId } as any);
      if (items.length > 0) await tx.insert(receiptItems).values(items as any);
      if (payments.length > 0) await tx.insert(receiptPayments).values(payments as any);
      summary.importedCount++;
    }
  });

  return summary;
}

export async function exportBackupToFileAndShare(companyId: string): Promise<string> {
  const json = await exportBackupJson(companyId);
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const file = new File(Paths.document, `respaldo-facturalo-${stamp}.json`);
  file.create({ overwrite: true });
  await file.write(json);

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      dialogTitle: 'Exportar respaldo JSON',
    });
  }
  return file.uri;
}

export async function importBackupFromPickedFile(
  companyId: string,
  conflictPolicy: BackupConflictPolicy
): Promise<BackupImportSummary | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain'],
    copyToCacheDirectory: true,
  });
  if (picked.canceled || !picked.assets[0]) return null;

  const file = new File(picked.assets[0].uri);
  const content = await file.text();
  return importBackupJson(content, { companyId, conflictPolicy });
}
