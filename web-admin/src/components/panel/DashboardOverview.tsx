"use client";

import { useCallback } from "react";
import Link from "next/link";
import { apiRequest } from "@/core/api/httpClient";
import { useApiData } from "@/core/api/useApiData";
import type {
  CashFlowReport,
  DashboardReport,
  PagedResult,
  ReceiptRecord,
  SalesLedgerReport,
  TenantBootstrap,
} from "@/core/api/contracts";
import { formatMinor, formatDate } from "@/components/panel/PanelPrimitives";
import { MetricCard, PageHeader, PanelMessage, PanelSection } from "@/components/panel/PanelPrimitives";
import { DataTableSticky, type DataTableColumn } from "@/components/table/DataTableSticky";

interface DashboardData {
  report: DashboardReport;
  dailySales: SalesLedgerReport;
  dailyCashFlow: CashFlowReport;
  receipts: ReceiptRecord[];
  bootstrap: TenantBootstrap;
}

function getLimaDayRange() {
  const dateParts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const year = dateParts.find((part) => part.type === "year")?.value;
  const month = dateParts.find((part) => part.type === "month")?.value;
  const day = dateParts.find((part) => part.type === "day")?.value;
  if (!year || !month || !day) throw new Error("No se pudo determinar la fecha de operación.");

  const from = new Date(`${year}-${month}-${day}T00:00:00-05:00`);
  const to = new Date(from.getTime() + 24 * 60 * 60 * 1000 - 1);
  return { fromUtc: from.toISOString(), toUtc: to.toISOString() };
}

export function DashboardOverview() {
  const load = useCallback(async () => {
    const dayRange = getLimaDayRange();
    const dateQuery = new URLSearchParams(dayRange).toString();
    const [report, dailySales, dailyCashFlow, receipts, bootstrap] = await Promise.all([
      apiRequest<DashboardReport>("reports/dashboard"),
      apiRequest<SalesLedgerReport>(`reports/sales-ledger?${dateQuery}`),
      apiRequest<CashFlowReport>(`reports/cashflow?${dateQuery}`),
      apiRequest<PagedResult<ReceiptRecord>>("receipts?page=1&pageSize=8"),
      apiRequest<TenantBootstrap>("tenant/bootstrap"),
    ]);
    return {
      report,
      dailySales,
      dailyCashFlow,
      receipts: receipts.items,
      bootstrap,
    } satisfies DashboardData;
  }, []);
  const { data, error, isLoading, reload } = useApiData(load);

  const reviewReceipts = (data?.receipts ?? []).filter((receipt) =>
    ["RECHAZADO_FISCAL", "OBSERVADO_FISCAL", "FALLIDO"].includes(receipt.taxStatus),
  );
  const columns: DataTableColumn<ReceiptRecord>[] = [
    { key: "number", header: "Comprobante", cell: (row) => row.fullNumber ?? row.localReceiptCode },
    { key: "client", header: "Cliente", cell: (row) => row.clientName },
    { key: "date", header: "Fecha", cell: (row) => formatDate(row.issuedAtUtc) },
    { key: "total", header: "Total", cell: (row) => formatMinor(row.totalAmountMinor, row.currencyIso) },
    { key: "status", header: "SUNAT", cell: (row) => row.taxStatus.replaceAll("_", " ") },
  ];

  if (isLoading && !data) return <p className="loading-inline" aria-live="polite">Cargando resumen operativo…</p>;
  if (error && !data) {
    return (
      <div className="page-stack">
        <PageHeader eyebrow="Panel administrativo" title="Resumen operativo" />
        <PanelMessage tone="error">{error.message}</PanelMessage>
        <button className="button button-secondary" onClick={reload} type="button">Reintentar</button>
      </div>
    );
  }
  if (!data) return null;

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow={data.bootstrap.company.industryCode}
        title="Resumen operativo"
        description={`Actualizado ${formatDate(data.report.generatedAtUtc)}. Datos de la empresa activa.`}
        actions={<Link className="button button-secondary" href="/emitir">Emitir comprobante</Link>}
      />

      {data.bootstrap.alerts.map((alert) => (
        <PanelMessage key={alert.id} tone={alert.severity === "CRITICAL" ? "error" : "warning"}>
          <strong>{alert.title}</strong> — {alert.message}
        </PanelMessage>
      ))}
      {data.bootstrap.alerts.length === 0 && data.bootstrap.defaults.sunatEnvironment === "BETA" && (
        <PanelMessage tone="info">
          SUNAT está configurado en Beta. Los comprobantes no tienen validez tributaria hasta completar la configuración de producción.
        </PanelMessage>
      )}

      <div className="metric-grid">
        <MetricCard
          label="Ventas del día"
          value={data.dailySales.netSalesByCurrency.map((total) => formatMinor(total.amountMinor, total.currencyIso)).join(" · ") || formatMinor(0, data.bootstrap.defaults.currencyIso)}
          detail={`${data.dailySales.rows.length} comprobantes registrados hoy`}
        />
        <MetricCard
          label="Cobros del día"
          value={data.dailyCashFlow.realVsProjectedByCurrency
            .filter((total) => total.realInflowsMinor > 0)
            .map((total) => formatMinor(total.realInflowsMinor, total.currencyIso))
            .join(" · ") || formatMinor(0, data.bootstrap.defaults.currencyIso)}
          detail="Ingresos confirmados en caja"
        />
        <MetricCard
          label="Ventas del mes"
          value={data.report.monthlySalesByCurrency.map((total) => formatMinor(total.amountMinor, total.currencyIso)).join(" · ") || "—"}
          detail={`${data.report.monthlyReceiptsCount} comprobantes emitidos`}
        />
        <MetricCard
          label="Cuentas por cobrar"
          value={data.report.pendingReceivablesByCurrency.map((total) => formatMinor(total.amountMinor, total.currencyIso)).join(" · ") || "—"}
          detail="Saldo pendiente"
        />
        <MetricCard
          label="Vencido"
          value={data.report.overdueReceivablesByCurrency.map((total) => formatMinor(total.amountMinor, total.currencyIso)).join(" · ") || "—"}
          detail={`${data.report.overdueInstallmentsCount} cuotas vencidas`}
        />
        <MetricCard
          label="Saldo en cuentas"
          value={data.report.accountBalancesByCurrency.map((total) => formatMinor(total.amountMinor, total.currencyIso)).join(" · ") || "—"}
          detail="Saldos actuales por moneda"
        />
      </div>

      <PanelSection
        title="Comprobantes que requieren revisión"
        description="Rechazos y observaciones fiscales recientes."
        actions={<Link className="text-link" href="/comprobantes">Ver comprobantes</Link>}
      >
        {reviewReceipts.length > 0 ? (
          <DataTableSticky
            rows={reviewReceipts}
            columns={columns}
            getRowKey={(receipt) => receipt.id}
            label="Comprobantes que requieren revisión"
          />
        ) : (
          <p className="empty-note">No hay comprobantes recientes que requieran revisión.</p>
        )}
      </PanelSection>

      <PanelSection title="Últimos comprobantes" actions={<Link className="text-link" href="/comprobantes">Abrir lista</Link>}>
        <DataTableSticky rows={data.receipts} columns={columns} getRowKey={(receipt) => receipt.id} label="Últimos comprobantes" />
      </PanelSection>
    </div>
  );
}
