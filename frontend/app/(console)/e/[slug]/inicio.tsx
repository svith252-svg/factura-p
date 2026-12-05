import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { TenantMessage, TenantPage, TenantPanel, formatMinor, formatDate } from '@/components/tenant/TenantPage';
import { useTenant } from '@/components/tenant/TenantContext';
import { ResponsiveTable } from '@/components/tenant/ResponsiveTable';
import { apiRequest } from '@/services/api/apiClient';
import type { ResponsiveTableColumn } from '@/components/tenant/ResponsiveTable.types';
import type { CashFlowReport, DashboardReport, FiscalConfigRecord, PagedResult, ReceiptRecord, SalesLedgerReport, TenantBootstrap } from '@/services/api/contracts';

interface DashboardData {
  report: DashboardReport;
  dailySales: SalesLedgerReport;
  dailyCashFlow: CashFlowReport;
  receipts: ReceiptRecord[];
  fiscal: FiscalConfigRecord;
  bootstrap: TenantBootstrap;
}

function getLimaDayRange() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;
  if (!year || !month || !day) throw new Error('No se pudo determinar la fecha de operación.');
  const from = new Date(`${year}-${month}-${day}T00:00:00-05:00`);
  return { fromUtc: from.toISOString(), toUtc: new Date(from.getTime() + 86400000 - 1).toISOString() };
}

