import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { Button, SegmentedButtons, TextInput } from 'react-native-paper';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';

import { ContenedorPagina } from '@/componentes/diseno/ContenedorPagina';
import { EncabezadoPagina } from '@/componentes/diseno/EncabezadoPagina';
import { EstadoVacio } from '@/componentes/diseno/EstadoVacio';
import { InsigniaEstado } from '@/componentes/diseno/InsigniaEstado';
import { TarjetaKpi } from '@/componentes/diseno/TarjetaKpi';
import { TarjetaSeccion } from '@/componentes/diseno/TarjetaSeccion';
import { formatMoneyMinor } from '@/domain/currency';
import { apiRequest } from '@/services/api/apiClient';
import {
  getLocalCashFlowReport,
  getLocalProjectProfitabilityReport,
  getLocalQuotesReport,
  getLocalSalesLedgerReport,
  shareSalesLedgerFile,
  type LocalCashFlowReportSection,
  type LocalProjectProfitabilityRow,
  type LocalQuotesReport,
  type LocalSalesLedgerRow,
} from '@/services/reports/localReportsService';
import { useAuthStore } from '@/store/useAuthStore';
import { useSyncStore } from '@/store/useSyncStore';
import { PALETA } from '@/tema/paleta';

function SimpleSvgBars({
  items,
}: {
  items: Array<{ label: string; value: number; color: string }>;
}) {
  const maxVal = Math.max(1, ...items.map((i) => Math.abs(i.value)));
  const height = 160;
  const barWidth = 52;
  const gap = 26;
  const totalWidth = Math.max(300, items.length * (barWidth + gap) + gap);

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <Svg width={totalWidth} height={height}>
        <Line x1={12} y1={26} x2={totalWidth - 12} y2={26} stroke="#E2E8F0" strokeWidth={1} />
        <Line x1={12} y1={72} x2={totalWidth - 12} y2={72} stroke="#E2E8F0" strokeWidth={1} />
        <Line x1={12} y1={118} x2={totalWidth - 12} y2={118} stroke="#CBD5E1" strokeWidth={1} />
        {items.map((item, idx) => {
          const barHeight = Math.max(8, Math.round((Math.abs(item.value) / maxVal) * 86));
          const x = gap + idx * (barWidth + gap);
          const y = 118 - barHeight;
          return (
            <React.Fragment key={item.label}>
              <Rect x={x} y={y} width={barWidth} height={barHeight} rx={8} fill={item.color} />
              <SvgText
                x={x + barWidth / 2}
                y={y - 7}
                fontSize="11"
                fontWeight="700"
                fill="#0F172A"
                textAnchor="middle">
                {item.value}
              </SvgText>
              <SvgText x={x + barWidth / 2} y={139} fontSize="10" fill="#475569" textAnchor="middle">
                {item.label}
              </SvgText>
            </React.Fragment>
          );
        })}
      </Svg>
    </ScrollView>
  );
}

interface ServerQuotesReportDto {
  totalQuotes: number;
  acceptedCount: number;
  acceptanceRatePercent: number;
  byStatus: Array<{ status: string; count: number }>;
  totalQuotedByCurrency: Array<{ currencyIso: string; amountMinor: number }>;
  items: Array<{
    quoteId: string;
    code: string;
    projectName: string;
    clientName: string;
    status: string;
    currencyIso: string;
    totalFinalMinor: number;
    issuedAtUtc: string;
  }>;
}

interface ServerCashFlowReportDto {
  realVsProjectedByCurrency: LocalCashFlowReportSection[];
}

interface ServerSalesLedgerDto {
  rows: Array<{
    receiptId: string;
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
  }>;
}

