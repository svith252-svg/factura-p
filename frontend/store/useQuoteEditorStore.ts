import { uuidv7 } from 'uuidv7';
import { create } from 'zustand';

import type { ProductRow } from '@/database/repositories/catalogRepository';
import type { FullQuote, QuoteDraftInput } from '@/database/repositories/quotesRepository';
import type { FullServiceTemplate } from '@/database/repositories/templatesRepository';
import type { TaxAffectation, TaxMode } from '@/domain/schemas/masters';
import { evaluateFormula, roundAwayFromZero } from '@/services/calculator/ast/evaluator';
import { evaluateDagCascade, type DagEdge } from '@/services/calculator/dag';
import {
  calculateQuoteFinancials,
  type DiscountType,
  type QuoteCalculationOutput,
  type RoundingMode,
} from '@/services/calculator/financial';

export interface EditorDimension {
  id: string;
  key: string;
  label: string;
  unit: string;
  isDerived: boolean;
  isManualOverride: boolean;
  formula: string | null;
  value: number;
  minValue: number | null;
  maxValue: number | null;
  displayOrder: number;
}

export interface EditorQuoteItem {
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
  roundingMode: RoundingMode;
  commercialStep: number | null;
  roundingDecimals: number | null;
  catalogPurchasePriceMinor: number;
  originalUnitPriceMinor: number;
  appliedUnitPriceMinor: number;
  lineDiscountType: DiscountType;
  lineDiscountBps: number;
  lineDiscountFixedMinor: number;
  taxAffectation: TaxAffectation;
  isIncluded: boolean;
  exclusionReason: string | null;
  isManual: boolean;
  isQuantityManual: boolean;
  hasPendingRecalcWarning: boolean;
  suggestedQuantity: number | null;
  isEligibleForGlobalDiscount: boolean;
  displayOrder: number;
}

export interface EditorCondition {
  id: string;
  title: string;
  body: string;
  displayOrder: number;
}

export interface EditorScheduleItem {
  id: string;
  installmentNumber: number;
  title: string;
  percentageBps: number;
  dueAmountMinor: number;
  dueDateUtc: string;
}

interface QuoteEditorState {
  quoteId: string | null;
  clientId: string;
  templateId: string | null;
  projectName: string;
  projectAddress: string;
  currencyIso: string;
  taxMode: TaxMode;
  taxRateBps: number;
  issuedAtUtc: string;
  validityDays: number;
  notes: string;
  isDemo: boolean;
  globalDiscountType: DiscountType;
  globalDiscountBps: number;
  globalDiscountFixedMinor: number;
  dimensions: EditorDimension[];
  items: EditorQuoteItem[];
  dependencies: DagEdge[];
  conditions: EditorCondition[];
  paymentSchedules: EditorScheduleItem[];
  totals: QuoteCalculationOutput;

  initNew: (defaults: { currencyIso: string; taxMode: TaxMode; taxRateBps: number; conditions: EditorCondition[] }) => void;
  loadFromQuote: (full: FullQuote) => void;
  applyTemplate: (tpl: FullServiceTemplate) => void;
  setHeader: (patch: Partial<Pick<QuoteEditorState, 'clientId' | 'projectName' | 'projectAddress' | 'currencyIso' | 'taxMode' | 'taxRateBps' | 'issuedAtUtc' | 'validityDays' | 'notes' | 'globalDiscountType' | 'globalDiscountBps' | 'globalDiscountFixedMinor'>>) => void;
  updateDimensionValue: (key: string, value: number, manualOverride?: boolean) => void;
  toggleItemIncluded: (itemId: string, included: boolean, reason?: string) => void;
  updateItemQuantityManual: (itemId: string, qty: number) => void;
  resolveRecalcWarning: (itemId: string, action: 'keep_manual' | 'apply_suggested') => void;
  substituteProduct: (itemId: string, product: ProductRow, priceMode: 'keep_current' | 'use_catalog') => void;
  updateItemPricing: (itemId: string, patch: Partial<Pick<EditorQuoteItem, 'appliedUnitPriceMinor' | 'lineDiscountType' | 'lineDiscountBps' | 'lineDiscountFixedMinor' | 'applyWaste' | 'wasteBps' | 'taxAffectation'>>) => void;
  addManualItem: (item: Omit<EditorQuoteItem, 'id' | 'displayOrder' | 'hasPendingRecalcWarning' | 'suggestedQuantity'>) => void;
  setConditions: (conditions: EditorCondition[]) => void;
  setPaymentSchedules: (schedules: EditorScheduleItem[]) => void;
  toDraftInput: () => QuoteDraftInput;
}

