import { describe, expect, it } from '@jest/globals';

import { formatMoneyMinor } from '@/domain/currency';
import { evaluateFormula, FormulaError } from '@/services/calculator/ast/evaluator';
import { DagCycleError, evaluateDagCascade, sortTopologically } from '@/services/calculator/dag';
import { calculateQuoteFinancials } from '@/services/calculator/financial';

describe('Fase 2: Motor AST, DAG y Finanzas (paridad exacta TS <-> C#)', () => {
  it('AST: CEIL_STEP(46.90 * 1.10, 6) = 54', () => {
    expect(evaluateFormula('CEIL_STEP(46.90 * 1.10, 6)', {})).toBe(54);
  });

  it('AST: IF con evaluacion perezosa no falla por division entre cero en rama no elegida', () => {
    expect(evaluateFormula('IF(ancho > 5, ancho * largo / 0, 10)', { ancho: 4, largo: 6 })).toBe(10);
  });

  it('AST: rechaza division por cero y expresiones inseguras como eval/process', () => {
    expect(() => evaluateFormula('ancho / 0', { ancho: 4 })).toThrow(FormulaError);
    try {
      evaluateFormula('ancho / 0', { ancho: 4 });
    } catch (err) {
      expect((err as FormulaError).errorCode).toBe('DIVISION_BY_ZERO');
    }

    try {
      evaluateFormula('eval + 1', { ancho: 4 });
    } catch (err) {
      expect((err as FormulaError).errorCode).toBe('UNKNOWN_IDENTIFIER');
    }

    try {
      evaluateFormula('process * 2', { ancho: 4 });
    } catch (err) {
      expect((err as FormulaError).errorCode).toBe('UNKNOWN_IDENTIFIER');
    }
  });

  it('DAG: detecta ciclo A -> B -> C -> A con CIRCULAR_DEPENDENCY_DETECTED', () => {
    expect(() =>
      sortTopologically(
        [
          { id: 'a', name: 'A', displayOrder: 1 },
          { id: 'b', name: 'B', displayOrder: 2 },
          { id: 'c', name: 'C', displayOrder: 3 },
        ],
        [
          { sourceItemId: 'a', dependentItemId: 'b', relationType: 'OBLIGATORIA' },
          { sourceItemId: 'b', dependentItemId: 'c', relationType: 'OBLIGATORIA' },
          { sourceItemId: 'c', dependentItemId: 'a', relationType: 'OBLIGATORIA' },
        ]
      )
    ).toThrow(DagCycleError);
  });

  it('Parcial: 2 puertas -> 1 puerta protege cerradura manual = 3 y sugiere 1', () => {
    const res = evaluateDagCascade(
      [
        {
          id: 'puertas',
          name: 'Puertas',
          displayOrder: 1,
          formula: 'num_puertas',
          baseQuantity: 2,
          isIncluded: true,
          isQuantityManual: false,
          hasPendingRecalcWarning: false,
          suggestedQuantity: null,
        },
        {
          id: 'bisagras',
          name: 'Bisagras',
          displayOrder: 2,
          baseQuantity: 6,
          isIncluded: true,
          isQuantityManual: false,
          hasPendingRecalcWarning: false,
          suggestedQuantity: null,
        },
        {
          id: 'cerradura',
          name: 'Cerradura',
          displayOrder: 3,
          baseQuantity: 3,
          isIncluded: true,
          isQuantityManual: true,
          hasPendingRecalcWarning: false,
          suggestedQuantity: null,
        },
      ],
      [
        { sourceItemId: 'puertas', dependentItemId: 'bisagras', relationType: 'OBLIGATORIA', factorOrFormula: 'origen_cantidad * 3' },
        { sourceItemId: 'puertas', dependentItemId: 'cerradura', relationType: 'OBLIGATORIA', factorOrFormula: 'origen_cantidad * 1' },
      ],
      { num_puertas: 1 }
    );

    const bisagras = res.find((r) => r.id === 'bisagras')!;
    const cerradura = res.find((r) => r.id === 'cerradura')!;
    expect(bisagras.baseQuantity).toBe(3);
    expect(cerradura.baseQuantity).toBe(3);
    expect(cerradura.hasPendingRecalcWarning).toBe(true);
    expect(cerradura.suggestedQuantity).toBe(1);
  });

  it('Finanzas: subtotal 100000, desc 10%, transporte 20000, IGV 18% -> 110000 / 19800 / 129800', () => {
    const out = calculateQuoteFinancials({
      lines: [
        {
          id: '1',
          baseQuantity: 1,
          applyWaste: false,
          wasteBps: 0,
          roundingMode: 'NONE',
          unitPriceMinor: 100_000,
          lineDiscountType: 'NONE',
          lineDiscountBps: 0,
          lineDiscountFixedMinor: 0,
          taxAffectation: 'GRAVADO',
          isIncluded: true,
          isEligibleForGlobalDiscount: true,
        },
        {
          id: '2',
          baseQuantity: 1,
          applyWaste: false,
          wasteBps: 0,
          roundingMode: 'NONE',
          unitPriceMinor: 20_000,
          lineDiscountType: 'NONE',
          lineDiscountBps: 0,
          lineDiscountFixedMinor: 0,
          taxAffectation: 'GRAVADO',
          isIncluded: true,
          isEligibleForGlobalDiscount: false,
        },
      ],
      globalDiscountType: 'PERCENT',
      globalDiscountBps: 1000,
      globalDiscountFixedMinor: 0,
      taxMode: 'IMPUESTO_ANADIDO',
      taxRateBps: 1800,
    });

    expect(out.globalDiscountMinor).toBe(10_000);
    expect(out.taxableBaseMinor).toBe(110_000);
    expect(out.taxAmountMinor).toBe(19_800);
    expect(out.totalFinalMinor).toBe(129_800);
  });

  it('Finanzas: impuesto incluido 18% sobre 118000 -> base 100000, IGV 18000, total 118000', () => {
    const out = calculateQuoteFinancials({
      lines: [
        {
          id: '1',
          baseQuantity: 1,
          applyWaste: false,
          wasteBps: 0,
          roundingMode: 'NONE',
          unitPriceMinor: 118_000,
          lineDiscountType: 'NONE',
          lineDiscountBps: 0,
          lineDiscountFixedMinor: 0,
          taxAffectation: 'GRAVADO',
          isIncluded: true,
          isEligibleForGlobalDiscount: true,
        },
      ],
      globalDiscountType: 'NONE',
      globalDiscountBps: 0,
      globalDiscountFixedMinor: 0,
      taxMode: 'IMPUESTO_INCLUIDO',
      taxRateBps: 1800,
    });

    expect(out.taxableBaseMinor).toBe(100_000);
    expect(out.taxAmountMinor).toBe(18_000);
    expect(out.totalFinalMinor).toBe(118_000);
  });

  it('Moneda 0 decimales (CLP): 45000 sin decimales', () => {
    const out = calculateQuoteFinancials({
      lines: [
        {
          id: '1',
          baseQuantity: 1,
          applyWaste: false,
          wasteBps: 0,
          roundingMode: 'NONE',
          unitPriceMinor: 45_000,
          lineDiscountType: 'NONE',
          lineDiscountBps: 0,
          lineDiscountFixedMinor: 0,
          taxAffectation: 'GRAVADO',
          isIncluded: true,
          isEligibleForGlobalDiscount: true,
        },
      ],
      globalDiscountType: 'NONE',
      globalDiscountBps: 0,
      globalDiscountFixedMinor: 0,
      taxMode: 'SIN_IMPUESTO',
      taxRateBps: 0,
    });
    expect(out.totalFinalMinor).toBe(45_000);
    expect(formatMoneyMinor(out.totalFinalMinor, 'CLP')).toBe('$ 45,000');
  });
});
