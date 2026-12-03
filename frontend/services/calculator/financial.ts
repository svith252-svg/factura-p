import type { TaxAffectation, TaxMode } from '@/domain/schemas/masters';
import { roundAwayFromZero } from '@/services/calculator/ast/evaluator';

export type RoundingMode = 'NONE' | 'CEIL_INT' | 'CEIL_STEP' | 'FIXED_DECIMALS';
export type DiscountType = 'NONE' | 'PERCENT' | 'FIXED';

export interface LineCalculationInput {
  id: string;
  baseQuantity: number;
  applyWaste: boolean;
  wasteBps: number;
  roundingMode: RoundingMode;
  commercialStep?: number | null;
  roundingDecimals?: number | null;
  unitPriceMinor: number;
  lineDiscountType: DiscountType;
  lineDiscountBps: number;
  lineDiscountFixedMinor: number;
  taxAffectation: TaxAffectation;
  isIncluded: boolean;
  isEligibleForGlobalDiscount: boolean;
}

export interface LineCalculationOutput {
  id: string;
  baseQuantity: number;
  quantityWithWaste: number;
  wasteAdditionalQty: number;
  finalQuantity: number;
  lineGrossMinor: number;
  lineDiscountMinor: number;
  lineNetMinor: number;
  taxAffectation: TaxAffectation;
  isIncluded: boolean;
  isEligibleForGlobalDiscount: boolean;
}

export interface QuoteCalculationInput {
  lines: LineCalculationInput[];
  globalDiscountType: DiscountType;
  globalDiscountBps: number;
  globalDiscountFixedMinor: number;
  taxMode: TaxMode;
  taxRateBps: number;
}

export interface QuoteCalculationOutput {
  lines: LineCalculationOutput[];
  eligibleSubtotalMinor: number;
  nonEligibleChargesMinor: number;
  lineDiscountTotalMinor: number;
  globalDiscountMinor: number;
  taxableNetMinor: number;
  exemptNetMinor: number;
  unaffectedNetMinor: number;
  taxableBaseMinor: number;
  taxAmountMinor: number;
  totalFinalMinor: number;
}

/**
 * Redondeo Half-Away-From-Zero exacto usando BigInt sobre fraccion (num / den) con den > 0.
 */
function roundFractionAwayFromZero(num: bigint, den: bigint): number {
  if (den <= 0n) throw new Error('El denominador debe ser mayor a cero.');
  if (num === 0n) return 0;
  const negative = num < 0n;
  const absNum = negative ? -num : num;
  const quotient = absNum / den;
  const remainder = absNum % den;
  const rounded = remainder * 2n >= den ? quotient + 1n : quotient;
  return Number(negative ? -rounded : rounded);
}

/**
 * Convierte un decimal con hasta 4 decimales a numerador entero escalado por 10,000.
 */
function scaleQty4(qty: number): bigint {
  return BigInt(Math.round(roundAwayFromZero(qty, 4) * 10_000));
}

function applyCommercialRounding(
  qty: number,
  mode: RoundingMode,
  step?: number | null,
  decimals?: number | null
): number {
  switch (mode) {
    case 'NONE':
      return qty;
    case 'CEIL_INT':
      return Math.ceil(qty);
    case 'CEIL_STEP': {
      if (!step || step <= 0) {
        throw new Error('INVALID_COMMERCIAL_STEP: El paso comercial debe ser mayor a cero.');
      }
      return roundAwayFromZero(Math.ceil(roundAwayFromZero(qty / step, 8)) * step, 4);
    }
    case 'FIXED_DECIMALS': {
      const dec = Math.max(0, Math.min(4, decimals ?? 2));
      return roundAwayFromZero(qty, dec);
    }
  }
}

function prorateGlobalDiscount(
  globalDiscountMinor: number,
  eligibleSubtotal: number,
  buckets: Record<TaxAffectation, number>
): Record<TaxAffectation, number> {
  const result: Record<TaxAffectation, number> = {
    GRAVADO: 0,
    EXONERADO: 0,
    INAFECTO: 0,
  };
  if (globalDiscountMinor === 0 || eligibleSubtotal === 0) return result;

  let assigned = 0;
  let largestBucket: TaxAffectation | null = null;
  let largestAmount = -1;

  for (const aff of ['GRAVADO', 'EXONERADO', 'INAFECTO'] as const) {
    const amount = buckets[aff];
    if (amount <= 0) continue;
    const share = roundFractionAwayFromZero(BigInt(globalDiscountMinor) * BigInt(amount), BigInt(eligibleSubtotal));
    result[aff] = share;
    assigned += share;
    if (amount > largestAmount) {
      largestAmount = amount;
      largestBucket = aff;
    }
  }

  const remainder = globalDiscountMinor - assigned;
  if (remainder !== 0 && largestBucket) {
    result[largestBucket] += remainder;
  }

  return result;
}

/**
 * Motor financiero unico en unidades menores con paridad exacta al centavo frente a C#.
 */