export default function TenantDashboard() {
  const tenant = useTenant();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const dateQuery = new URLSearchParams(getLimaDayRange()).toString();
      const [report, dailySales, dailyCashFlow, receiptsPage, fiscal, bootstrap] = await Promise.all([
        apiRequest<DashboardReport>('/reports/dashboard'),
        apiRequest<SalesLedgerReport>(`/reports/sales-ledger?${dateQuery}`),
        apiRequest<CashFlowReport>(`/reports/cashflow?${dateQuery}`),
        apiRequest<PagedResult<ReceiptRecord>>('/receipts?page=1&pageSize=8'),
        apiRequest<FiscalConfigRecord>('/fiscal/config'),
        apiRequest<TenantBootstrap>('/tenant/bootstrap'),
      ]);
      setData({ report, dailySales, dailyCashFlow, receipts: receiptsPage.items, fiscal, bootstrap });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo cargar el resumen operativo.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const cards = data
    ? [
        {
          label: 'Ventas del día',
          value:
            data.dailySales.netSalesByCurrency
              .map((value) => formatMinor(value.amountMinor, value.currencyIso))
              .join(' · ') || formatMinor(0, tenant.defaults.currencyIso),
          detail: `${data.dailySales.rows.length} comprobantes registrados hoy`,
        },
        {
          label: 'Cobros en caja',
          value: data.dailyCashFlow.realVsProjectedByCurrency
            .filter((total) => total.realInflowsMinor > 0)
            .map((total) => formatMinor(total.realInflowsMinor, total.currencyIso))
            .join(' · ') || formatMinor(0, tenant.defaults.currencyIso),
          detail: 'Ingresos confirmados en caja',
        },
        {
          label: 'Aceptados SUNAT',
          value: String(data.dailySales.rows.filter((row) => row.taxStatus === 'ACEPTADO_FISCAL').length),
          detail: 'En comprobantes del día',
        },
        {
          label: 'Comprobantes del mes',
          value: String(data.report.monthlyReceiptsCount),
          detail: data.report.monthlySalesByCurrency.map((value) => formatMinor(value.amountMinor, value.currencyIso)).join(' · ') || 'Sin ventas registradas',
        },
        {
          label: 'Cobranza vencida',
          value: data.report.overdueReceivablesByCurrency.map((value) => formatMinor(value.amountMinor, value.currencyIso)).join(' · ') || formatMinor(0, tenant.defaults.currencyIso),
          detail: `${data.report.overdueInstallmentsCount} cuotas vencidas`,
        },
        {
          label: 'Certificado digital',
          value: data.fiscal.certificateExpiresAtUtc ? formatDate(data.fiscal.certificateExpiresAtUtc) : 'Pendiente',
          detail: data.fiscal.certificateSubject ?? 'Configura tu certificado SUNAT',
        },
      ]
    : [];
  const reviewReceipts = (data?.receipts ?? []).filter((receipt) =>
    ['RECHAZADO_FISCAL', 'OBSERVADO_FISCAL', 'FALLIDO'].includes(receipt.taxStatus),
  );
  const receiptColumns: ResponsiveTableColumn<ReceiptRecord>[] = [
    {
      key: 'number',
      title: 'Comprobante',
      render: (receipt) => <Text className="text-sm font-semibold text-slate-800">{receipt.fullNumber ?? receipt.localReceiptCode}</Text>,
    },
    {
      key: 'client',
      title: 'Cliente',
      render: (receipt) => <Text className="text-sm text-slate-700">{receipt.clientName}</Text>,
    },
    {
      key: 'date',
      title: 'Fecha',
      render: (receipt) => <Text className="text-sm text-slate-600">{formatDate(receipt.issuedAtUtc)}</Text>,
    },
    {
      key: 'total',
      title: 'Total',
      render: (receipt) => <Text className="text-sm font-semibold text-slate-800">{formatMinor(receipt.totalAmountMinor, receipt.currencyIso)}</Text>,
    },
    {
      key: 'status',
      title: 'SUNAT',
      render: (receipt) => <Text className="text-sm text-slate-700">{receipt.taxStatus.replaceAll('_', ' ')}</Text>,
    },
  ];

  return (
    <TenantPage
      eyebrow={`${tenant.company.industryCode} · ${tenant.company.ruc}`}
      title={`Hola, ${tenant.fullName}`}
      description={`Resumen de ${tenant.company.name}.`}
    >
      {error ? (
        <View className="gap-3">
          <TenantMessage tone="error">{error}</TenantMessage>
          <Pressable onPress={() => void load()} className="self-start rounded-lg bg-blue-700 px-4 py-2.5">
            <Text className="font-semibold text-white">Reintentar</Text>
          </Pressable>
        </View>
      ) : null}
      {loading && !data ? <TenantMessage>Cargando resumen operativo…</TenantMessage> : null}
      {data && data.fiscal.environment === 'BETA' ? (
        <TenantMessage tone="warning">
          Tu empresa opera en SUNAT Beta. Puedes revisar la configuración fiscal para preparar el cambio a producción.
        </TenantMessage>
      ) : null}
      {data && !data.fiscal.hasCertificate ? (
        <TenantMessage tone="warning">
          Completa la configuración fiscal con tu certificado digital antes de emitir comprobantes oficiales.
        </TenantMessage>
      ) : null}
      {data?.bootstrap.alerts.map((alert) => (
        <TenantMessage key={alert.id} tone={alert.severity === 'CRITICAL' ? 'error' : 'warning'}>
          <Text><Text className="font-semibold">{alert.title}</Text> — {alert.message}</Text>
        </TenantMessage>
      ))}
      {data ? (
        <View className="flex-row flex-wrap gap-3">
          {cards.map((card) => (
            <View key={card.label} className="min-w-[45%] flex-1 gap-1 rounded-2xl border border-slate-200 bg-white p-4">
              <Text className="text-xs font-medium text-slate-500">{card.label}</Text>
              <Text className="text-xl font-bold text-slate-900">{card.value}</Text>
              <Text className="text-xs leading-4 text-slate-500">{card.detail}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {data ? (
        <TenantPanel title="Comprobantes que requieren revisión">
          {reviewReceipts.length ? (
            <ResponsiveTable
              rows={reviewReceipts}
              columns={receiptColumns}
              getRowKey={(receipt) => receipt.id}
              label="Comprobantes que requieren revisión"
              emptyMessage="No hay comprobantes recientes que requieran revisión."
            />
          ) : (
            <Text className="text-sm text-slate-500">No hay comprobantes recientes que requieran revisión.</Text>
          )}
        </TenantPanel>
      ) : null}
      {data ? (
        <TenantPanel title="Últimos comprobantes">
          <ResponsiveTable
            rows={data.receipts}
            columns={receiptColumns}
            getRowKey={(receipt) => receipt.id}
            label="Últimos comprobantes"
            emptyMessage="Aún no hay comprobantes registrados."
          />
        </TenantPanel>
      ) : null}
    </TenantPage>
  );
}
