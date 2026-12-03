import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { ActivityIndicator, Button, SegmentedButtons } from 'react-native-paper';

import { ContenedorPagina } from '@/componentes/diseno/ContenedorPagina';
import { EncabezadoPagina } from '@/componentes/diseno/EncabezadoPagina';
import { EstadoVacio } from '@/componentes/diseno/EstadoVacio';
import { InsigniaEstado } from '@/componentes/diseno/InsigniaEstado';
import { TarjetaKpi } from '@/componentes/diseno/TarjetaKpi';
import { TarjetaSeccion } from '@/componentes/diseno/TarjetaSeccion';
import { getLocalQuoteFinancialSummary } from '@/database/repositories/cashflowRepository';
import { listClients } from '@/database/repositories/clientsRepository';
import {
  changeQuoteStatusOffline,
  duplicateQuoteOffline,
  getFullQuote,
  type FullQuote,
} from '@/database/repositories/quotesRepository';
import { listReceipts, type ReceiptRow } from '@/database/repositories/receiptsRepository';
import { getBusinessProfile } from '@/database/repositories/settingsRepository';
import { formatMoneyMinor } from '@/domain/currency';
import type { ProjectProfitabilitySummary } from '@/services/cashflow/cashMath';
import { exportQuoteA4Pdf } from '@/services/pdf/pdfExporter';
import { mapQuoteToPdfSnapshot } from '@/services/pdf/snapshotMappers';
import { canEditClients, canManageCash, canRecordCashMovement, useAuthStore } from '@/store/useAuthStore';
import { useSyncStore } from '@/store/useSyncStore';
import { PALETA } from '@/tema/paleta';