export function calculateQuoteFinancials(input: QuoteCalculationInput): QuoteCalculationOutput {
  const lineOutputs: LineCalculationOutput[] = [];
  let eligibleSubtotal = 0;
  let nonEligibleCharges = 0;
  let lineDiscountTotal = 0;

  const bucketsBeforeGlobal: Record<TaxAffectation, number> = {
    GRAVADO: 0,
    EXONERADO: 0,
    INAFECTO: 0,
  };
  const nonEligibleBuckets: Record<TaxAffectation, number> = {
    GRAVADO: 0,
    EXONERADO: 0,
    INAFECTO: 0,
  };

  for (const line of input.lines) {
    if (line.baseQuantity < 0) throw new Error('NEGATIVE_QUANTITY_FORBIDDEN');
    if (line.unitPriceMinor < 0) throw new Error('NEGATIVE_PRICE_FORBIDDEN');

    const baseQty = roundAwayFromZero(line.baseQuantity, 4);
    let qtyWithWaste = baseQty;
    let wasteAdditional = 0;

    if (line.applyWaste && line.wasteBps > 0) {
      qtyWithWaste = roundAwayFromZero(baseQty * (1 + line.wasteBps / 10_000), 4);
      wasteAdditional = roundAwayFromZero(qtyWithWaste - baseQty, 4);
    }

    const finalQty = applyCommercialRounding(qtyWithWaste, line.roundingMode, line.commercialStep, line.roundingDecimals);
    const lineGrossMinor = roundFractionAwayFromZero(scaleQty4(finalQty) * BigInt(line.unitPriceMinor), 10_000n);

    let lineDiscountMinor = 0;
    if (line.lineDiscountType === 'PERCENT') {
      lineDiscountMinor = roundFractionAwayFromZero(BigInt(lineGrossMinor) * BigInt(line.lineDiscountBps), 10_000n);
    } else if (line.lineDiscountType === 'FIXED') {
      lineDiscountMinor = line.lineDiscountFixedMinor;
    }

    if (lineDiscountMinor < 0 || lineDiscountMinor > lineGrossMinor) {
      throw new Error('INVALID_LINE_DISCOUNT');
    }

    const lineNetMinor = lineGrossMinor - lineDiscountMinor;

    lineOutputs.push({
      id: line.id,
      baseQuantity: baseQty,
      quantityWithWaste: qtyWithWaste,
      wasteAdditionalQty: wasteAdditional,
      finalQuantity: finalQty,
      lineGrossMinor,
      lineDiscountMinor,
      lineNetMinor,
      taxAffectation: line.taxAffectation,
      isIncluded: line.isIncluded,
      isEligibleForGlobalDiscount: line.isEligibleForGlobalDiscount,
    });

    if (!line.isIncluded) continue;

    lineDiscountTotal += lineDiscountMinor;
    if (line.isEligibleForGlobalDiscount) {
      eligibleSubtotal += lineNetMinor;
      bucketsBeforeGlobal[line.taxAffectation] += lineNetMinor;
    } else {
      nonEligibleCharges += lineNetMinor;
      nonEligibleBuckets[line.taxAffectation] += lineNetMinor;
    }
  }

  let globalDiscountMinor = 0;
  if (input.globalDiscountType === 'PERCENT') {
    globalDiscountMinor = roundFractionAwayFromZero(BigInt(eligibleSubtotal) * BigInt(input.globalDiscountBps), 10_000n);
  } else if (input.globalDiscountType === 'FIXED') {
    globalDiscountMinor = input.globalDiscountFixedMinor;
  }

  if (globalDiscountMinor < 0 || globalDiscountMinor > eligibleSubtotal) {
    throw new Error('INVALID_GLOBAL_DISCOUNT');
  }

  const discountPerBucket = prorateGlobalDiscount(globalDiscountMinor, eligibleSubtotal, bucketsBeforeGlobal);

  const taxableNet = bucketsBeforeGlobal.GRAVADO - discountPerBucket.GRAVADO + nonEligibleBuckets.GRAVADO;
  const exemptNet = bucketsBeforeGlobal.EXONERADO - discountPerBucket.EXONERADO + nonEligibleBuckets.EXONERADO;
  const unaffectedNet = bucketsBeforeGlobal.INAFECTO - discountPerBucket.INAFECTO + nonEligibleBuckets.INAFECTO;

  let taxableBase = taxableNet;
  let taxAmount = 0;
  let totalFinal = 0;

  if (input.taxMode === 'SIN_IMPUESTO') {
    taxableBase = taxableNet;
    taxAmount = 0;
    totalFinal = taxableNet + exemptNet + unaffectedNet;
  } else if (input.taxMode === 'IMPUESTO_ANADIDO') {
    taxableBase = taxableNet;
    taxAmount = roundFractionAwayFromZero(BigInt(taxableNet) * BigInt(input.taxRateBps), 10_000n);
    totalFinal = taxableNet + exemptNet + unaffectedNet + taxAmount;
  } else if (input.taxMode === 'IMPUESTO_INCLUIDO') {
    taxableBase = roundFractionAwayFromZero(BigInt(taxableNet) * 10_000n, BigInt(10_000 + input.taxRateBps));
    taxAmount = taxableNet - taxableBase;
    totalFinal = taxableNet + exemptNet + unaffectedNet;
  }

  return {
    lines: lineOutputs,
    eligibleSubtotalMinor: eligibleSubtotal,
    nonEligibleChargesMinor: nonEligibleCharges,
    lineDiscountTotalMinor: lineDiscountTotal,
    globalDiscountMinor,
    taxableNetMinor: taxableNet,
    exemptNetMinor: exemptNet,
    unaffectedNetMinor: unaffectedNet,
    taxableBaseMinor: taxableBase,
    taxAmountMinor: taxAmount,
    totalFinalMinor: totalFinal,
  };
}