function computeTotals(
  items: EditorQuoteItem[],
  globalDiscountType: DiscountType,
  globalDiscountBps: number,
  globalDiscountFixedMinor: number,
  taxMode: TaxMode,
  taxRateBps: number
): QuoteCalculationOutput {
  return calculateQuoteFinancials({
    lines: items.map((i) => ({
      id: i.id,
      baseQuantity: i.baseQuantity,
      applyWaste: i.applyWaste,
      wasteBps: i.wasteBps,
      roundingMode: i.roundingMode,
      commercialStep: i.commercialStep,
      roundingDecimals: i.roundingDecimals,
      unitPriceMinor: i.appliedUnitPriceMinor,
      lineDiscountType: i.lineDiscountType,
      lineDiscountBps: i.lineDiscountBps,
      lineDiscountFixedMinor: i.lineDiscountFixedMinor,
      taxAffectation: i.taxAffectation,
      isIncluded: i.isIncluded,
      isEligibleForGlobalDiscount: i.isEligibleForGlobalDiscount,
    })),
    globalDiscountType,
    globalDiscountBps,
    globalDiscountFixedMinor,
    taxMode,
    taxRateBps,
  });
}

function recalculateVariablesAndItems(
  dimensions: EditorDimension[],
  items: EditorQuoteItem[],
  dependencies: DagEdge[]
): { dimensions: EditorDimension[]; items: EditorQuoteItem[] } {
  const vars: Record<string, number> = {};
  for (const d of dimensions) {
    vars[d.key] = d.value;
  }

  const nextDims = dimensions.map((d) => {
    if (!d.isDerived || d.isManualOverride || !d.formula) return d;
    try {
      const val = roundAwayFromZero(evaluateFormula(d.formula, vars), 4);
      vars[d.key] = val;
      return { ...d, value: val };
    } catch {
      return d;
    }
  });

  if (items.length === 0) return { dimensions: nextDims, items };

  const cascadeInput = items.map((i) => ({
    id: i.templateItemId ?? i.id,
    name: i.name,
    displayOrder: i.displayOrder,
    formula: i.formulaUsed,
    baseQuantity: i.baseQuantity,
    isIncluded: i.isIncluded,
    isQuantityManual: i.isQuantityManual,
    hasPendingRecalcWarning: i.hasPendingRecalcWarning,
    suggestedQuantity: i.suggestedQuantity,
  }));

  try {
    const evaluated = evaluateDagCascade(cascadeInput, dependencies, vars);
    const byId = new Map(evaluated.map((e) => [e.id, e]));
    const nextItems = items.map((item) => {
      const state = byId.get(item.templateItemId ?? item.id);
      if (!state) return item;
      return {
        ...item,
        baseQuantity: state.baseQuantity,
        isIncluded: state.isIncluded,
        hasPendingRecalcWarning: state.hasPendingRecalcWarning,
        suggestedQuantity: state.suggestedQuantity,
      };
    });
    return { dimensions: nextDims, items: nextItems };
  } catch {
    return { dimensions: nextDims, items };
  }
}

const emptyTotals = computeTotals([], 'NONE', 0, 0, 'IMPUESTO_ANADIDO', 1800);

