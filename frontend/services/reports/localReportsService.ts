import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { and, desc, eq, isNull } from 'drizzle-orm';

import { db } from '@/database/client';
import {
  isInflowMovementType,
  listAccountsWithBalance,
  listLocalReceivables,
} from '@/database/repositories/cashflowRepository';
import {
  cashMovements,
  clients,
  quoteItems,
  quotes,
  receipts,
} from '@/database/schema';
import {
  calculateProjectProfitability,
  type ProjectProfitabilitySummary,
} from '@/services/cashflow/cashMath';

export interface CurrencyAmountItem {
  currencyIso: string;
  amountMinor: number;
}

export interface LocalDashboardData {
  quotesByStatus: Array<{ status: string; count: number }>;
  balancesByCurrency: CurrencyAmountItem[];
  pendingReceivablesByCurrency: CurrencyAmountItem[];
  overdueInstallmentsCount: number;
  monthlySalesByCurrency: CurrencyAmountItem[];
  monthlyReceiptsCount: number;
}

export interface LocalQuotesReport {
  totalQuotes: number;
  acceptedCount: number;
  acceptanceRatePercent: number;
  byStatus: Array<{ status: string; count: number }>;
  totalByCurrency: CurrencyAmountItem[];
  rows: Array<{
    id: string;
    code: string;
    projectName: string;
    clientName: string;
    status: string;
    currencyIso: string;
    totalFinalMinor: number;
    issuedAtUtc: string;
  }>;
}

export interface LocalCashFlowReportSection {
  currencyIso: string;
  realInflowsMinor: number;
  realOutflowsMinor: number;
  realNetCashFlowMinor: number;
  projectedReceivablesMinor: number;
  overdueProjectedMinor: number;
}

export interface LocalProjectProfitabilityRow {
  quoteId: string;
  code: string;
  projectName: string;
  clientName: string;
  currencyIso: string;
  summary: ProjectProfitabilitySummary;
}

export interface LocalSalesLedgerRow {
  id: string;
  number: string;
  documentType: string;
  issuedAtUtc: string;
  clientDocumentType: string;
  clientDocumentNumber: string | null;
  clientName: string;
  currencyIso: string;
  taxableAmountMinor: number;
  taxAmountMinor: number;
  totalAmountMinor: number;
  status: string;
  taxStatus: string;
}

export async function getLocalDashboardData(companyId: string): Promise<LocalDashboardData> {
  const now = new Date();
  const monthPrefix = now.toISOString().slice(0, 7);

  const [quoteList, accounts, receivables, receiptList] = await Promise.all([
    db.select().from(quotes).where(and(eq(quotes.companyId, companyId), isNull(quotes.deletedAtUtc))),
    listAccountsWithBalance(companyId),
    listLocalReceivables(companyId),
    db.select().from(receipts).where(and(eq(receipts.companyId, companyId), isNull(receipts.deletedAtUtc))),
  ]);

  const statusMap = new Map<string, number>();
  for (const q of quoteList) {
    statusMap.set(q.status, (statusMap.get(q.status) ?? 0) + 1);
  }

  const balMap = new Map<string, number>();
  for (const a of accounts) {
    if (!a.isActive) continue;
    balMap.set(a.currencyIso, (balMap.get(a.currencyIso) ?? 0) + a.currentBalanceMinor);
  }

  const recvMap = new Map<string, number>();
  let overdueCount = 0;
  for (const r of receivables) {
    const iso = r.quote?.currencyIso ?? 'PEN';
    recvMap.set(iso, (recvMap.get(iso) ?? 0) + r.balanceMinor);
    if (r.isOverdue) overdueCount++;
  }

  const salesMap = new Map<string, number>();
  let monthRecsCount = 0;
  for (const rec of receiptList) {
    if (!rec.issuedAtUtc.startsWith(monthPrefix)) continue;
    if (rec.status !== 'EMITIDO' && rec.status !== 'ANULADO_POR_NC' && rec.status !== 'PENDIENTE_EMISION_OFICIAL') continue;
    monthRecsCount++;
    const sign = rec.documentType === 'NOTA_CREDITO' ? -rec.totalAmountMinor : rec.totalAmountMinor;
    salesMap.set(rec.currencyIso, (salesMap.get(rec.currencyIso) ?? 0) + sign);
  }

  return {
    quotesByStatus: Array.from(statusMap.entries()).map(([status, count]) => ({ status, count })),
    balancesByCurrency: Array.from(balMap.entries()).map(([currencyIso, amountMinor]) => ({ currencyIso, amountMinor })),
    pendingReceivablesByCurrency: Array.from(recvMap.entries()).map(([currencyIso, amountMinor]) => ({ currencyIso, amountMinor })),
    overdueInstallmentsCount: overdueCount,
    monthlySalesByCurrency: Array.from(salesMap.entries()).map(([currencyIso, amountMinor]) => ({ currencyIso, amountMinor })),
    monthlyReceiptsCount: monthRecsCount,
  };
}

