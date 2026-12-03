import { roundAwayFromZero } from '@/services/calculator/ast/evaluator';

export interface DenominationConfig {
  denominationMinor: number;
  label: string;
}

export const PEN_DENOMINATIONS: DenominationConfig[] = [
  { denominationMinor: 20000, label: 'S/ 200.00' },
  { denominationMinor: 10000, label: 'S/ 100.00' },
  { denominationMinor: 5000, label: 'S/ 50.00' },
  { denominationMinor: 2000, label: 'S/ 20.00' },
  { denominationMinor: 1000, label: 'S/ 10.00' },
  { denominationMinor: 500, label: 'S/ 5.00' },
  { denominationMinor: 200, label: 'S/ 2.00' },
  { denominationMinor: 100, label: 'S/ 1.00' },
  { denominationMinor: 50, label: 'S/ 0.50' },
  { denominationMinor: 20, label: 'S/ 0.20' },
  { denominationMinor: 10, label: 'S/ 0.10' },
];

export const USD_DENOMINATIONS: DenominationConfig[] = [
  { denominationMinor: 10000, label: '$ 100.00' },
  { denominationMinor: 5000, label: '$ 50.00' },
  { denominationMinor: 2000, label: '$ 20.00' },
  { denominationMinor: 1000, label: '$ 10.00' },
  { denominationMinor: 500, label: '$ 5.00' },
  { denominationMinor: 100, label: '$ 1.00' },
];

export function getDenominationsForCurrency(currencyIso: string): DenominationConfig[] {
  return currencyIso === 'USD' ? USD_DENOMINATIONS : PEN_DENOMINATIONS;
}

export function calculateArqueo(
  openingAmountMinor: number,
  totalInflowsMinor: number,
  totalOutflowsMinor: number,
  declaredClosingAmountMinor: number,
  closingNotes?: string | null
): { expectedClosingAmountMinor: number; declaredClosingAmountMinor: number; discrepancyMinor: number } {
  const expectedClosingAmountMinor = openingAmountMinor + totalInflowsMinor - totalOutflowsMinor;
  const discrepancyMinor = declaredClosingAmountMinor - expectedClosingAmountMinor;
  if (discrepancyMinor !== 0 && (!closingNotes || closingNotes.trim().length === 0)) {
    throw new Error('CLOSING_NOTES_REQUIRED_ON_DISCREPANCY: Ingresa una nota explicativa cuando hay diferencia en el arqueo.');
  }
  return { expectedClosingAmountMinor, declaredClosingAmountMinor, discrepancyMinor };
}

export interface ProjectProfitabilitySummary {
  quotedTotalMinor: number;
  estimatedCatalogCostMinor: number;
  totalCollectedMinor: number;
  receivableMinor: number;
  netInvoicedMinor: number;
  pendingToInvoiceMinor: number;
  realExpenseMinor: number;
  projectCashFlowMinor: number;
  projectedProfitMinor: number;
  realMarginPercent: number;
  costDeviationMinor: number;
}

export function calculateProjectProfitability(
  quotedTotalMinor: number,
  estimatedCatalogCostMinor: number,
  totalCollectedMinor: number,
  netInvoicedMinor: number,
  realExpenseMinor: number
): ProjectProfitabilitySummary {
  const receivableMinor = quotedTotalMinor - totalCollectedMinor;
  const pendingToInvoiceMinor = quotedTotalMinor - netInvoicedMinor;
  const projectCashFlowMinor = totalCollectedMinor - realExpenseMinor;
  const projectedProfitMinor = quotedTotalMinor - realExpenseMinor;
  const realMarginPercent =
    quotedTotalMinor > 0 ? roundAwayFromZero((projectedProfitMinor / quotedTotalMinor) * 100, 2) : 0;
  const costDeviationMinor = realExpenseMinor - estimatedCatalogCostMinor;

  return {
    quotedTotalMinor,
    estimatedCatalogCostMinor,
    totalCollectedMinor,
    receivableMinor,
    netInvoicedMinor,
    pendingToInvoiceMinor,
    realExpenseMinor,
    projectCashFlowMinor,
    projectedProfitMinor,
    realMarginPercent,
    costDeviationMinor,
  };
}
