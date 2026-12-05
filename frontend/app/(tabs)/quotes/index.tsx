import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { Searchbar } from 'react-native-paper';

import { EstadoVacio } from '@/componentes/diseno/EstadoVacio';
import { InsigniaEstado } from '@/componentes/diseno/InsigniaEstado';
import { AppIcon } from '@/components/ui/AppIcon';
import { listQuotes, type QuoteRow } from '@/database/repositories/quotesRepository';
import { formatMoneyMinor } from '@/domain/currency';
import { canEditClients, useAuthStore } from '@/store/useAuthStore';
import { useSyncStore } from '@/store/useSyncStore';
import { PALETA } from '@/tema/paleta';

const PESTANAS_ESTADO = [
  { valor: 'TODOS', etiqueta: 'Todos' },
  { valor: 'BORRADOR', etiqueta: 'Borrador' },
  { valor: 'EMITIDO', etiqueta: 'Emitidos' },
  { valor: 'ACEPTADO', etiqueta: 'Aceptados' },
] as const;

export default function QuotesListScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const canCreate = canEditClients(user);
  const dataRevision = useSyncStore((s) => s.dataRevision);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('TODOS');
  const [items, setItems] = useState<Array<QuoteRow & { clientName: string }>>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    if (!user) return;
    try {
      setItems(await listQuotes(user.companyId, search, statusFilter));
    } finally {
      setLoading(false);
    }
  }, [user, search, statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData, dataRevision]);

  const resumen = useMemo(() => {
    const pendientes = items.filter((i) => i.syncStatus !== 'synced').length;
    const porMoneda = new Map<string, number>();
    for (const q of items) {
      porMoneda.set(q.currencyIso, (porMoneda.get(q.currencyIso) ?? 0) + q.totalFinalMinor);
    }
    return {
      total: items.length,
      pendientes,
      totales: Array.from(porMoneda.entries()),
    };
  }, [items]);

  return (
    <View className="flex-1 bg-slate-50 px-3 py-3 sm:px-5 sm:py-4 lg:px-7 lg:py-5 overflow-hidden">
      {/* NIVEL 1: Encabezado jerárquico */}
      <View className="flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pb-3 border-b border-slate-200/80">
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Text className="text-lg sm:text-xl font-bold text-[#0B1F3A] tracking-tight" numberOfLines={1}>
              Presupuestos de obra
            </Text>
            <View className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5">
              <Text className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                Módulo Comercial
              </Text>
            </View>
          </View>
          <Text className="text-xs text-slate-500 mt-0.5" numberOfLines={1}>
            Cotizaciones paramétricas, estados de aprobación y exportación A4
          </Text>
        </View>

        {canCreate ? (
          <Pressable
            onPress={() => router.push('/(tabs)/quotes/editor')}
            accessibilityRole="button"
            className="flex-row items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 active:bg-blue-700">
            <AppIcon name="plus" size={15} color="#FFFFFF" />
            <Text className="text-xs font-semibold text-white">Nuevo presupuesto</Text>
          </Pressable>
        ) : null}
      </View>

      {/* NIVEL 2: Buscador + resumen compacto */}
      <View className="pt-3 gap-2.5">
        <View className="flex-col md:flex-row md:items-center gap-2.5">
          <View className="flex-1 rounded-xl bg-white border border-slate-200/90 overflow-hidden">
            <Searchbar
              placeholder="Buscar por proyecto, código o número"
              value={search}
              onChangeText={setSearch}
              inputStyle={{ fontSize: 13, minHeight: 0 }}
              style={{ backgroundColor: '#FFFFFF', height: 40, elevation: 0 }}
            />
          </View>

          <View className="flex-row items-center gap-2">
            <View className="flex-1 md:flex-none rounded-xl bg-white border border-slate-200/90 px-3 py-2 flex-row items-center justify-between gap-2">
              <Text className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Resultados
              </Text>
              <Text className="text-sm font-bold text-[#0B1F3A]">{resumen.total}</Text>
            </View>
            {resumen.totales.slice(0, 1).map(([currency, amount]) => (
              <View
                key={currency}
                className="flex-1 md:flex-none rounded-xl bg-blue-50/70 border border-blue-200/80 px-3 py-2 flex-row items-center justify-between gap-2">
                <Text className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">
                  Total ({currency})
                </Text>
                <Text className="text-sm font-bold text-[#0B1F3A]">
                  {formatMoneyMinor(amount, currency)}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* NIVEL 3: Pestañas por estado */}
        <View className="flex-row bg-slate-200/75 p-1 rounded-xl gap-1">
          {PESTANAS_ESTADO.map((tab) => {
            const activa = statusFilter === tab.valor;
            return (
              <Pressable
                key={tab.valor}
                onPress={() => setStatusFilter(tab.valor)}
                accessibilityRole="tab"
                accessibilityState={{ selected: activa }}
                className={`flex-1 items-center justify-center py-2 px-2 rounded-lg ${
                  activa ? 'bg-[#0B1F3A]' : 'active:bg-slate-300/60'
                }`}>
                <Text
                  className={`text-xs font-semibold ${activa ? 'text-white' : 'text-slate-600'}`}
                  numberOfLines={1}>
                  {tab.etiqueta}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* NIVEL 4: Listado acotado sin scroll de página */}
      <View className="flex-1 min-h-0 mt-3 bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
        {loading ? (
          <View className="flex-1 items-center justify-center gap-3">
            <ActivityIndicator size="large" color={PALETA.primario} />
            <Text className="text-sm text-slate-500">Cargando presupuestos...</Text>
          </View>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={
              items.length === 0 ? { flexGrow: 1, justifyContent: 'center', padding: 16 } : { paddingVertical: 4 }
            }
            ListEmptyComponent={
              <EstadoVacio
                icono="file-document"
                titulo="No hay presupuestos registrados"
                descripcion="Crea tu primera cotización técnica con plantillas o partidas manuales incluso sin conexión."
                textoAccion={canCreate ? 'Nuevo presupuesto' : undefined}
                alPresionarAccion={canCreate ? () => router.push('/(tabs)/quotes/editor') : undefined}
              />
            }
            ItemSeparatorComponent={() => <View className="h-[1px] bg-slate-100 mx-4" />}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => router.push(`/(tabs)/quotes/${item.id}`)}
                className="px-4 py-3.5 active:bg-slate-50">
                <View className="flex-col md:flex-row md:items-center justify-between gap-2.5">
                  <View className="flex-1 gap-1">
                    <View className="flex-row items-center flex-wrap gap-2">
                      <Text className="text-sm font-bold text-[#0B1F3A]" numberOfLines={1}>
                        {item.projectName}
                      </Text>
                      {item.isDemo ? <InsigniaEstado texto="Demo" variante="info" /> : null}
                    </View>
                    <Text className="text-xs text-slate-500" numberOfLines={1}>
                      {item.quoteNumber ?? item.localCode} · Cliente: {item.clientName}
                    </Text>
                    <View className="flex-row flex-wrap items-center gap-1.5 mt-0.5">
                      <InsigniaEstado texto={item.status} />
                      <InsigniaEstado
                        texto={item.syncStatus === 'synced' ? 'Sincronizado' : 'Pendiente sync'}
                        variante={item.syncStatus === 'synced' ? 'exito' : 'alerta'}
                      />
                    </View>
                  </View>

                  <View className="flex-row md:flex-col items-center md:items-end justify-between border-t md:border-t-0 border-slate-100 pt-2 md:pt-0">
                    <Text className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Total cotizado
                    </Text>
                    <Text className="text-base lg:text-lg font-bold text-blue-700">
                      {formatMoneyMinor(item.totalFinalMinor, item.currencyIso)}
                    </Text>
                  </View>
                </View>
              </Pressable>
            )}
          />
        )}
      </View>
    </View>
  );
}