export async function getLocalQuotesReport(companyId: string, fromIso?: string, toIso?: string): Promise<LocalQuotesReport> {
  const [quoteList, clientList] = await Promise.all([
    db.select().from(quotes).where(and(eq(quotes.companyId, companyId), isNull(quotes.deletedAtUtc))).orderBy(desc(quotes.issuedAtUtc)),
    db.select().from(clients).where(eq(clients.companyId, companyId)),
  ]);
  const clientMap = new Map(clientList.map((c) => [c.id, c.name]));

  const filtered = quoteList.filter((q) => {
    if (fromIso && q.issuedAtUtc < fromIso) return false;
    if (toIso && q.issuedAtUtc > toIso) return false;
    return true;
  });

  const accepted = filtered.filter((q) => q.status === 'ACEPTADO').length;
  const statusMap = new Map<string, number>();
  const curMap = new Map<string, number>();
  for (const q of filtered) {
    statusMap.set(q.status, (statusMap.get(q.status) ?? 0) + 1);
    curMap.set(q.currencyIso, (curMap.get(q.currencyIso) ?? 0) + q.totalFinalMinor);
  }

  return {
    totalQuotes: filtered.length,
    acceptedCount: accepted,
    acceptanceRatePercent: filtered.length > 0 ? Math.round((accepted / filtered.length) * 10000) / 100 : 0,
    byStatus: Array.from(statusMap.entries()).map(([status, count]) => ({ status, count })),
    totalByCurrency: Array.from(curMap.entries()).map(([currencyIso, amountMinor]) => ({ currencyIso, amountMinor })),
    rows: filtered.map((q) => ({
      id: q.id,
      code: q.quoteNumber ?? q.localCode,
      projectName: q.projectName,
      clientName: clientMap.get(q.clientId) ?? 'Cliente',
      status: q.status,
      currencyIso: q.currencyIso,
      totalFinalMinor: q.totalFinalMinor,
      issuedAtUtc: q.issuedAtUtc,
    })),
  };
}

export async function getLocalCashFlowReport(
  companyId: string,
  fromIso?: string,
  toIso?: string
): Promise<LocalCashFlowReportSection[]> {
  const [movs, receivables] = await Promise.all([
    db.select().from(cashMovements).where(and(eq(cashMovements.companyId, companyId), isNull(cashMovements.deletedAtUtc))),
    listLocalReceivables(companyId),
  ]);

  const filteredMovs = movs.filter((m) => {
    if (fromIso && m.occurredAtUtc < fromIso) return false;
    if (toIso && m.occurredAtUtc > toIso) return false;
    return true;
  });

  const currencies = new Set<string>();
  for (const m of filteredMovs) currencies.add(m.currencyIso);
  for (const r of receivables) currencies.add(r.quote?.currencyIso ?? 'PEN');

  return Array.from(currencies)
    .sort()
    .map((iso) => {
      const mIso = filteredMovs.filter((m) => m.currencyIso === iso);
      const realIn = mIso
        .filter((m) => m.movementType === 'INGRESO' || m.movementType === 'AJUSTE_SOBRANTE')
        .reduce((a, b) => a + b.amountMinor, 0);
      const realOut = mIso
        .filter((m) => m.movementType === 'EGRESO' || m.movementType === 'AJUSTE_FALTANTE')
        .reduce((a, b) => a + b.amountMinor, 0);
      const rIso = receivables.filter((r) => (r.quote?.currencyIso ?? 'PEN') === iso);
      const proj = rIso.reduce((a, b) => a + b.balanceMinor, 0);
      const over = rIso.filter((r) => r.isOverdue).reduce((a, b) => a + b.balanceMinor, 0);
      return {
        currencyIso: iso,
        realInflowsMinor: realIn,
        realOutflowsMinor: realOut,
        realNetCashFlowMinor: realIn - realOut,
        projectedReceivablesMinor: proj,
        overdueProjectedMinor: over,
      };
    });
}

