import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ActivityIndicator } from 'react-native-paper';

import { InsigniaEstado } from '@/componentes/diseno/InsigniaEstado';
import { AppIcon } from '@/components/ui/AppIcon';
import { getBusinessProfile, type BusinessProfileRow } from '@/database/repositories/settingsRepository';
import { formatMoneyMinor } from '@/domain/currency';
import { getLocalDashboardData, type LocalDashboardData } from '@/services/reports/localReportsService';
import { useAuthStore } from '@/store/useAuthStore';
import { useSyncStore } from '@/store/useSyncStore';
import { PALETA } from '@/tema/paleta';

type PestanaId = 'caja' | 'ventas' | 'presupuestos' | 'accesos';
type VarianteKpi = 'marca' | 'peligro' | 'exito' | 'info' | 'alerta';

const ESTILOS_KPI: Record<
  VarianteKpi,
  { fondoIcono: string; colorIcono: string; textoDetalle: string }
> = {
  marca: { fondoIcono: 'bg-blue-50', colorIcono: '#1D4ED8', textoDetalle: 'text-slate-500' },
  info: { fondoIcono: 'bg-blue-50', colorIcono: '#2563EB', textoDetalle: 'text-slate-500' },
  exito: { fondoIcono: 'bg-emerald-50', colorIcono: '#059669', textoDetalle: 'text-emerald-700' },
  alerta: { fondoIcono: 'bg-amber-50', colorIcono: '#D97706', textoDetalle: 'text-amber-700' },
  peligro: { fondoIcono: 'bg-red-50', colorIcono: '#DC2626', textoDetalle: 'text-red-700' },
};

