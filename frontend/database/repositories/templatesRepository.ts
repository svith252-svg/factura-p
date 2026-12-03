import { and, asc, eq, isNull, like } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';

import { db } from '@/database/client';
import {
  serviceTemplates,
  syncOutbox,
  templateConditions,
  templateItemDependencies,
  templateItems,
  templateVariables,
} from '@/database/schema';
import type { TaxAffectation } from '@/domain/schemas/masters';
import type { RoundingMode } from '@/services/calculator/financial';

export type ServiceTemplateRow = typeof serviceTemplates.$inferSelect;
export type TemplateVariableRow = typeof templateVariables.$inferSelect;
export type TemplateItemRow = typeof templateItems.$inferSelect;
export type TemplateDependencyRow = typeof templateItemDependencies.$inferSelect;
export type TemplateConditionRow = typeof templateConditions.$inferSelect;

export interface FullServiceTemplate {
  template: ServiceTemplateRow;
  variables: TemplateVariableRow[];
  items: TemplateItemRow[];
  dependencies: TemplateDependencyRow[];
  conditions: TemplateConditionRow[];
}

export interface SaveTemplateInput {
  id?: string;
  name: string;
  description?: string | null;
  categoryName?: string | null;
  isActive: boolean;
  isDemo?: boolean;
  variables: Array<{
    id?: string;
    key: string;
    label: string;
    unit: string;
    isDerived: boolean;
    formula?: string | null;
    defaultValue: number;
    minValue?: number | null;
    maxValue?: number | null;
    displayOrder: number;
  }>;
  items: Array<{
    id?: string;
    productId?: string | null;
    name: string;
    conceptType: string;
    inclusionRule: string;
    unit: string;
    quantityFormula?: string | null;
    defaultQuantity: number;
    applyWaste: boolean;
    wasteBps: number;
    roundingMode: RoundingMode;
    commercialStep?: number | null;
    roundingDecimals?: number | null;
    defaultUnitPriceMinor: number;
    taxAffectation: TaxAffectation;
    isEligibleForGlobalDiscount: boolean;
    displayOrder: number;
  }>;
  dependencies: Array<{
    id?: string;
    sourceItemId: string;
    dependentItemId: string;
    relationType: string;
    factorOrFormula?: string | null;
    isMandatory: boolean;
    updatePolicy: string;
  }>;
  conditions: Array<{
    id?: string;
    commercialConditionId?: string | null;
    title: string;
    body: string;
    displayOrder: number;
  }>;
}

export async function listTemplates(companyId: string, search?: string): Promise<ServiceTemplateRow[]> {
  const term = search?.trim();
  const baseWhere = and(eq(serviceTemplates.companyId, companyId), isNull(serviceTemplates.deletedAtUtc));
  const whereClause =
    term && term.length > 0 ? and(baseWhere, like(serviceTemplates.name, `%${term}%`)) : baseWhere;
  return db.select().from(serviceTemplates).where(whereClause).orderBy(asc(serviceTemplates.name));
}

export async function getFullTemplate(templateId: string): Promise<FullServiceTemplate | null> {
  const rows = await db.select().from(serviceTemplates).where(eq(serviceTemplates.id, templateId));
  const tpl = rows[0];
  if (!tpl) return null;

  const [variables, items, dependencies, conditions] = await Promise.all([
    db
      .select()
      .from(templateVariables)
      .where(eq(templateVariables.serviceTemplateId, templateId))
      .orderBy(asc(templateVariables.displayOrder)),
    db
      .select()
      .from(templateItems)
      .where(eq(templateItems.serviceTemplateId, templateId))
      .orderBy(asc(templateItems.displayOrder)),
    db
      .select()
      .from(templateItemDependencies)
      .where(eq(templateItemDependencies.serviceTemplateId, templateId)),
    db
      .select()
      .from(templateConditions)
      .where(eq(templateConditions.serviceTemplateId, templateId))
      .orderBy(asc(templateConditions.displayOrder)),
  ]);

  return { template: tpl, variables, items, dependencies, conditions };
}