export async function getLocalProjectProfitabilityReport(companyId: string): Promise<LocalProjectProfitabilityRow[]> {
  const [quoteList, clientList, allItems, allMovs, allRecs] = await Promise.all([
    db.select().from(quotes).where(and(eq(quotes.companyId, companyId), isNull(quotes.deletedAtUtc))).orderBy(desc(quotes.updatedAtUtc)),
    db.select().from(clients).where(eq(clients.companyId, companyId)),
    db.select().from(quoteItems),
    db.select().from(cashMovements).where(and(eq(cashMovements.companyId, companyId), isNull(cashMovements.deletedAtUtc))),
    db.select().from(receipts).where(and(eq(receipts.companyId, companyId), isNull(receipts.deletedAtUtc))),
  ]);

  const clientMap = new Map(clientList.map((c) => [c.id, c.name]));

  return quoteList.map((q) => {
    const estCost = allItems
      .filter((i) => i.quoteId === q.id && i.isIncluded)
      .reduce((acc, i) => acc + Math.round(i.finalQuantity * i.catalogPurchasePriceMinor), 0);

    const qMovs = allMovs.filter((m) => m.quoteId === q.id);
    const collected = qMovs
      .filter((m) => isInflowMovementType(m.movementType) && m.movementType === 'INGRESO')
      .reduce((acc, m) => acc + (m.appliedQuoteAmountMinor ?? m.amountMinor), 0);
    const realExp = qMovs
      .filter((m) => m.movementType === 'EGRESO')
      .reduce((acc, m) => acc + (m.appliedQuoteAmountMinor ?? m.amountMinor), 0);

    const qRecs = allRecs.filter(
      (r) => r.quoteId === q.id && (r.status === 'EMITIDO' || r.status === 'ANULADO_POR_NC' || r.status === 'PENDIENTE_EMISION_OFICIAL')
    );
    const grossInv = qRecs
      .filter((r) => r.documentType === 'BOLETA' || r.documentType === 'FACTURA' || r.documentType === 'NOTA_VENTA')
      .reduce((acc, r) => acc + r.totalAmountMinor, 0);
    const cns = qRecs
      .filter((r) => r.documentType === 'NOTA_CREDITO')
      .reduce((acc, r) => acc + r.totalAmountMinor, 0);

    return {
      quoteId: q.id,
      code: q.quoteNumber ?? q.localCode,
      projectName: q.projectName,
      clientName: clientMap.get(q.clientId) ?? 'Cliente',
      currencyIso: q.currencyIso,
      summary: calculateProjectProfitability(q.totalFinalMinor, estCost, collected, grossInv - cns, realExp),
    };
  });
}

export async function getLocalSalesLedgerReport(companyId: string, fromIso?: string, toIso?: string): Promise<LocalSalesLedgerRow[]> {
  const recs = await db
    .select()
    .from(receipts)
    .where(and(eq(receipts.companyId, companyId), isNull(receipts.deletedAtUtc)))
    .orderBy(desc(receipts.issuedAtUtc));

  return recs
    .filter((r) => (!fromIso || r.issuedAtUtc >= fromIso) && (!toIso || r.issuedAtUtc <= toIso))
    .map((r) => ({
      id: r.id,
      number: r.fullNumber ?? r.localReceiptCode,
      documentType: r.documentType,
      issuedAtUtc: r.issuedAtUtc,
      clientDocumentType: r.clientDocumentType,
      clientDocumentNumber: r.clientDocumentNumber,
      clientName: r.clientName,
      currencyIso: r.currencyIso,
      taxableAmountMinor: r.taxableAmountMinor,
      taxAmountMinor: r.taxAmountMinor,
      totalAmountMinor: r.totalAmountMinor,
      status: r.status,
      taxStatus: r.taxStatus,
    }));
}

export function buildSalesLedgerCsv(rows: LocalSalesLedgerRow[]): string {
  const esc = (v: string | number | null | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = ['Numero', 'Tipo', 'FechaEmisionUTC', 'DocCliente', 'NombreCliente', 'Moneda', 'BaseMenor', 'ImpuestoMenor', 'TotalMenor', 'Estado', 'EstadoTributario'].join(',');
  const lines = rows.map((r) =>
    [
      esc(r.number),
      esc(r.documentType),
      esc(r.issuedAtUtc),
      esc(`${r.clientDocumentType}:${r.clientDocumentNumber ?? ''}`),
      esc(r.clientName),
      esc(r.currencyIso),
      r.taxableAmountMinor,
      r.taxAmountMinor,
      r.totalAmountMinor,
      esc(r.status),
      esc(r.taxStatus),
    ].join(',')
  );
  return [header, ...lines].join('\n');
}

export async function shareSalesLedgerFile(rows: LocalSalesLedgerRow[], format: 'csv' | 'json'): Promise<string> {
  const content = format === 'csv' ? buildSalesLedgerCsv(rows) : JSON.stringify(rows, null, 2);
  const ext = format === 'csv' ? 'csv' : 'json';
  const file = new File(Paths.document, `registro-ventas.${ext}`);
  file.create({ overwrite: true });
  await file.write(content);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: format === 'csv' ? 'text/csv' : 'application/json',
      dialogTitle: 'Exportar Registro de Ventas',
    });
  }
  return file.uri;
}
