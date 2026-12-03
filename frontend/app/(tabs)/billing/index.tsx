import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import { Searchbar } from 'react-native-paper';

import { EstadoVacio } from '@/componentes/diseno/EstadoVacio';
import { InsigniaEstado } from '@/componentes/diseno/InsigniaEstado';
import { AppIcon } from '@/components/ui/AppIcon';
import { listReceipts, type ReceiptRow } from '@/database/repositories/receiptsRepository';
import { formatMoneyMinor } from '@/domain/currency';
import { canManageCash, useAuthStore } from '@/store/useAuthStore';
import { useSyncStore } from '@/store/useSyncStore';

const FILTER_TABS = [
  { valor: 'TODOS', etiqueta: 'Todos' },
  { valor: 'BOLETA', etiqueta: 'Boletas' },
  { valor: 'FACTURA', etiqueta: 'Facturas' },
  { valor: 'NOTA_VENTA', etiqueta: 'Nota venta' },
  { valor: 'RECIBO_ADELANTO', etiqueta: 'Adelantos' },
  { valor: 'NOTA_CREDITO', etiqueta: 'N. Crédito' },
] as const;

export default function BillingIndexScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const canEmit = canManageCash(user);
  const dataRevision = useSyncStore((s) => s.dataRevision);
  const notice = useSyncStore((s) => s.lastReconciledReceiptNotice);
  const clearNotice = useSyncStore((s) => s.clearReconciledReceiptNotice);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('TODOS');
  const [rows, setRows] = useState<ReceiptRow[]>([]);

  const load = useCallback(async () => {
    if (!user) return;
    setRows(await listReceipts(user.companyId, search, typeFilter));
  }, [user, search, typeFilter]);

  useEffect(() => {
    void load();
  }, [load, dataRevision]);

  const totalPorMoneda = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rows) {
      map.set(r.currencyIso, (map.get(r.currencyIso) ?? 0) + r.totalAmountMinor);
    }
    return Array.from(map.entries());
  }, [rows]);

  return (
    <View className="flex-1 bg-slate-50 px-3 py-3 sm:px-5 sm:py-4 lg:px-7 lg:py-5 overflow-hidden">
      {/* NIVEL 1: Encabezado jerárquico */}
      <View className="flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pb-3 border-b border-slate-200/80">
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Text className="text-lg sm:text-xl font-bold text-[#0B1F3A] tracking-tight" numberOfLines={1}>
              Boletas y comprobantes
            </Text>
            <View className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5">
              <Text className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                Facturación
              </Text>
            </View>
          </View>
          <Text className="text-xs text-slate-500 mt-0.5" numberOfLines={1}>
            Comprobantes emitidos, notas de crédito, constancias provisionales y PDF
          </Text>
        </View>

        {canEmit ? (
          <Pressable
            onPress={() => router.push('/(tabs)/billing/emit')}
            accessibilityRole="button"
            className="flex-row items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 active:bg-blue-700">
            <AppIcon name="plus" size={15} color="#FFFFFF" />
            <Text className="text-xs font-semibold text-white">Emitir comprobante</Text>
          </Pressable>
        ) : null}
      </View>

      {/* Aviso de comprobante conciliado */}
      {notice ? (
        <View className="mt-3 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex-col md:flex-row md:items-center justify-between gap-2.5">
          <View className="flex-row items-center gap-2.5 flex-1">
            <View className="w-8 h-8 rounded-lg bg-emerald-100 items-center justify-center">
              <AppIcon name="check-circle" size={18} color="#059669" />
            </View>
            <Text className="text-xs sm:text-sm font-medium text-emerald-900 flex-1">
              {notice.fullNumber} emitida oficialmente — Toca para abrir y compartir PDF definitivo.
            </Text>
          </View>
          <View className="flex-row items-center gap-2">
            <Pressable
              onPress={() => {
                const targetId = notice.receiptId;
                clearNotice();
                router.push(`/(tabs)/billing/${targetId}`);
              }}
              className="rounded-lg bg-emerald-700 px-3 py-1.5 active:bg-emerald-800">
              <Text className="text-xs font-semibold text-white">Abrir comprobante</Text>
            </Pressable>
            <Pressable
              onPress={() => clearNotice()}
              className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 active:bg-emerald-50">
              <Text className="text-xs font-semibold text-emerald-800">Cerrar</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* NIVEL 2: Buscador + totales de vista */}
      <View className="pt-3 gap-2.5">
        <View className="flex-col md:flex-row md:items-center gap-2.5">
          <View className="flex-1 rounded-xl bg-white border border-slate-200/90 overflow-hidden">
            <Searchbar
              placeholder="Buscar por cliente, serie o correlativo"
              value={search}
              onChangeText={setSearch}
              inputStyle={{ fontSize: 13, minHeight: 0 }}
              style={{ backgroundColor: '#FFFFFF', height: 40, elevation: 0 }}
            />
          </View>

          <View className="flex-row items-center gap-2">
            <View className="flex-1 md:flex-none rounded-xl bg-white border border-slate-200/90 px-3 py-2 flex-row items-center justify-between gap-2">
              <Text className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Emitidos
              </Text>
              <Text className="text-sm font-bold text-[#0B1F3A]">{rows.length}</Text>
            </View>
            {totalPorMoneda.slice(0, 1).map(([currency, amount]) => (
              <View
                key={currency}
                className="flex-1 md:flex-none rounded-xl bg-blue-50/70 border border-blue-200/80 px-3 py-2 flex-row items-center justify-between gap-2">
                <Text className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">
                  Importe ({currency})
                </Text>
                <Text className="text-sm font-bold text-[#0B1F3A]">
                  {formatMoneyMinor(amount, currency)}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* NIVEL 3: Pestañas por tipo de comprobante */}
        <View className="bg-slate-200/75 p-1 rounded-xl">
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ flexGrow: 1, gap: 4 }}>
            {FILTER_TABS.map((tab) => {
              const activa = typeFilter === tab.valor;
              return (
                <Pressable
                  key={tab.valor}
                  onPress={() => setTypeFilter(tab.valor)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activa }}
                  className={`flex-1 items-center justify-center py-2 px-3 rounded-lg ${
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
          </ScrollView>
        </View>
      </View>

      {/* NIVEL 4: Listado acotado sin scroll de página */}
      <View className="flex-1 min-h-0 mt-3 bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
        <FlatList
          data={rows}
          keyExtractor={(rec) => rec.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={
            rows.length === 0 ? { flexGrow: 1, justifyContent: 'center', padding: 16 } : { paddingVertical: 4 }
          }
          ListEmptyComponent={
            <EstadoVacio
              icono="receipt"
              titulo="Sin comprobantes en esta vista"
              descripcion="No se encontraron comprobantes con los filtros actuales."
              textoAccion={canEmit ? 'Emitir comprobante' : undefined}
              alPresionarAccion={canEmit ? () => router.push('/(tabs)/billing/emit') : undefined}
            />
          }
          ItemSeparatorComponent={() => <View className="h-[1px] bg-slate-100 mx-4" />}
          renderItem={({ item: rec }) => (
            <Pressable
              onPress={() => router.push(`/(tabs)/billing/${rec.id}`)}
              className="px-4 py-3.5 active:bg-slate-50">
              <View className="flex-col md:flex-row md:items-center justify-between gap-2.5">
                <View className="flex-1 gap-1">
                  <Text className="text-sm font-bold text-[#0B1F3A]" numberOfLines={1}>
                    {rec.fullNumber ?? rec.localReceiptCode}
                  </Text>
                  <Text className="text-xs text-slate-500" numberOfLines={1}>
                    {rec.clientName} · {new Date(rec.issuedAtUtc).toLocaleDateString('es-PE')}
                  </Text>
                  <View className="flex-row flex-wrap gap-1.5 mt-0.5">
                    <InsigniaEstado texto={rec.documentType} />
                    <InsigniaEstado texto={rec.status} />
                    <InsigniaEstado texto={rec.taxStatus} />
                  </View>
                </View>

                <View className="flex-row md:flex-col items-center md:items-end justify-between border-t md:border-t-0 border-slate-100 pt-2 md:pt-0">
                  <Text className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Importe
                  </Text>
                  <Text className="text-base lg:text-lg font-bold text-blue-700">
                    {formatMoneyMinor(rec.totalAmountMinor, rec.currencyIso)}
                  </Text>
                </View>
              </View>
            </Pressable>
          )}
        />
      </View>
    </View>
  );
}