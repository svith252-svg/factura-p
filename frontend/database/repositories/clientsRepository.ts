import { and, asc, eq, isNull, like, or } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';

import { db } from '@/database/client';
import { clients, syncOutbox } from '@/database/schema';
import type { ClientFormValues } from '@/domain/schemas/masters';

export type ClientRow = typeof clients.$inferSelect;

export async function listClients(companyId: string, search?: string): Promise<ClientRow[]> {
  const term = search?.trim();
  const baseWhere = and(eq(clients.companyId, companyId), isNull(clients.deletedAtUtc));
  const whereClause =
    term && term.length > 0
      ? and(baseWhere, or(like(clients.name, `%${term}%`), like(clients.documentNumber, `%${term}%`)))
      : baseWhere;

  return db.select().from(clients).where(whereClause).orderBy(asc(clients.name));
}

export async function countClients(companyId: string): Promise<number> {
  const rows = await db
    .select({ id: clients.id })
    .from(clients)
    .where(and(eq(clients.companyId, companyId), isNull(clients.deletedAtUtc)));
  return rows.length;
}

export async function saveClientOffline(
  companyId: string,
  values: ClientFormValues,
  existing?: ClientRow
): Promise<string> {
  const now = new Date().toISOString();
  const id = existing?.id ?? uuidv7();
  const idempotencyKey = uuidv7();
  const baseVersion = existing?.version ?? 0;

  const payload = {
    documentType: values.documentType,
    documentNumber: values.documentType === 'SIN_DOCUMENTO' ? null : (values.documentNumber?.trim() || null),
    name: values.name.trim(),
    phone: values.phone?.trim() || null,
    email: values.email?.trim()?.toLowerCase() || null,
    address: values.address?.trim() || null,
    notes: values.notes?.trim() || null,
  };

  await db.transaction(async (tx) => {
    if (existing) {
      await tx
        .update(clients)
        .set({
          ...payload,
          updatedAtUtc: now,
          syncStatus: 'pending',
        })
        .where(eq(clients.id, id));
    } else {
      await tx.insert(clients).values({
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
      idempotencyKey,
      entityType: 'Client',
      entityId: id,
      operation: 'UPSERT',
      baseVersion,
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

export async function deleteClientOffline(client: ClientRow): Promise<void> {
  const now = new Date().toISOString();
  const idempotencyKey = uuidv7();

  await db.transaction(async (tx) => {
    await tx
      .update(clients)
      .set({
        deletedAtUtc: now,
        updatedAtUtc: now,
        syncStatus: 'pending',
      })
      .where(eq(clients.id, client.id));

    await tx.insert(syncOutbox).values({
      idempotencyKey,
      entityType: 'Client',
      entityId: client.id,
      operation: 'SOFT_DELETE',
      baseVersion: client.version,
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