export const useQuoteEditorStore = create<QuoteEditorState>((set, get) => ({
  quoteId: null,
  clientId: '',
  templateId: null,
  projectName: '',
  projectAddress: '',
  currencyIso: 'PEN',
  taxMode: 'IMPUESTO_ANADIDO',
  taxRateBps: 1800,
  issuedAtUtc: new Date().toISOString(),
  validityDays: 15,
  notes: '',
  isDemo: false,
  globalDiscountType: 'NONE',
  globalDiscountBps: 0,
  globalDiscountFixedMinor: 0,
  dimensions: [],
  items: [],
  dependencies: [],
  conditions: [],
  paymentSchedules: [],
  totals: emptyTotals,

  initNew: (defaults) => {
    set({
      quoteId: null,
      clientId: '',
      templateId: null,
      projectName: '',
      projectAddress: '',
      currencyIso: defaults.currencyIso,
      taxMode: defaults.taxMode,
      taxRateBps: defaults.taxRateBps,
      issuedAtUtc: new Date().toISOString(),
      validityDays: 15,
      notes: '',
      isDemo: false,
      globalDiscountType: 'NONE',
      globalDiscountBps: 0,
      globalDiscountFixedMinor: 0,
      dimensions: [],
      items: [],
      dependencies: [],
      conditions: defaults.conditions,
      paymentSchedules: [],
      totals: computeTotals([], 'NONE', 0, 0, defaults.taxMode, defaults.taxRateBps),
    });
  },

  loadFromQuote: (full) => {
    const items: EditorQuoteItem[] = full.items.map((i) => ({
      id: i.id,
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
      hasPendingRecalcWarning: false,
      suggestedQuantity: null,
      isEligibleForGlobalDiscount: i.isEligibleForGlobalDiscount,
      displayOrder: i.displayOrder,
    }));

    set({
      quoteId: full.quote.id,
      clientId: full.quote.clientId,
      templateId: full.quote.templateId,
      projectName: full.quote.projectName,
      projectAddress: full.quote.projectAddress ?? '',
      currencyIso: full.quote.currencyIso,
      taxMode: full.quote.taxMode as TaxMode,
      taxRateBps: full.quote.taxRateBps,
      issuedAtUtc: full.quote.issuedAtUtc,
      validityDays: full.quote.validityDays,
      notes: full.quote.notes ?? '',
      isDemo: full.quote.isDemo,
      globalDiscountType: full.quote.globalDiscountType as DiscountType,
      globalDiscountBps: full.quote.globalDiscountBps,
      globalDiscountFixedMinor: full.quote.globalDiscountMinor,
      dimensions: full.dimensions.map((d) => ({
        id: d.id,
        key: d.key,
        label: d.label,
        unit: d.unit,
        isDerived: d.isDerived,
        isManualOverride: d.isManualOverride,
        formula: d.formula,
        value: d.value,
        minValue: null,
        maxValue: null,
        displayOrder: d.displayOrder,
      })),
      items,
      dependencies: [],
      conditions: full.conditions,
      paymentSchedules: full.paymentSchedules,
      totals: computeTotals(
        items,
        full.quote.globalDiscountType as DiscountType,
        full.quote.globalDiscountBps,
        full.quote.globalDiscountMinor,
        full.quote.taxMode as TaxMode,
        full.quote.taxRateBps
      ),
    });
  },

  applyTemplate: (tpl) => {
    const rawDims: EditorDimension[] = tpl.variables.map((v) => ({
      id: uuidv7(),
      key: v.key,
      label: v.label,
      unit: v.unit,
      isDerived: v.isDerived,
      isManualOverride: false,
      formula: v.formula,
      value: v.defaultValue,
      minValue: v.minValue,
      maxValue: v.maxValue,
      displayOrder: v.displayOrder,
    }));

    const rawItems: EditorQuoteItem[] = tpl.items.map((ti) => ({
      id: uuidv7(),
      templateItemId: ti.id,
      productId: ti.productId,
      name: ti.name,
      conceptType: ti.conceptType,
      inclusionRule: ti.inclusionRule,
      unit: ti.unit,
      formulaUsed: ti.quantityFormula,
      baseQuantity: ti.defaultQuantity,
      applyWaste: ti.applyWaste,
      wasteBps: ti.wasteBps,
      roundingMode: ti.roundingMode as RoundingMode,
      commercialStep: ti.commercialStep,
      roundingDecimals: ti.roundingDecimals,
      catalogPurchasePriceMinor: 0,
      originalUnitPriceMinor: ti.defaultUnitPriceMinor,
      appliedUnitPriceMinor: ti.defaultUnitPriceMinor,
      lineDiscountType: 'NONE',
      lineDiscountBps: 0,
      lineDiscountFixedMinor: 0,
      taxAffectation: ti.taxAffectation as TaxAffectation,
      isIncluded: true,
      exclusionReason: null,
      isManual: false,
      isQuantityManual: false,
      hasPendingRecalcWarning: false,
      suggestedQuantity: null,
      isEligibleForGlobalDiscount: ti.isEligibleForGlobalDiscount,
      displayOrder: ti.displayOrder,
    }));

    const deps: DagEdge[] = tpl.dependencies.map((d) => ({
      sourceItemId: d.sourceItemId,
      dependentItemId: d.dependentItemId,
      relationType: d.relationType as DagEdge['relationType'],
      factorOrFormula: d.factorOrFormula,
      onOriginExcluded: d.updatePolicy as DagEdge['onOriginExcluded'],
    }));

    const { dimensions, items } = recalculateVariablesAndItems(rawDims, rawItems, deps);
    const s = get();
    set({
      templateId: tpl.template.id,
      isDemo: tpl.template.isDemo,
      dimensions,
      items,
      dependencies: deps,
      conditions:
        tpl.conditions.length > 0
          ? tpl.conditions.map((c) => ({ id: uuidv7(), title: c.title, body: c.body, displayOrder: c.displayOrder }))
          : s.conditions,
      totals: computeTotals(items, s.globalDiscountType, s.globalDiscountBps, s.globalDiscountFixedMinor, s.taxMode, s.taxRateBps),
    });
  },

  setHeader: (patch) => {
    const s = { ...get(), ...patch };
    set({
      ...patch,
      totals: computeTotals(s.items, s.globalDiscountType, s.globalDiscountBps, s.globalDiscountFixedMinor, s.taxMode, s.taxRateBps),
    });
  },

  updateDimensionValue: (key, value, manualOverride) => {
    const s = get();
    const updatedDims = s.dimensions.map((d) =>
      d.key === key
        ? { ...d, value, isManualOverride: manualOverride ?? d.isManualOverride }
        : d
    );
    const { dimensions, items } = recalculateVariablesAndItems(updatedDims, s.items, s.dependencies);
    set({
      dimensions,
      items,
      totals: computeTotals(items, s.globalDiscountType, s.globalDiscountBps, s.globalDiscountFixedMinor, s.taxMode, s.taxRateBps),
    });
  },

  toggleItemIncluded: (itemId, included, reason) => {
    const s = get();
    const toggled = s.items.map((i) =>
      i.id === itemId ? { ...i, isIncluded: included, exclusionReason: included ? null : (reason ?? null) } : i
    );
    const { dimensions, items } = recalculateVariablesAndItems(s.dimensions, toggled, s.dependencies);
    set({
      dimensions,
      items,
      totals: computeTotals(items, s.globalDiscountType, s.globalDiscountBps, s.globalDiscountFixedMinor, s.taxMode, s.taxRateBps),
    });
  },

  updateItemQuantityManual: (itemId, qty) => {
    const s = get();
    const updated = s.items.map((i) =>
      i.id === itemId
        ? { ...i, baseQuantity: Math.max(0, qty), isQuantityManual: true, hasPendingRecalcWarning: false, suggestedQuantity: null }
        : i
    );
    const { dimensions, items } = recalculateVariablesAndItems(s.dimensions, updated, s.dependencies);
    set({
      dimensions,
      items,
      totals: computeTotals(items, s.globalDiscountType, s.globalDiscountBps, s.globalDiscountFixedMinor, s.taxMode, s.taxRateBps),
    });
  },

  resolveRecalcWarning: (itemId, action) => {
    const s = get();
    const items = s.items.map((i) => {
      if (i.id !== itemId) return i;
      if (action === 'apply_suggested' && i.suggestedQuantity !== null) {
        return {
          ...i,
          baseQuantity: i.suggestedQuantity,
          isQuantityManual: false,
          hasPendingRecalcWarning: false,
          suggestedQuantity: null,
        };
      }
      return { ...i, hasPendingRecalcWarning: false, suggestedQuantity: null };
    });
    set({
      items,
      totals: computeTotals(items, s.globalDiscountType, s.globalDiscountBps, s.globalDiscountFixedMinor, s.taxMode, s.taxRateBps),
    });
  },

  substituteProduct: (itemId, product, priceMode) => {
    const s = get();
    const items = s.items.map((i) => {
      if (i.id !== itemId) return i;
      return {
        ...i,
        productId: product.id,
        name: product.name,
        unit: product.unit,
        catalogPurchasePriceMinor: product.purchasePriceMinor,
        appliedUnitPriceMinor: priceMode === 'use_catalog' ? product.salePriceMinor : i.appliedUnitPriceMinor,
      };
    });
    set({
      items,
      totals: computeTotals(items, s.globalDiscountType, s.globalDiscountBps, s.globalDiscountFixedMinor, s.taxMode, s.taxRateBps),
    });
  },

  updateItemPricing: (itemId, patch) => {
    const s = get();
    const items = s.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i));
    set({
      items,
      totals: computeTotals(items, s.globalDiscountType, s.globalDiscountBps, s.globalDiscountFixedMinor, s.taxMode, s.taxRateBps),
    });
  },

  addManualItem: (item) => {
    const s = get();
    const created: EditorQuoteItem = {
      ...item,
      id: uuidv7(),
      hasPendingRecalcWarning: false,
      suggestedQuantity: null,
      displayOrder: s.items.length + 1,
    };
    const items = [...s.items, created];
    set({
      items,
      totals: computeTotals(items, s.globalDiscountType, s.globalDiscountBps, s.globalDiscountFixedMinor, s.taxMode, s.taxRateBps),
    });
  },

  setConditions: (conditions) => set({ conditions }),
  setPaymentSchedules: (paymentSchedules) => set({ paymentSchedules }),

  toDraftInput: () => {
    const s = get();
    return {
      id: s.quoteId ?? undefined,
      clientId: s.clientId,
      templateId: s.templateId,
      projectName: s.projectName,
      projectAddress: s.projectAddress || null,
      currencyIso: s.currencyIso,
      taxMode: s.taxMode,
      taxRateBps: s.taxRateBps,
      globalDiscountType: s.globalDiscountType,
      globalDiscountBps: s.globalDiscountBps,
      globalDiscountFixedMinor: s.globalDiscountFixedMinor,
      issuedAtUtc: s.issuedAtUtc,
      validityDays: s.validityDays,
      notes: s.notes || null,
      isDemo: s.isDemo,
      dimensions: s.dimensions,
      items: s.items,
      conditions: s.conditions,
      paymentSchedules: s.paymentSchedules,
    };
  },
}));