export default function QuoteDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const canEdit = canEditClients(user);
  const canCash = canManageCash(user);
  const canMove = canRecordCashMovement(user);
  const dataRevision = useSyncStore((s) => s.dataRevision);
  const isOnline = useSyncStore((s) => s.isOnline);
  const refreshCounts = useSyncStore((s) => s.refreshCounts);
  const syncNow = useSyncStore((s) => s.syncNow);

  const [tab, setTab] = useState<'RESUMEN' | 'FINANZAS' | 'BOLETAS'>('RESUMEN');
  const [full, setFull] = useState<FullQuote | null>(null);
  const [financialSummary, setFinancialSummary] = useState<ProjectProfitabilitySummary | null>(null);
  const [linkedReceipts, setLinkedReceipts] = useState<ReceiptRow[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    if (!id || !user) return;
    try {
      const [q, fin, allRecs] = await Promise.all([
        getFullQuote(id),
        getLocalQuoteFinancialSummary(id),
        listReceipts(user.companyId),
      ]);
      setFull(q);
      setFinancialSummary(fin);
      setLinkedReceipts(allRecs.filter((r) => r.quoteId === id));
    } finally {
      setLoading(false);
    }
  }, [id, user]);

  useEffect(() => {
    void loadData();
  }, [loadData, dataRevision]);

  if (loading) {
    return (
      <View className="flex-1 bg-slate-100 items-center justify-center gap-3">
        <ActivityIndicator size="large" color={PALETA.primario} />
        <Text className="text-sm text-slate-500">Cargando presupuesto...</Text>
      </View>
    );
  }

  if (!full) {
    return (
      <ContenedorPagina>
        <EstadoVacio
          icono="file-document"
          titulo="Presupuesto no encontrado"
          descripcion="No se encontró el presupuesto solicitado en el almacenamiento local."
        />
      </ContenedorPagina>
    );
  }

  const { quote, items, paymentSchedules, conditions } = full;

  return (
    <ContenedorPagina>
      <EncabezadoPagina
        etiqueta={quote.quoteNumber ?? quote.localCode}
        titulo={quote.projectName}
        subtitulo={`Estado: ${quote.status} · Moneda ${quote.currencyIso} · ${quote.taxMode}`}
        acciones={
          <>
            {user ? (
              <Button
                mode="outlined"
                icon="printer"
                onPress={async () => {
                  const [bp, clis] = await Promise.all([
                    getBusinessProfile(user.companyId),
                    listClients(user.companyId),
                  ]);
                  const cli = clis.find((c) => c.id === quote.clientId) ?? null;
                  await exportQuoteA4Pdf(mapQuoteToPdfSnapshot(full, bp, cli));
                }}
                style={{ borderRadius: 10 }}>
                Exportar PDF A4
              </Button>
            ) : null}
            {quote.status === 'BORRADOR' && canEdit ? (
              <Button
                mode="outlined"
                icon="pencil"
                onPress={() => router.push(`/(tabs)/quotes/editor?id=${quote.id}`)}
                style={{ borderRadius: 10 }}>
                Editar
              </Button>
            ) : null}
            {canEdit && user ? (
              <Button
                mode="outlined"
                onPress={async () => {
                  const copyId = await duplicateQuoteOffline(user.companyId, user.id, quote.id);
                  await refreshCounts();
                  if (isOnline) void syncNow();
                  router.replace(`/(tabs)/quotes/${copyId}`);
                }}
                style={{ borderRadius: 10 }}>
                Duplicar
              </Button>
            ) : null}
            {quote.status === 'EMITIDO' || quote.status === 'ENVIADO' ? (
              <Button
                mode="contained"
                icon="check"
                onPress={async () => {
                  await changeQuoteStatusOffline(quote, 'ACEPTADO');
                  await refreshCounts();
                  await loadData();
                  if (isOnline) void syncNow();
                }}
                style={{ borderRadius: 10 }}>
                Aceptar obra
              </Button>
            ) : null}
          </>
        }
      />

      <View className="gap-5">
        <TarjetaSeccion>
          <View className="flex-col md:flex-row md:items-center justify-between gap-4">
            <View className="flex-row flex-wrap items-center gap-2">
              <InsigniaEstado texto={quote.status} />
              <InsigniaEstado
                texto={quote.syncStatus === 'synced' ? 'Sincronizado' : 'Pendiente sync'}
                variante={quote.syncStatus === 'synced' ? 'exito' : 'alerta'}
              />
              <InsigniaEstado texto={quote.currencyIso} variante="neutro" />
            </View>
            <View className="md:items-end">
              <Text className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Total del presupuesto</Text>
              <Text className="text-2xl font-bold text-blue-800">
                {formatMoneyMinor(quote.totalFinalMinor, quote.currencyIso)}
              </Text>
            </View>
          </View>
          {quote.isDemo ? (
            <View className="mt-4 rounded-xl bg-amber-50 border border-amber-200 p-3.5">
              <Text className="text-xs font-medium text-amber-900">
                Total calculado real: S/ 13,407.00 — Diferencia de +S/ 200.00 respecto al total de referencia del
                documento (S/ 13,207.00) correspondiente al transporte.
              </Text>
            </View>
          ) : null}
        </TarjetaSeccion>

        <SegmentedButtons
          value={tab}
          onValueChange={(v) => setTab(v as 'RESUMEN' | 'FINANZAS' | 'BOLETAS')}
          buttons={[
            { value: 'RESUMEN', label: 'Resumen' },
            { value: 'FINANZAS', label: 'Finanzas de Obra' },
            { value: 'BOLETAS', label: `Boletas (${linkedReceipts.length})` },
          ]}
        />

        {tab === 'RESUMEN' ? (
          <View className="gap-5">
            <TarjetaSeccion titulo={`Conceptos incluidos (${items.filter((i) => i.isIncluded).length})`} icono="layers">
              <View className="gap-2">
                {items
                  .filter((i) => i.isIncluded)
                  .map((i) => (
                    <View
                      key={i.id}
                      className="flex-row items-center justify-between gap-3 py-2.5 border-b border-slate-100">
                      <View className="flex-1">
                        <Text className="text-sm font-semibold text-slate-900">{i.name}</Text>
                        <Text className="text-xs text-slate-500">
                          {i.finalQuantity} {i.unit} x {formatMoneyMinor(i.appliedUnitPriceMinor, quote.currencyIso)}
                        </Text>
                      </View>
                      <Text className="text-sm font-bold text-slate-900">
                        {formatMoneyMinor(i.lineNetMinor, quote.currencyIso)}
                      </Text>
                    </View>
                  ))}
                <View className="pt-2 flex-row flex-wrap justify-between gap-2">
                  <Text className="text-xs text-slate-500">
                    Base gravada: {formatMoneyMinor(quote.taxableBaseMinor, quote.currencyIso)}
                  </Text>
                  <Text className="text-xs text-slate-500">
                    Impuesto: {formatMoneyMinor(quote.taxAmountMinor, quote.currencyIso)}
                  </Text>
                </View>
              </View>
            </TarjetaSeccion>

            {paymentSchedules.length > 0 ? (
              <TarjetaSeccion titulo="Cronograma de pagos" icono="credit-card">
                <View className="gap-2">
                  {paymentSchedules.map((p) => (
                    <View
                      key={p.id}
                      className="flex-row items-center justify-between rounded-xl bg-slate-50 border border-slate-200 px-4 py-2.5">
                      <View className="flex-row items-center gap-2 flex-1">
                        <Text className="text-sm font-medium text-slate-800">
                          {p.installmentNumber}. {p.title}
                        </Text>
                        <InsigniaEstado texto={p.status} />
                      </View>
                      <Text className="text-sm font-bold text-slate-900">
                        {formatMoneyMinor(p.dueAmountMinor, quote.currencyIso)}
                      </Text>
                    </View>
                  ))}
                </View>
              </TarjetaSeccion>
            ) : null}

            {conditions.length > 0 ? (
              <TarjetaSeccion titulo="Condiciones comerciales" icono="file-document">
                <View className="gap-2">
                  {conditions.map((c) => (
                    <Text key={c.id} className="text-xs text-slate-600 leading-5">
                      • {c.title}: {c.body}
                    </Text>
                  ))}
                </View>
              </TarjetaSeccion>
            ) : null}
          </View>
        ) : null}

        {tab === 'FINANZAS' && financialSummary ? (
          <View className="gap-5">
            <View className="flex-row flex-wrap gap-4">
              <TarjetaKpi
                etiqueta="Total cotizado"
                valor={formatMoneyMinor(financialSummary.quotedTotalMinor, quote.currencyIso)}
                icono="file-document"
                variante="marca"
              />
              <TarjetaKpi
                etiqueta="Total cobrado real"
                valor={formatMoneyMinor(financialSummary.totalCollectedMinor, quote.currencyIso)}
                icono="wallet"
                variante="exito"
              />
              <TarjetaKpi
                etiqueta="Por cobrar"
                valor={formatMoneyMinor(financialSummary.receivableMinor, quote.currencyIso)}
                icono="clock"
                variante={financialSummary.receivableMinor > 0 ? 'alerta' : 'exito'}
              />
              <TarjetaKpi
                etiqueta="Margen real estimado"
                valor={`${financialSummary.realMarginPercent.toFixed(2)} %`}
                icono="trending-up"
                variante={financialSummary.costDeviationMinor > 0 ? 'peligro' : 'exito'}
              />
            </View>

            <TarjetaSeccion titulo="Detalle financiero y costos de obra" icono="chart-bar">
              <View className="gap-3">
                {financialSummary.costDeviationMinor > 0 ? (
                  <View className="rounded-xl bg-red-50 border border-red-200 p-3.5">
                    <Text className="text-xs font-semibold text-red-800">
                      Alerta de sobrecosto: los gastos reales superan al costo estimado en{' '}
                      {formatMoneyMinor(financialSummary.costDeviationMinor, quote.currencyIso)}.
                    </Text>
                  </View>
                ) : null}

                <MetricRow
                  label="Facturado neto"
                  value={formatMoneyMinor(financialSummary.netInvoicedMinor, quote.currencyIso)}
                />
                <MetricRow
                  label="Pendiente por facturar"
                  value={formatMoneyMinor(financialSummary.pendingToInvoiceMinor, quote.currencyIso)}
                />
                <MetricRow
                  label="Costo estimado catálogo"
                  value={formatMoneyMinor(financialSummary.estimatedCatalogCostMinor, quote.currencyIso)}
                />
                <MetricRow
                  label="Gasto real imputado"
                  value={formatMoneyMinor(financialSummary.realExpenseMinor, quote.currencyIso)}
                />
                <MetricRow
                  label="Desviación de costo"
                  value={formatMoneyMinor(financialSummary.costDeviationMinor, quote.currencyIso)}
                  highlightRed={financialSummary.costDeviationMinor > 0}
                />
                <MetricRow
                  label="Flujo de caja neto de obra"
                  value={formatMoneyMinor(financialSummary.projectCashFlowMinor, quote.currencyIso)}
                />
                <MetricRow
                  label="Utilidad proyectada"
                  value={formatMoneyMinor(financialSummary.projectedProfitMinor, quote.currencyIso)}
                />

                {canMove ? (
                  <View className="flex-row flex-wrap gap-2 pt-3 border-t border-slate-100">
                    <Button
                      mode="contained"
                      onPress={() => router.push(`/(tabs)/cashflow/movement-new?quoteId=${quote.id}&type=INGRESO`)}
                      style={{ borderRadius: 10 }}>
                      Registrar cobro
                    </Button>
                    <Button
                      mode="outlined"
                      onPress={() => router.push(`/(tabs)/cashflow/movement-new?quoteId=${quote.id}&type=EGRESO`)}
                      style={{ borderRadius: 10 }}>
                      Registrar gasto de obra
                    </Button>
                  </View>
                ) : null}
              </View>
            </TarjetaSeccion>
          </View>
        ) : null}

        {tab === 'BOLETAS' ? (
          <TarjetaSeccion
            titulo="Comprobantes de la obra"
            icono="receipt"
            accionDerecha={
              canCash ? (
                <Button
                  mode="contained"
                  compact
                  onPress={() => router.push(`/(tabs)/billing/emit?quoteId=${quote.id}`)}>
                  Emitir comprobante
                </Button>
              ) : null
            }>
            {linkedReceipts.length === 0 ? (
              <Text className="text-sm text-slate-500">
                Aún no hay boletas ni facturas emitidas para este presupuesto.
              </Text>
            ) : (
              <View className="gap-2">
                {linkedReceipts.map((r) => (
                  <View
                    key={r.id}
                    className="flex-row items-center justify-between gap-3 py-2.5 border-b border-slate-100">
                    <View className="flex-1 gap-1">
                      <Text className="text-sm font-bold text-slate-900">
                        {r.fullNumber ?? r.localReceiptCode} · {r.documentType}
                      </Text>
                      <View className="flex-row flex-wrap gap-1.5">
                        <InsigniaEstado texto={r.status} />
                        <InsigniaEstado texto={r.taxStatus} />
                      </View>
                    </View>
                    <Button mode="outlined" compact onPress={() => router.push(`/(tabs)/billing/${r.id}`)}>
                      {formatMoneyMinor(r.totalAmountMinor, r.currencyIso)}
                    </Button>
                  </View>
                ))}
              </View>
            )}
          </TarjetaSeccion>
        ) : null}
      </View>
    </ContenedorPagina>
  );
}

function MetricRow({ label, value, highlightRed }: { label: string; value: string; highlightRed?: boolean }) {
  return (
    <View className="flex-row items-center justify-between py-2 border-b border-slate-100">
      <Text className="text-sm text-slate-600">{label}</Text>
      <Text className={`text-sm font-bold ${highlightRed ? 'text-red-700' : 'text-slate-900'}`}>{value}</Text>
    </View>
  );
}