export async function saveTemplateOffline(
  companyId: string,
  input: SaveTemplateInput,
  existing?: ServiceTemplateRow,
  enqueueOutbox = true
): Promise<string> {
  const now = new Date().toISOString();
  const id = existing?.id ?? input.id ?? uuidv7();

  const normalizedVars = input.variables.map((v, idx) => ({
    id: v.id || uuidv7(),
    key: v.key.trim(),
    label: v.label.trim(),
    unit: v.unit.trim() || 'm',
    isDerived: v.isDerived,
    formula: v.formula?.trim() || null,
    defaultValue: v.defaultValue,
    minValue: v.minValue ?? null,
    maxValue: v.maxValue ?? null,
    displayOrder: v.displayOrder ?? idx + 1,
  }));

  const normalizedItems = input.items.map((i, idx) => ({
    id: i.id || uuidv7(),
    productId: i.productId || null,
    name: i.name.trim(),
    conceptType: i.conceptType,
    inclusionRule: i.inclusionRule,
    unit: i.unit.trim() || 'und',
    quantityFormula: i.quantityFormula?.trim() || null,
    defaultQuantity: i.defaultQuantity,
    applyWaste: i.applyWaste,
    wasteBps: i.wasteBps,
    roundingMode: i.roundingMode,
    commercialStep: i.commercialStep ?? null,
    roundingDecimals: i.roundingDecimals ?? null,
    defaultUnitPriceMinor: i.defaultUnitPriceMinor,
    taxAffectation: i.taxAffectation,
    isEligibleForGlobalDiscount: i.isEligibleForGlobalDiscount,
    displayOrder: i.displayOrder ?? idx + 1,
  }));

  const normalizedDeps = input.dependencies.map((d) => ({
    id: d.id || uuidv7(),
    sourceItemId: d.sourceItemId,
    dependentItemId: d.dependentItemId,
    relationType: d.relationType,
    factorOrFormula: d.factorOrFormula?.trim() || null,
    isMandatory: d.isMandatory,
    updatePolicy: d.updatePolicy,
  }));

  const normalizedConds = input.conditions.map((c, idx) => ({
    id: c.id || uuidv7(),
    commercialConditionId: c.commercialConditionId ?? null,
    title: c.title.trim(),
    body: c.body.trim(),
    displayOrder: c.displayOrder ?? idx + 1,
  }));

  const payload = {
    name: input.name.trim(),
    description: input.description?.trim() || null,
    categoryName: input.categoryName?.trim() || null,
    isActive: input.isActive,
    isDemo: Boolean(input.isDemo),
    variables: normalizedVars,
    items: normalizedItems,
    dependencies: normalizedDeps,
    conditions: normalizedConds,
  };

  await db.transaction(async (tx) => {
    if (existing) {
      await tx
        .update(serviceTemplates)
        .set({
          name: payload.name,
          description: payload.description,
          categoryName: payload.categoryName,
          isActive: payload.isActive,
          isDemo: payload.isDemo,
          updatedAtUtc: now,
          syncStatus: enqueueOutbox ? 'pending' : 'synced',
        })
        .where(eq(serviceTemplates.id, id));

      await tx.delete(templateItemDependencies).where(eq(templateItemDependencies.serviceTemplateId, id));
      await tx.delete(templateVariables).where(eq(templateVariables.serviceTemplateId, id));
      await tx.delete(templateItems).where(eq(templateItems.serviceTemplateId, id));
      await tx.delete(templateConditions).where(eq(templateConditions.serviceTemplateId, id));
    } else {
      await tx.insert(serviceTemplates).values({
        id,
        companyId,
        version: 1,
        createdAtUtc: now,
        updatedAtUtc: now,
        deletedAtUtc: null,
        syncStatus: enqueueOutbox ? 'pending' : 'synced',
        name: payload.name,
        description: payload.description,
        categoryName: payload.categoryName,
        isActive: payload.isActive,
        isDemo: payload.isDemo,
      });
    }

    if (normalizedVars.length > 0) {
      await tx.insert(templateVariables).values(normalizedVars.map((v) => ({ ...v, serviceTemplateId: id })));
    }
    if (normalizedItems.length > 0) {
      await tx.insert(templateItems).values(normalizedItems.map((i) => ({ ...i, serviceTemplateId: id })));
    }
    if (normalizedDeps.length > 0) {
      await tx.insert(templateItemDependencies).values(normalizedDeps.map((d) => ({ ...d, serviceTemplateId: id })));
    }
    if (normalizedConds.length > 0) {
      await tx.insert(templateConditions).values(normalizedConds.map((c) => ({ ...c, serviceTemplateId: id })));
    }

    if (enqueueOutbox) {
      await tx.insert(syncOutbox).values({
        idempotencyKey: uuidv7(),
        entityType: 'ServiceTemplate',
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

export async function deleteTemplateOffline(tpl: ServiceTemplateRow): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction(async (tx) => {
    await tx
      .update(serviceTemplates)
      .set({ deletedAtUtc: now, updatedAtUtc: now, syncStatus: 'pending' })
      .where(eq(serviceTemplates.id, tpl.id));

    await tx.insert(syncOutbox).values({
      idempotencyKey: uuidv7(),
      entityType: 'ServiceTemplate',
      entityId: tpl.id,
      operation: 'SOFT_DELETE',
      baseVersion: tpl.version,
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