export default function ReportsScreen() {
  const user = useAuthStore((s) => s.user);
  const dataRevision = useSyncStore((s) => s.dataRevision);
  const isOnline = useSyncStore((s) => s.isOnline);

  const [sourceMode, setSourceMode] = useState<'LOCAL' | 'SERVER'>('LOCAL');
  const [tab, setTab] = useState<'COMERCIAL' | 'CAJA' | 'RENTABILIDAD' | 'VENTAS'>('COMERCIAL');
  const [fromDate, setFromDate] = useState(new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10));
  const [toDate, setToDate] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [quotesRep, setQuotesRep] = useState<LocalQuotesReport | null>(null);
  const [cashRep, setCashRep] = useState<LocalCashFlowReportSection[]>([]);
  const [profRep, setProfRep] = useState<LocalProjectProfitabilityRow[]>([]);
  const [salesRep, setSalesRep] = useState<LocalSalesLedgerRow[]>([]);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setSourceError(null);
    try {
      const fromIso = fromDate ? `${fromDate}T00:00:00.000Z` : undefined;
      const toIso = toDate ? `${toDate}T23:59:59.999Z` : undefined;

      if (sourceMode === 'SERVER') {
        const qs = new URLSearchParams();
        if (fromIso) qs.set('fromUtc', fromIso);
        if (toIso) qs.set('toUtc', toIso);
        const query = qs.toString() ? `?${qs.toString()}` : '';

        const [sq, sc, sp, ss] = await Promise.all([
          apiRequest<ServerQuotesReportDto>(`/reports/quotes${query}`),
          apiRequest<ServerCashFlowReportDto>(`/reports/cashflow${query}`),
          apiRequest<LocalProjectProfitabilityRow[]>('/reports/project-profitability'),
          apiRequest<ServerSalesLedgerDto>(`/reports/sales-ledger${query}`),
        ]);

        setQuotesRep({
          totalQuotes: sq.totalQuotes,
          acceptedCount: sq.acceptedCount,
          acceptanceRatePercent: sq.acceptanceRatePercent,
          byStatus: sq.byStatus,
          totalByCurrency: sq.totalQuotedByCurrency,
          rows: sq.items.map((it) => ({
            id: it.quoteId,
            code: it.code,
            projectName: it.projectName,
            clientName: it.clientName,
            status: it.status,
            currencyIso: it.currencyIso,
            totalFinalMinor: it.totalFinalMinor,
            issuedAtUtc: it.issuedAtUtc,
          })),
        });
        setCashRep(sc.realVsProjectedByCurrency);
        setProfRep(sp);
        setSalesRep(
          ss.rows.map((r) => ({
            id: r.receiptId,
            number: r.number,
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
          }))
        );
      } else {
        const [qr, cr, pr, sr] = await Promise.all([
          getLocalQuotesReport(user.companyId, fromIso, toIso),
          getLocalCashFlowReport(user.companyId, fromIso, toIso),
          getLocalProjectProfitabilityReport(user.companyId),
          getLocalSalesLedgerReport(user.companyId, fromIso, toIso),
        ]);
        setQuotesRep(qr);
        setCashRep(cr);
        setProfRep(pr);
        setSalesRep(sr);
      }
    } catch (e) {
      setSourceError(e instanceof Error ? e.message : 'No se pudieron consultar los reportes.');
    } finally {
      setLoading(false);
    }
  }, [user, fromDate, toDate, sourceMode]);

  useEffect(() => {
    void load();
  }, [load, dataRevision]);

  return (
    <ContenedorPagina>
      <EncabezadoPagina
        etiqueta="Analítica"
        titulo="Reportes gerenciales"
        subtitulo="Indicadores comerciales, flujo real vs. proyectado, rentabilidad por obra y registro de ventas"
      />

      <View className="gap-5">
        <View className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm gap-4">
          <View className="flex-col lg:flex-row lg:items-center justify-between gap-3">
            <View className="flex-1">
              <SegmentedButtons
                value={sourceMode}
                onValueChange={(v) => setSourceMode(v as 'LOCAL' | 'SERVER')}
                buttons={[
                  { value: 'LOCAL', label: 'Local (Offline)' },
                  { value: 'SERVER', label: 'Consolidado (SQL Server)', disabled: !isOnline },
                ]}
              />
            </View>
            <View className="flex-row items-center gap-2.5 flex-wrap">
              <TextInput
                mode="outlined"
                dense
                label="Desde (YYYY-MM-DD)"
                style={{ width: 155, backgroundColor: '#FFFFFF' }}
                value={fromDate}
                onChangeText={setFromDate}
              />
              <TextInput
                mode="outlined"
                dense
                label="Hasta (YYYY-MM-DD)"
                style={{ width: 155, backgroundColor: '#FFFFFF' }}
                value={toDate}
                onChangeText={setToDate}
              />
              <Button mode="contained" onPress={() => void load()} style={{ borderRadius: 10 }}>
                Aplicar
              </Button>
            </View>
          </View>

          <SegmentedButtons
            value={tab}
            onValueChange={(v) => setTab(v as typeof tab)}
            buttons={[
              { value: 'COMERCIAL', label: 'Comercial' },
              { value: 'CAJA', label: 'Flujo Caja' },
              { value: 'RENTABILIDAD', label: 'Obras' },
              { value: 'VENTAS', label: 'Ventas' },
            ]}
          />
        </View>

        {sourceError ? (
          <View className="rounded-2xl bg-red-50 border border-red-200 p-4">
            <Text className="text-xs font-semibold text-red-700">{sourceError}</Text>
          </View>
        ) : null}

        {loading ? (
          <View className="bg-white rounded-2xl border border-slate-200 p-12 items-center justify-center gap-3">
            <ActivityIndicator size="large" color={PALETA.primario} />
            <Text className="text-sm text-slate-500">
              {sourceMode === 'SERVER' ? 'Consultando SQL Server...' : 'Calculando reportes locales...'}
            </Text>
          </View>
        ) : null}

        {!loading && tab === 'COMERCIAL' && quotesRep ? (
          <View className="gap-5">
            <View className="flex-row flex-wrap gap-4">
              <TarjetaKpi
                etiqueta="Total presupuestos"
                valor={quotesRep.totalQuotes}
                icono="file-document"
                variante="marca"
              />
              <TarjetaKpi
                etiqueta="Aceptados"
                valor={quotesRep.acceptedCount}
                icono="check-circle"
                variante="exito"
              />
              <TarjetaKpi
                etiqueta="Tasa de aceptación"
                valor={`${quotesRep.acceptanceRatePercent} %`}
                icono="trending-up"
                variante="info"
              />
            </View>

            <TarjetaSeccion titulo="Distribución por estado y detalle" icono="chart-bar">
              <View className="gap-4">
                {quotesRep.byStatus.length > 0 ? (
                  <View className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                    <SimpleSvgBars
                      items={quotesRep.byStatus.map((s) => ({
                        label: s.status.slice(0, 8),
                        value: s.count,
                        color: s.status === 'ACEPTADO' ? '#059669' : '#1D4ED8',
                      }))}
                    />
                  </View>
                ) : null}

                <View className="flex-row flex-wrap gap-3">
                  {quotesRep.totalByCurrency.map((c) => (
                    <View
                      key={c.currencyIso}
                      className="rounded-xl bg-blue-50 border border-blue-200 px-4 py-2.5">
                      <Text className="text-xs text-blue-700 font-semibold">Cotizado total ({c.currencyIso})</Text>
                      <Text className="text-base font-bold text-blue-900">
                        {formatMoneyMinor(c.amountMinor, c.currencyIso)}
                      </Text>
                    </View>
                  ))}
                </View>

                {quotesRep.rows.length === 0 ? (
                  <Text className="text-sm text-slate-500">No hay cotizaciones en el rango seleccionado.</Text>
                ) : (
                  <View className="gap-2">
                    {quotesRep.rows.map((r) => (
                      <View
                        key={r.id}
                        className="flex-row items-center justify-between gap-3 py-2.5 border-b border-slate-100">
                        <View className="flex-1 gap-1">
                          <Text className="text-sm font-bold text-slate-900">
                            {r.code} · {r.projectName}
                          </Text>
                          <View className="flex-row flex-wrap items-center gap-2">
                            <Text className="text-xs text-slate-500">{r.clientName}</Text>
                            <InsigniaEstado texto={r.status} />
                          </View>
                        </View>
                        <Text className="text-sm font-bold text-slate-900">
                          {formatMoneyMinor(r.totalFinalMinor, r.currencyIso)}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </TarjetaSeccion>
          </View>
        ) : null}

        {!loading && tab === 'CAJA' ? (
          cashRep.length === 0 ? (
            <EstadoVacio
              icono="wallet"
              titulo="Sin flujo registrado"
              descripcion="No hay movimientos ni proyecciones en el rango seleccionado."
            />
          ) : (
            <View className="gap-4">
              {cashRep.map((sec) => (
                <TarjetaSeccion key={sec.currencyIso} titulo={`Flujo de Caja (${sec.currencyIso})`} icono="wallet">
                  <View className="flex-col md:flex-row gap-4">
                    <View className="flex-1 rounded-xl bg-blue-50/70 border border-blue-200 p-4 gap-1.5">
                      <Text className="text-xs font-bold uppercase tracking-wider text-blue-800">
                        Flujo Real (dinero confirmado)
                      </Text>
                      <Text className="text-sm text-slate-700">
                        Ingresos reales: {formatMoneyMinor(sec.realInflowsMinor, sec.currencyIso)}
                      </Text>
                      <Text className="text-sm text-slate-700">
                        Egresos reales: {formatMoneyMinor(sec.realOutflowsMinor, sec.currencyIso)}
                      </Text>
                      <Text className="text-lg font-bold text-blue-900 mt-1">
                        Flujo neto real: {formatMoneyMinor(sec.realNetCashFlowMinor, sec.currencyIso)}
                      </Text>
                    </View>
                    <View className="flex-1 rounded-xl bg-amber-50/70 border border-amber-200 p-4 gap-1.5">
                      <Text className="text-xs font-bold uppercase tracking-wider text-amber-800">
                        Flujo Proyectado (por cobrar)
                      </Text>
                      <Text className="text-sm text-slate-700">
                        Pendiente por cobrar: {formatMoneyMinor(sec.projectedReceivablesMinor, sec.currencyIso)}
                      </Text>
                      <Text
                        className={`text-sm font-semibold ${
                          sec.overdueProjectedMinor > 0 ? 'text-red-700' : 'text-slate-700'
                        }`}>
                        De ello vencido: {formatMoneyMinor(sec.overdueProjectedMinor, sec.currencyIso)}
                      </Text>
                    </View>
                  </View>
                </TarjetaSeccion>
              ))}
            </View>
          )
        ) : null}

        {!loading && tab === 'RENTABILIDAD' ? (
          profRep.length === 0 ? (
            <EstadoVacio
              icono="building"
              titulo="Sin presupuestos registrados"
              descripcion="Crea o sincroniza presupuestos de obra para analizar su rentabilidad real."
            />
          ) : (
            <View className="gap-4">
              {profRep.map((row) => (
                <TarjetaSeccion
                  key={row.quoteId}
                  titulo={`${row.code} · ${row.projectName}`}
                  subtitulo={row.clientName}
                  icono="building"
                  accionDerecha={
                    <InsigniaEstado
                      texto={`Margen ${row.summary.realMarginPercent.toFixed(2)} %`}
                      variante={row.summary.costDeviationMinor > 0 ? 'peligro' : 'exito'}
                    />
                  }>
                  <View className="flex-row flex-wrap gap-3">
                    <View className="min-w-[140px] flex-1 rounded-xl bg-slate-50 border border-slate-200 p-3">
                      <Text className="text-[11px] text-slate-500">Cotizado</Text>
                      <Text className="text-sm font-bold text-slate-900">
                        {formatMoneyMinor(row.summary.quotedTotalMinor, row.currencyIso)}
                      </Text>
                    </View>
                    <View className="min-w-[140px] flex-1 rounded-xl bg-slate-50 border border-slate-200 p-3">
                      <Text className="text-[11px] text-slate-500">Cobrado real</Text>
                      <Text className="text-sm font-bold text-emerald-700">
                        {formatMoneyMinor(row.summary.totalCollectedMinor, row.currencyIso)}
                      </Text>
                    </View>
                    <View className="min-w-[140px] flex-1 rounded-xl bg-slate-50 border border-slate-200 p-3">
                      <Text className="text-[11px] text-slate-500">Gasto real</Text>
                      <Text className="text-sm font-bold text-slate-900">
                        {formatMoneyMinor(row.summary.realExpenseMinor, row.currencyIso)}
                      </Text>
                    </View>
                    <View className="min-w-[140px] flex-1 rounded-xl bg-slate-50 border border-slate-200 p-3">
                      <Text className="text-[11px] text-slate-500">Desviación vs estimado</Text>
                      <Text
                        className={`text-sm font-bold ${
                          row.summary.costDeviationMinor > 0 ? 'text-red-700' : 'text-emerald-700'
                        }`}>
                        {formatMoneyMinor(row.summary.costDeviationMinor, row.currencyIso)}
                      </Text>
                    </View>
                  </View>
                </TarjetaSeccion>
              ))}
            </View>
          )
        ) : null}

        {!loading && tab === 'VENTAS' ? (
          <TarjetaSeccion
            titulo={`Registro de Ventas (${salesRep.length})`}
            icono="receipt"
            accionDerecha={
              <View className="flex-row gap-2">
                <Button
                  mode="contained"
                  compact
                  onPress={async () => {
                    const uri = await shareSalesLedgerFile(salesRep, 'csv');
                    setExportMsg(`CSV generado en: ${uri}`);
                  }}>
                  Exportar CSV
                </Button>
                <Button
                  mode="outlined"
                  compact
                  onPress={async () => {
                    const uri = await shareSalesLedgerFile(salesRep, 'json');
                    setExportMsg(`JSON generado en: ${uri}`);
                  }}>
                  JSON
                </Button>
              </View>
            }>
            <View className="gap-3">
              {exportMsg ? (
                <View className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                  <Text className="text-xs font-semibold text-emerald-800">{exportMsg}</Text>
                </View>
              ) : null}

              {salesRep.length === 0 ? (
                <Text className="text-sm text-slate-500">Sin comprobantes en el rango seleccionado.</Text>
              ) : (
                <View className="gap-2">
                  {salesRep.map((r) => (
                    <View
                      key={r.id}
                      className="flex-row items-center justify-between gap-3 py-2.5 border-b border-slate-100">
                      <View className="flex-1 gap-1">
                        <Text className="text-sm font-bold text-slate-900">
                          {r.number} ({r.documentType})
                        </Text>
                        <Text className="text-xs text-slate-500">
                          {r.clientName} · {r.issuedAtUtc.slice(0, 10)}
                        </Text>
                        <View className="flex-row flex-wrap gap-1.5">
                          <InsigniaEstado texto={r.status} />
                          <InsigniaEstado texto={r.taxStatus} />
                        </View>
                      </View>
                      <Text className="text-sm font-bold text-slate-900">
                        {formatMoneyMinor(r.totalAmountMinor, r.currencyIso)}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </TarjetaSeccion>
        ) : null}
      </View>
    </ContenedorPagina>
  );
}
