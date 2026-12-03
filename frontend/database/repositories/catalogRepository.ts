import { and, asc, eq, isNull, like, or } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';

import { db } from '@/database/client';
import { categories, products, syncOutbox } from '@/database/schema';
import type { CategoryFormValues, ProductFormValues } from '@/domain/schemas/masters';

export type CategoryRow = typeof categories.$inferSelect;
export type ProductRow = typeof products.$inferSelect;

export async function listCategories(companyId: string, search?: string): Promise<CategoryRow[]> {
  const term = search?.trim();
  const baseWhere = and(eq(categories.companyId, companyId), isNull(categories.deletedAtUtc));
  const whereClause =
    term && term.length > 0 ? and(baseWhere, like(categories.name, `%${term}%`)) : baseWhere;

  return db.select().from(categories).where(whereClause).orderBy(asc(categories.name));
}

export async function saveCategoryOffline(
  companyId: string,
  values: CategoryFormValues,
  existing?: CategoryRow
): Promise<string> {
  const now = new Date().toISOString();
  const id = existing?.id ?? uuidv7();
  const idempotencyKey = uuidv7();
  const payload = {
    name: values.name.trim(),
    description: values.description?.trim() || null,
    isActive: values.isActive,
  };

  await db.transaction(async (tx) => {
    if (existing) {
      await tx
        .update(categories)
        .set({ ...payload, updatedAtUtc: now, syncStatus: 'pending' })
        .where(eq(categories.id, id));
    } else {
      await tx.insert(categories).values({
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
      entityType: 'Category',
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

export async function deleteCategoryOffline(category: CategoryRow): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction(async (tx) => {
    await tx
      .update(categories)
      .set({ deletedAtUtc: now, updatedAtUtc: now, syncStatus: 'pending' })
      .where(eq(categories.id, category.id));

    await tx.insert(syncOutbox).values({
      idempotencyKey: uuidv7(),
      entityType: 'Category',
      entityId: category.id,
      operation: 'SOFT_DELETE',
      baseVersion: category.version,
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

export async function listProducts(companyId: string, search?: string): Promise<ProductRow[]> {
  const term = search?.trim();
  const baseWhere = and(eq(products.companyId, companyId), isNull(products.deletedAtUtc));
  const whereClause =
    term && term.length > 0
      ? and(baseWhere, or(like(products.name, `%${term}%`), like(products.code, `%${term}%`)))
      : baseWhere;

  return db.select().from(products).where(whereClause).orderBy(asc(products.name));
}

export async function countCatalog(companyId: string): Promise<{ categoriesCount: number; productsCount: number }> {
  const cats = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.companyId, companyId), isNull(categories.deletedAtUtc)));
  const prods = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.companyId, companyId), isNull(products.deletedAtUtc)));
  return { categoriesCount: cats.length, productsCount: prods.length };
}

export async function saveProductOffline(
  companyId: string,
  values: ProductFormValues,
  existing?: ProductRow
): Promise<string> {
  const now = new Date().toISOString();
  const id = existing?.id ?? uuidv7();
  const idempotencyKey = uuidv7();
  const payload = {
    categoryId: values.categoryId || null,
    code: values.code?.trim().toUpperCase() || null,
    name: values.name.trim(),
    description: values.description?.trim() || null,
    unit: values.unit.trim(),
    purchasePriceMinor: values.purchasePriceMinor,
    salePriceMinor: values.salePriceMinor,
    taxAffectation: values.taxAffectation,
    defaultWasteBps: values.defaultWasteBps,
    commercialYield: values.commercialYield ?? null,
    commercialStep: values.commercialStep ?? null,
    isActive: values.isActive,
  };

  await db.transaction(async (tx) => {
    if (existing) {
      await tx
        .update(products)
        .set({ ...payload, updatedAtUtc: now, syncStatus: 'pending' })
        .where(eq(products.id, id));
    } else {
      await tx.insert(products).values({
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
      entityType: 'Product',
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

export async function deleteProductOffline(product: ProductRow): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction(async (tx) => {
    await tx
      .update(products)
      .set({ deletedAtUtc: now, updatedAtUtc: now, syncStatus: 'pending' })
      .where(eq(products.id, product.id));

    await tx.insert(syncOutbox).values({
      idempotencyKey: uuidv7(),
      entityType: 'Product',
      entityId: product.id,
      operation: 'SOFT_DELETE',
      baseVersion: product.version,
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