export default function HomeScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const dataRevision = useSyncStore((s) => s.dataRevision);
  const pendingCount = useSyncStore((s) => s.pendingCount);
  const failedCount = useSyncStore((s) => s.failedCount);
  const syncNow = useSyncStore((s) => s.syncNow);
  const isSyncing = useSyncStore((s) => s.isSyncing);

  const [dashboard, setDashboard] = useState<LocalDashboardData | null>(null);
  const [profile, setProfile] = useState<BusinessProfileRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pestanaActiva, setPestanaActiva] = useState<PestanaId>('caja');

  const loadData = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const [dash, bp] = await Promise.all([
        getLocalDashboardData(user.companyId),
        getBusinessProfile(user.companyId),
      ]);
      setDashboard(dash);
      setProfile(bp);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo leer la información local.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadData();
  }, [loadData, dataRevision]);

  const onRefresh = async () => {
    await syncNow();
    await loadData();
  };

  const totalQuotesCount = dashboard?.quotesByStatus.reduce((a, b) => a + b.count, 0) ?? 0;
  const totalColaSync = pendingCount + failedCount;

  const pestanas: { id: PestanaId; etiqueta: string; icono: string; contador?: number }[] = [
    { id: 'caja', etiqueta: 'Caja y Cobros', icono: 'wallet' },
    { id: 'ventas', etiqueta: 'Ventas', icono: 'trending-up' },
    { id: 'presupuestos', etiqueta: 'Presupuestos', icono: 'file-document', contador: totalQuotesCount },
    { id: 'accesos', etiqueta: 'Accesos', icono: 'sliders' },
  ];

  const accesosEquipo = [
    {
      titulo: 'Reportes gerenciales',
      subtitulo: 'Rentabilidad y flujo de caja',
      icono: 'chart-bar',
      ruta: '/(tabs)/more/reports',
      fondo: 'bg-blue-50',
      color: '#1D4ED8',
    },
    {
      titulo: 'Directorio de clientes',
      subtitulo: 'DNI, RUC y obras activas',
      icono: 'users',
      ruta: '/(tabs)/more/clients',
      fondo: 'bg-emerald-50',
      color: '#059669',
    },
    {
      titulo: 'Cuentas por cobrar',
      subtitulo: 'Seguimiento de cuotas pendientes',
      icono: 'credit-card',
      ruta: '/(tabs)/cashflow/receivables',
      fondo: 'bg-amber-50',
      color: '#D97706',
    },
    {
      titulo: 'Sync y respaldos',
      subtitulo: 'Cola local y copias JSON',
      icono: 'database',
      ruta: '/(tabs)/more/backups',
      fondo: 'bg-slate-100',
      color: '#475569',
    },
  ];

  const renderKpi = ({
    etiqueta,
    valor,
    icono,
    variante,
    detalle,
    ruta,
  }: {
    etiqueta: string;
    valor: number;
    icono: string;
    variante: VarianteKpi;
    detalle: string;
    ruta: string;
  }) => {
    const estilo = ESTILOS_KPI[variante];
    return (
      <Pressable
        onPress={() => router.push(ruta as never)}
        accessibilityRole="button"
        className="flex-1 bg-white rounded-2xl border border-slate-200/90 px-3.5 py-2.5 justify-between active:bg-slate-50">
        <View className="flex-row items-center justify-between gap-2">
          <Text className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex-1" numberOfLines={1}>
            {etiqueta}
          </Text>
          <View className={`w-7 h-7 rounded-lg items-center justify-center ${estilo.fondoIcono}`}>
            <AppIcon name={icono} size={15} color={estilo.colorIcono} />
          </View>
        </View>
        <View className="mt-1.5 flex-row items-baseline justify-between gap-2">
          <Text className="text-xl lg:text-2xl font-bold text-[#0B1F3A]">{valor}</Text>
          <Text className={`text-[11px] font-medium flex-1 text-right ${estilo.textoDetalle}`} numberOfLines={1}>
            {detalle}
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View className="flex-1 bg-slate-50 px-3 py-3 sm:px-5 sm:py-4 lg:px-7 lg:py-5 overflow-hidden">
      {/* NIVEL 1: Encabezado jerárquico y acciones principales */}
      <View className="flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-3 border-b border-slate-200/80">
        <View className="flex-row items-center justify-between gap-3">
          <View className="flex-1">
            <View className="flex-row items-center gap-2">
              <Text className="text-lg sm:text-xl font-bold text-[#0B1F3A] tracking-tight" numberOfLines={1}>
                {profile?.tradeName ?? user?.companyName ?? 'Inicio'}
              </Text>
              <View className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5">
                <Text className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                  Rol {user?.role ?? 'Usuario'}
                </Text>
              </View>
            </View>
            <Text className="text-xs text-slate-500 mt-0.5" numberOfLines={1}>
              {user?.fullName ?? 'Usuario'} · Resumen operativo y financiero en tiempo real
            </Text>
          </View>

          <Pressable
            onPress={() => void onRefresh()}
            disabled={isSyncing}
            accessibilityRole="button"
            accessibilityLabel="Sincronizar datos"
            className="lg:hidden w-9 h-9 rounded-xl bg-white border border-slate-200 items-center justify-center active:bg-slate-100">
            {isSyncing ? (
              <ActivityIndicator size={16} color={PALETA.primario} />
            ) : (
              <AppIcon name="sync" size={17} color="#0B1F3A" />
            )}
          </Pressable>
        </View>

        <View className="flex-row items-center gap-2">
          <Pressable
            onPress={() => router.push('/(tabs)/quotes/editor')}
            accessibilityRole="button"
            className="flex-1 lg:flex-none flex-row items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 active:bg-blue-700">
            <AppIcon name="plus" size={15} color="#FFFFFF" />
            <Text className="text-xs font-semibold text-white" numberOfLines={1}>
              Nueva cotización
            </Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/(tabs)/cashflow/movement-new')}
            accessibilityRole="button"
            className="flex-1 lg:flex-none flex-row items-center justify-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3 py-2 active:bg-slate-100">
            <AppIcon name="wallet" size={15} color="#1D4ED8" />
            <Text className="text-xs font-semibold text-slate-700" numberOfLines={1}>
              Movimiento
            </Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/(tabs)/billing/emit')}
            accessibilityRole="button"
            className="flex-1 lg:flex-none flex-row items-center justify-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3 py-2 active:bg-slate-100">
            <AppIcon name="receipt" size={15} color="#1D4ED8" />
            <Text className="text-xs font-semibold text-slate-700" numberOfLines={1}>
              Emitir boleta
            </Text>
          </Pressable>

          <Pressable
            onPress={() => void onRefresh()}
            disabled={isSyncing}
            accessibilityRole="button"
            accessibilityLabel="Sincronizar datos"
            className="hidden lg:flex w-9 h-9 rounded-xl bg-white border border-slate-200 items-center justify-center active:bg-slate-100">
            {isSyncing ? (
              <ActivityIndicator size={16} color={PALETA.primario} />
            ) : (
              <AppIcon name="sync" size={16} color="#0B1F3A" />
            )}
          </Pressable>
        </View>
      </View>

      {loading ? (
        <View className="flex-1 mt-4 bg-white rounded-2xl border border-slate-200 items-center justify-center gap-3">
          <ActivityIndicator size="large" color={PALETA.primario} />
          <Text className="text-sm text-slate-500">Cargando tablero gerencial...</Text>
        </View>
      ) : error ? (
        <View className="flex-1 mt-4 items-center justify-center">
          <View className="w-full max-w-lg bg-red-50 rounded-2xl border border-red-200 p-5 flex-row items-center gap-3">
            <AppIcon name="alert-circle" size={20} color="#DC2626" />
            <Text className="text-sm font-medium text-red-800 flex-1">{error}</Text>
            <Pressable
              onPress={() => void loadData()}
              className="rounded-lg bg-red-600 px-3 py-1.5 active:bg-red-700">
              <Text className="text-xs font-semibold text-white">Reintentar</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View className="flex-1 pt-3 gap-3 min-h-0">
          {/* NIVEL 2: Indicadores clave (2x2 en móvil, 4x1 en tablet/escritorio) */}
          <View className="flex-col md:flex-row gap-2.5">
            <View className="flex-row gap-2.5 flex-1">
              {renderKpi({
                etiqueta: 'Presupuestos',
                valor: totalQuotesCount,
                icono: 'file-document',
                variante: 'marca',
                detalle: 'Registrados',
                ruta: '/(tabs)/quotes',
              })}
              {renderKpi({
                etiqueta: 'Cuotas vencidas',
                valor: dashboard?.overdueInstallmentsCount ?? 0,
                icono: 'alert-circle',
                variante: dashboard && dashboard.overdueInstallmentsCount > 0 ? 'peligro' : 'exito',
                detalle:
                  dashboard && dashboard.overdueInstallmentsCount > 0 ? 'Con seguimiento' : 'Cartera al día',
                ruta: '/(tabs)/cashflow/receivables',
              })}
            </View>

            <View className="flex-row gap-2.5 flex-1">
              {renderKpi({
                etiqueta: 'Comprobantes mes',
                valor: dashboard?.monthlyReceiptsCount ?? 0,
                icono: 'receipt',
                variante: 'info',
                detalle: 'Emitidos',
                ruta: '/(tabs)/billing',
              })}
              {renderKpi({
                etiqueta: 'Cola de sync',
                valor: totalColaSync,
                icono: 'sync',
                variante: totalColaSync > 0 ? 'alerta' : 'exito',
                detalle: totalColaSync > 0 ? 'Pendientes' : 'Al día',
                ruta: '/(tabs)/more/backups',
              })}
            </View>
          </View>

          {/* NIVEL 3: Navegación por pestañas de sección */}
          <View className="flex-row bg-slate-200/75 p-1 rounded-xl gap-1">
            {pestanas.map((tab) => {
              const activa = pestanaActiva === tab.id;
              return (
                <Pressable
                  key={tab.id}
                  onPress={() => setPestanaActiva(tab.id)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activa }}
                  className={`flex-1 flex-row items-center justify-center gap-1.5 py-2 px-2 rounded-lg ${
                    activa ? 'bg-[#0B1F3A]' : 'active:bg-slate-300/60'
                  }`}>
                  <AppIcon name={tab.icono} size={15} color={activa ? '#FFFFFF' : '#475569'} />
                  <Text
                    className={`text-xs font-semibold ${activa ? 'text-white' : 'text-slate-600'}`}
                    numberOfLines={1}>
                    {tab.etiqueta}
                  </Text>
                  {tab.contador !== undefined && tab.contador > 0 ? (
                    <View
                      className={`hidden sm:flex rounded-full px-1.5 py-0.5 ${
                        activa ? 'bg-blue-500/30' : 'bg-slate-300/80'
                      }`}>
                      <Text className={`text-[10px] font-bold ${activa ? 'text-blue-100' : 'text-slate-700'}`}>
                        {tab.contador}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>

          {/* NIVEL 4: Panel de contenido activo (sin scroll de página) */}
          <View className="flex-1 min-h-0">
            {pestanaActiva === 'caja' && (
              <View className="flex-1 flex-col lg:flex-row gap-3">
                {/* Saldos reales de caja */}
                <View className="flex-1 bg-white rounded-2xl border border-slate-200/90 p-4 justify-between">
                  <View className="flex-row items-center justify-between pb-3 border-b border-slate-100">
                    <View className="flex-row items-center gap-2.5 flex-1">
                      <View className="w-8 h-8 rounded-xl bg-emerald-50 items-center justify-center">
                        <AppIcon name="wallet" size={16} color="#059669" />
                      </View>
                      <View className="flex-1">
                        <Text className="text-sm font-bold text-[#0B1F3A]" numberOfLines={1}>
                          Saldos reales de caja por moneda
                        </Text>
                        <Text className="text-xs text-slate-500" numberOfLines={1}>
                          Liquidez confirmada en cuentas activas
                        </Text>
                      </View>
                    </View>
                    <Pressable onPress={() => router.push('/(tabs)/cashflow')}>
                      <Text className="text-xs font-semibold text-blue-700">Ver caja</Text>
                    </Pressable>
                  </View>

                  <View className="flex-1 justify-center py-3">
                    {!dashboard || dashboard.balancesByCurrency.length === 0 ? (
                      <View className="rounded-xl bg-slate-50 border border-slate-200 p-4 items-center">
                        <Text className="text-sm text-slate-500">
                          Sin cuentas financieras registradas localmente.
                        </Text>
                      </View>
                    ) : (
                      <View className="flex-row flex-wrap gap-3">
                        {dashboard.balancesByCurrency.map((b) => (
                          <View
                            key={b.currencyIso}
                            className="flex-1 min-w-[160px] rounded-xl bg-emerald-50/70 border border-emerald-200/80 p-3.5">
                            <Text className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                              Disponible ({b.currencyIso})
                            </Text>
                            <Text className="mt-1 text-xl lg:text-2xl font-bold text-emerald-950">
                              {formatMoneyMinor(b.amountMinor, b.currencyIso)}
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                </View>

                {/* Cuentas por cobrar pendientes */}
                <View className="flex-1 bg-white rounded-2xl border border-slate-200/90 p-4 justify-between">
                  <View className="flex-row items-center justify-between pb-3 border-b border-slate-100">
                    <View className="flex-row items-center gap-2.5 flex-1">
                      <View className="w-8 h-8 rounded-xl bg-amber-50 items-center justify-center">
                        <AppIcon name="credit-card" size={16} color="#D97706" />
                      </View>
                      <View className="flex-1">
                        <Text className="text-sm font-bold text-[#0B1F3A]" numberOfLines={1}>
                          Cuentas por cobrar pendientes
                        </Text>
                        <Text className="text-xs text-slate-500" numberOfLines={1}>
                          Proyección de cuotas por recaudar
                        </Text>
                      </View>
                    </View>
                    <Pressable onPress={() => router.push('/(tabs)/cashflow/receivables')}>
                      <Text className="text-xs font-semibold text-blue-700">Gestionar cobros</Text>
                    </Pressable>
                  </View>

                  <View className="flex-1 justify-center py-3">
                    {!dashboard || dashboard.pendingReceivablesByCurrency.length === 0 ? (
                      <View className="rounded-xl bg-slate-50 border border-slate-200 p-4 items-center">
                        <Text className="text-sm text-slate-500">Sin cuotas pendientes por cobrar.</Text>
                      </View>
                    ) : (
                      <View className="gap-2">
                        {dashboard.pendingReceivablesByCurrency.map((p) => (
                          <View
                            key={p.currencyIso}
                            className="flex-row items-center justify-between rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-3">
                            <Text className="text-sm font-medium text-slate-700">
                              Por cobrar ({p.currencyIso})
                            </Text>
                            <Text className="text-base font-bold text-[#0B1F3A]">
                              {formatMoneyMinor(p.amountMinor, p.currencyIso)}
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                </View>
              </View>
            )}

            {pestanaActiva === 'ventas' && (
              <View className="flex-1 bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 justify-between">
                <View className="flex-row items-center justify-between pb-3 border-b border-slate-100">
                  <View className="flex-row items-center gap-2.5 flex-1">
                    <View className="w-9 h-9 rounded-xl bg-blue-50 items-center justify-center">
                      <AppIcon name="trending-up" size={18} color="#1D4ED8" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-base font-bold text-[#0B1F3A]" numberOfLines={1}>
                        Ventas emitidas en el mes
                      </Text>
                      <Text className="text-xs text-slate-500" numberOfLines={1}>
                        Total neto facturado descontando notas de crédito
                      </Text>
                    </View>
                  </View>
                  <Pressable onPress={() => router.push('/(tabs)/billing')}>
                    <Text className="text-xs font-semibold text-blue-700">Ver comprobantes</Text>
                  </Pressable>
                </View>

                <View className="flex-1 justify-center py-4">
                  {!dashboard || dashboard.monthlySalesByCurrency.length === 0 ? (
                    <View className="rounded-xl bg-slate-50 border border-slate-200 p-6 items-center gap-2">
                      <AppIcon name="receipt" size={24} color="#94A3B8" />
                      <Text className="text-sm text-slate-500 text-center">
                        Sin ventas facturadas registradas en el mes actual.
                      </Text>
                    </View>
                  ) : (
                    <View className="flex-row flex-wrap gap-3">
                      {dashboard.monthlySalesByCurrency.map((m) => (
                        <View
                          key={m.currencyIso}
                          className="flex-1 min-w-[210px] rounded-2xl bg-blue-50/70 border border-blue-200/80 p-4">
                          <Text className="text-xs font-semibold uppercase tracking-wider text-blue-700">
                            Total neto ({m.currencyIso})
                          </Text>
                          <Text className="mt-1.5 text-2xl lg:text-3xl font-bold text-[#0B1F3A]">
                            {formatMoneyMinor(m.amountMinor, m.currencyIso)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>

                <View className="pt-3 border-t border-slate-100 flex-row items-center justify-between">
                  <Text className="text-xs text-slate-500">
                    Comprobantes emitidos este mes:{' '}
                    <Text className="font-bold text-[#0B1F3A]">{dashboard?.monthlyReceiptsCount ?? 0}</Text>
                  </Text>
                  <Pressable
                    onPress={() => router.push('/(tabs)/billing/emit')}
                    className="flex-row items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 active:bg-blue-700">
                    <AppIcon name="receipt" size={14} color="#FFFFFF" />
                    <Text className="text-xs font-semibold text-white">Nuevo comprobante</Text>
                  </Pressable>
                </View>
              </View>
            )}

            {pestanaActiva === 'presupuestos' && (
              <View className="flex-1 bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 justify-between">
                <View className="flex-row items-center justify-between pb-3 border-b border-slate-100">
                  <View className="flex-row items-center gap-2.5 flex-1">
                    <View className="w-9 h-9 rounded-xl bg-blue-50 items-center justify-center">
                      <AppIcon name="file-document" size={18} color="#1D4ED8" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-base font-bold text-[#0B1F3A]" numberOfLines={1}>
                        Presupuestos por estado
                      </Text>
                      <Text className="text-xs text-slate-500" numberOfLines={1}>
                        Distribución actual de obras y cotizaciones
                      </Text>
                    </View>
                  </View>
                  <Pressable onPress={() => router.push('/(tabs)/quotes')}>
                    <Text className="text-xs font-semibold text-blue-700">Ver todos</Text>
                  </Pressable>
                </View>

                <View className="flex-1 justify-center py-3">
                  {!dashboard || dashboard.quotesByStatus.length === 0 ? (
                    <View className="rounded-xl bg-slate-50 border border-slate-200 p-6 items-center gap-2">
                      <AppIcon name="file-document" size={24} color="#94A3B8" />
                      <Text className="text-sm text-slate-500">Aún no hay presupuestos locales.</Text>
                    </View>
                  ) : (
                    <View className="gap-3">
                      {dashboard.quotesByStatus.map((q) => {
                        const porcentajeReal =
                          totalQuotesCount > 0 ? Math.round((q.count / totalQuotesCount) * 100) : 0;
                        const anchoBarra = totalQuotesCount > 0 ? Math.max(6, porcentajeReal) : 0;
                        return (
                          <View key={q.status} className="gap-1.5">
                            <View className="flex-row items-center justify-between">
                              <InsigniaEstado texto={q.status} />
                              <View className="flex-row items-center gap-2">
                                <Text className="text-xs text-slate-400">{porcentajeReal}%</Text>
                                <Text className="text-sm font-bold text-[#0B1F3A]">{q.count}</Text>
                              </View>
                            </View>
                            <View className="h-2 rounded-full bg-slate-100 overflow-hidden">
                              <View className="h-2 rounded-full bg-blue-600" style={{ width: `${anchoBarra}%` }} />
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>

                <View className="pt-3 border-t border-slate-100 flex-row items-center justify-between">
                  <Text className="text-xs text-slate-500">
                    Total general:{' '}
                    <Text className="font-bold text-[#0B1F3A]">{totalQuotesCount} presupuestos</Text>
                  </Text>
                  <Pressable
                    onPress={() => router.push('/(tabs)/quotes/editor')}
                    className="flex-row items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 active:bg-blue-700">
                    <AppIcon name="plus" size={14} color="#FFFFFF" />
                    <Text className="text-xs font-semibold text-white">Crear cotización</Text>
                  </Pressable>
                </View>
              </View>
            )}

            {pestanaActiva === 'accesos' && (
              <View className="flex-1 bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 justify-between">
                <View className="flex-row items-center gap-2.5 pb-3 border-b border-slate-100">
                  <View className="w-9 h-9 rounded-xl bg-slate-100 items-center justify-center">
                    <AppIcon name="sliders" size={18} color="#0B1F3A" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-base font-bold text-[#0B1F3A]" numberOfLines={1}>
                      Accesos rápidos del equipo
                    </Text>
                    <Text className="text-xs text-slate-500" numberOfLines={1}>
                      Atajos directos a módulos operativos y de control
                    </Text>
                  </View>
                </View>

                <View className="flex-1 justify-center gap-3 pt-3">
                  <View className="flex-row gap-3 flex-1">
                    {accesosEquipo.slice(0, 2).map((acceso) => (
                      <Pressable
                        key={acceso.ruta}
                        onPress={() => router.push(acceso.ruta as never)}
                        accessibilityRole="button"
                        className="flex-1 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 justify-between active:bg-slate-100">
                        <View className={`w-10 h-10 rounded-xl items-center justify-center ${acceso.fondo}`}>
                          <AppIcon name={acceso.icono} size={20} color={acceso.color} />
                        </View>
                        <View className="mt-2">
                          <Text className="text-sm font-bold text-[#0B1F3A]" numberOfLines={1}>
                            {acceso.titulo}
                          </Text>
                          <Text className="text-xs text-slate-500 mt-0.5" numberOfLines={2}>
                            {acceso.subtitulo}
                          </Text>
                        </View>
                      </Pressable>
                    ))}
                  </View>

                  <View className="flex-row gap-3 flex-1">
                    {accesosEquipo.slice(2, 4).map((acceso) => (
                      <Pressable
                        key={acceso.ruta}
                        onPress={() => router.push(acceso.ruta as never)}
                        accessibilityRole="button"
                        className="flex-1 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 justify-between active:bg-slate-100">
                        <View className={`w-10 h-10 rounded-xl items-center justify-center ${acceso.fondo}`}>
                          <AppIcon name={acceso.icono} size={20} color={acceso.color} />
                        </View>
                        <View className="mt-2">
                          <Text className="text-sm font-bold text-[#0B1F3A]" numberOfLines={1}>
                            {acceso.titulo}
                          </Text>
                          <Text className="text-xs text-slate-500 mt-0.5" numberOfLines={2}>
                            {acceso.subtitulo}
                          </Text>
                        </View>
                      </Pressable>
                    ))}
                  </View>
                </View>
              </View>
            )}
          </View>
        </View>
      )}
    </View>
  );
}