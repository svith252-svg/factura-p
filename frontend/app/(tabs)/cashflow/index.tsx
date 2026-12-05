import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { Button, Searchbar, TextInput } from 'react-native-paper';

import { EstadoVacio } from '@/componentes/diseno/EstadoVacio';
import { InsigniaEstado } from '@/componentes/diseno/InsigniaEstado';
import { AppIcon } from '@/components/ui/AppIcon';
import { FormModal } from '@/components/ui/FormModal';
import {
  isInflowMovementType,
  listCashMovements,
  reverseCashMovementOffline,
  type AccountWithBalance,
  type CashMovementRow,
} from '@/database/repositories/cashflowRepository';
import { formatMoneyMinor } from '@/domain/currency';
import { canManageCash, canRecordCashMovement, useAuthStore } from '@/store/useAuthStore';
import { useCashSessionStore } from '@/store/useCashSessionStore';
import { useSyncStore } from '@/store/useSyncStore';
import { PALETA } from '@/tema/paleta';

type PestanaCaja = 'cuentas' | 'movimientos';

export default function CashFlowIndexScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const canCash = canManageCash(user);
  const canMove = canRecordCashMovement(user);

  const dataRevision = useSyncStore((s) => s.dataRevision);
  const isOnline = useSyncStore((s) => s.isOnline);
  const refreshCounts = useSyncStore((s) => s.refreshCounts);
  const syncNow = useSyncStore((s) => s.syncNow);

  const accounts = useCashSessionStore((s) => s.accounts);
  const activeSessionsByAccount = useCashSessionStore((s) => s.activeSessionsByAccount);
  const refreshCashState = useCashSessionStore((s) => s.refreshCashState);

  const [pestanaActiva, setPestanaActiva] = useState<PestanaCaja>('cuentas');
  const [movementSearch, setMovementSearch] = useState('');
  const [movements, setMovements] = useState<CashMovementRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [reverseTarget, setReverseTarget] = useState<CashMovementRow | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reverseError, setReverseError] = useState<string | null>(null);
  const [submittingReverse, setSubmittingReverse] = useState(false);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      await refreshCashState(user.companyId);
      const movs = await listCashMovements(user.companyId);
      setMovements(movs.slice(0, 40));
    } finally {
      setLoading(false);
    }
  }, [user, refreshCashState]);

  useEffect(() => {
    void loadData();
  }, [loadData, dataRevision]);

  const totalsByCurrency = useMemo(() => {
    const grouped = new Map<string, number>();
    for (const acc of accounts) {
      if (!acc.isActive) continue;
      grouped.set(acc.currencyIso, (grouped.get(acc.currencyIso) ?? 0) + acc.currentBalanceMinor);
    }
    return Array.from(grouped.entries());
  }, [accounts]);

  const accountNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of accounts) map.set(a.id, a.name);
    return map;
  }, [accounts]);

  const filteredMovements = useMemo(() => {
    const q = movementSearch.trim().toLowerCase();
    if (!q) return movements;
    return movements.filter((mov) => {
      const accountName = (accountNameById.get(mov.financialAccountId) ?? '').toLowerCase();
      return (
        mov.description.toLowerCase().includes(q) ||
        mov.paymentMethod.toLowerCase().includes(q) ||
        accountName.includes(q)
      );
    });
  }, [movements, movementSearch, accountNameById]);

  const handleConfirmReverse = async () => {
    if (!user || !reverseTarget) return;
    setReverseError(null);
    setSubmittingReverse(true);
    try {
      const activeSess = activeSessionsByAccount[reverseTarget.financialAccountId];
      await reverseCashMovementOffline(reverseTarget, user.id, reverseReason, activeSess?.id ?? null);
      await refreshCounts();
      await loadData();
      setReverseTarget(null);
      setReverseReason('');
      if (isOnline) void syncNow();
    } catch (e) {
      setReverseError(e instanceof Error ? e.message : 'No se pudo extornar el movimiento.');
    } finally {
      setSubmittingReverse(false);
    }
  };

  if (loading && accounts.length === 0) {
    return (
      <View className="flex-1 bg-slate-50 items-center justify-center gap-3">
        <ActivityIndicator size="large" color={PALETA.primario} />
        <Text className="text-sm text-slate-500">Cargando caja y tesorería...</Text>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-slate-50 px-3 py-3 sm:px-5 sm:py-4 lg:px-7 lg:py-5 overflow-hidden">
      {/* NIVEL 1: Encabezado jerárquico y acciones operativas */}
      <View className="flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-3 border-b border-slate-200/80">
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Text className="text-lg sm:text-xl font-bold text-[#0B1F3A] tracking-tight" numberOfLines={1}>
              Caja y tesorería
            </Text>
            <View className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5">
              <Text className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                Tesorería
              </Text>
            </View>
          </View>
          <Text className="text-xs text-slate-500 mt-0.5" numberOfLines={1}>
            Saldos reales, turnos de caja, cuentas por cobrar y movimientos auditables
          </Text>
        </View>

        <View className="flex-row flex-wrap items-center gap-2">
          {canCash ? (
            <Pressable
              onPress={() => router.push('/(tabs)/cashflow/session')}
              accessibilityRole="button"
              className="flex-row items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 active:bg-blue-700">
              <AppIcon name="clock" size={14} color="#FFFFFF" />
              <Text className="text-xs font-semibold text-white">Turno de caja</Text>
            </Pressable>
          ) : null}

          {canMove ? (
            <Pressable
              onPress={() => router.push('/(tabs)/cashflow/movement-new')}
              accessibilityRole="button"
              className="flex-row items-center justify-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3 py-2 active:bg-slate-100">
              <AppIcon name="plus" size={14} color="#1D4ED8" />
              <Text className="text-xs font-semibold text-slate-700">Movimiento</Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => router.push('/(tabs)/cashflow/receivables')}
            accessibilityRole="button"
            className="flex-row items-center justify-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3 py-2 active:bg-slate-100">
            <AppIcon name="credit-card" size={14} color="#D97706" />
            <Text className="text-xs font-semibold text-slate-700">Por cobrar</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/(tabs)/cashflow/accounts')}
            accessibilityRole="button"
            className="flex-row items-center justify-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3 py-2 active:bg-slate-100">
            <AppIcon name="sliders" size={14} color="#475569" />
            <Text className="text-xs font-semibold text-slate-700">Cuentas y categorías</Text>
          </Pressable>
        </View>
      </View>

      {/* NIVEL 2: Saldos consolidados */}
      {totalsByCurrency.length > 0 ? (
        <View className="flex-row flex-wrap gap-2.5 pt-3">
          {totalsByCurrency.map(([currency, total]) => {
            const positivo = total >= 0;
            return (
              <View
                key={currency}
                className="flex-1 min-w-[160px] bg-white rounded-2xl border border-slate-200/90 px-3.5 py-2.5 flex-row items-center justify-between gap-2">
                <View className="flex-1">
                  <Text className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Saldo disponible ({currency})
                  </Text>
                  <Text
                    className={`text-lg lg:text-xl font-bold mt-0.5 ${
                      positivo ? 'text-emerald-800' : 'text-red-700'
                    }`}>
                    {formatMoneyMinor(total, currency)}
                  </Text>
                </View>
                <View
                  className={`w-8 h-8 rounded-xl items-center justify-center ${
                    positivo ? 'bg-emerald-50' : 'bg-red-50'
                  }`}>
                  <AppIcon name="wallet" size={16} color={positivo ? '#059669' : '#DC2626'} />
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      {/* NIVEL 3: Pestañas por sección */}
      <View className="pt-3">
        <View className="flex-row bg-slate-200/75 p-1 rounded-xl gap-1">
          <Pressable
            onPress={() => setPestanaActiva('cuentas')}
            accessibilityRole="tab"
            accessibilityState={{ selected: pestanaActiva === 'cuentas' }}
            className={`flex-1 flex-row items-center justify-center gap-1.5 py-2 px-3 rounded-lg ${
              pestanaActiva === 'cuentas' ? 'bg-[#0B1F3A]' : 'active:bg-slate-300/60'
            }`}>
            <AppIcon
              name="credit-card"
              size={15}
              color={pestanaActiva === 'cuentas' ? '#FFFFFF' : '#475569'}
            />
            <Text
              className={`text-xs font-semibold ${
                pestanaActiva === 'cuentas' ? 'text-white' : 'text-slate-600'
              }`}>
              Cuentas financieras
            </Text>
            <View
              className={`rounded-full px-1.5 py-0.5 ${
                pestanaActiva === 'cuentas' ? 'bg-blue-500/30' : 'bg-slate-300/80'
              }`}>
              <Text
                className={`text-[10px] font-bold ${
                  pestanaActiva === 'cuentas' ? 'text-blue-100' : 'text-slate-700'
                }`}>
                {accounts.length}
              </Text>
            </View>
          </Pressable>

          <Pressable
            onPress={() => setPestanaActiva('movimientos')}
            accessibilityRole="tab"
            accessibilityState={{ selected: pestanaActiva === 'movimientos' }}
            className={`flex-1 flex-row items-center justify-center gap-1.5 py-2 px-3 rounded-lg ${
              pestanaActiva === 'movimientos' ? 'bg-[#0B1F3A]' : 'active:bg-slate-300/60'
            }`}>
            <AppIcon
              name="trending-up"
              size={15}
              color={pestanaActiva === 'movimientos' ? '#FFFFFF' : '#475569'}
            />
            <Text
              className={`text-xs font-semibold ${
                pestanaActiva === 'movimientos' ? 'text-white' : 'text-slate-600'
              }`}>
              Movimientos recientes
            </Text>
            <View
              className={`rounded-full px-1.5 py-0.5 ${
                pestanaActiva === 'movimientos' ? 'bg-blue-500/30' : 'bg-slate-300/80'
              }`}>
              <Text
                className={`text-[10px] font-bold ${
                  pestanaActiva === 'movimientos' ? 'text-blue-100' : 'text-slate-700'
                }`}>
                {movements.length}
              </Text>
            </View>
          </Pressable>
        </View>
      </View>

      {/* NIVEL 4: Panel de pestaña activa sin scroll de página */}
      <View className="flex-1 min-h-0 mt-3 bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
        {pestanaActiva === 'cuentas' ? (
          <FlatList
            data={accounts}
            keyExtractor={(acc) => acc.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={
              accounts.length === 0 ? { flexGrow: 1, justifyContent: 'center', padding: 16 } : { padding: 12, gap: 10 }
            }
            ListEmptyComponent={
              <EstadoVacio
                icono="credit-card"
                titulo="No hay cuentas financieras activas"
                descripcion="Configura cajas o cuentas bancarias desde Cuentas y categorías."
                textoAccion="Ir a cuentas"
                alPresionarAccion={() => router.push('/(tabs)/cashflow/accounts')}
              />
            }
            renderItem={({ item: acc }: { item: AccountWithBalance }) => {
              const activeSess = activeSessionsByAccount[acc.id];
              return (
                <View className="rounded-xl border border-slate-200/90 bg-slate-50/60 px-4 py-3 flex-row items-center justify-between gap-3">
                  <View className="flex-1 gap-1">
                    <Text className="text-sm font-bold text-[#0B1F3A]" numberOfLines={1}>
                      {acc.name}
                    </Text>
                    <View className="flex-row flex-wrap items-center gap-1.5">
                      <InsigniaEstado texto={`${acc.accountType} · ${acc.currencyIso}`} variante="neutro" />
                      {acc.requiresCashSession ? (
                        <InsigniaEstado
                          texto={activeSess ? 'ABIERTA' : 'CERRADA'}
                          variante={activeSess ? 'exito' : 'alerta'}
                        />
                      ) : null}
                    </View>
                    {acc.requiresCashSession && activeSess ? (
                      <Text className="text-xs text-slate-500">
                        Esperado al cierre:{' '}
                        {formatMoneyMinor(activeSess.expectedClosingAmountMinor, acc.currencyIso)}
                      </Text>
                    ) : null}
                  </View>

                  <View className="items-end">
                    <Text className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Saldo actual
                    </Text>
                    <Text className="text-base lg:text-lg font-bold text-blue-700">
                      {formatMoneyMinor(acc.currentBalanceMinor, acc.currencyIso)}
                    </Text>
                  </View>
                </View>
              );
            }}
          />
        ) : (
          <View className="flex-1 min-h-0">
            <View className="px-3.5 py-2.5 border-b border-slate-100 flex-row items-center gap-2">
              <View className="flex-1 rounded-xl bg-slate-50 border border-slate-200/80 overflow-hidden">
                <Searchbar
                  placeholder="Filtrar por descripción, cuenta o método..."
                  value={movementSearch}
                  onChangeText={setMovementSearch}
                  inputStyle={{ fontSize: 13, minHeight: 0 }}
                  style={{ backgroundColor: PALETA.superficieSuave, height: 38, elevation: 0 }}
                />
              </View>
              <View className="rounded-lg bg-slate-100 px-2.5 py-1.5">
                <Text className="text-[11px] font-bold text-slate-600">{filteredMovements.length}</Text>
              </View>
            </View>

            <FlatList
              data={filteredMovements}
              keyExtractor={(mov) => mov.id}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={
                filteredMovements.length === 0
                  ? { flexGrow: 1, justifyContent: 'center', padding: 16 }
                  : { paddingVertical: 4 }
              }
              ListEmptyComponent={
                <EstadoVacio
                  icono="wallet"
                  titulo="Sin movimientos registrados"
                  descripcion="Registra ingresos, egresos o transferencias entre cuentas desde el botón superior."
                />
              }
              ItemSeparatorComponent={() => <View className="h-[1px] bg-slate-100 mx-4" />}
              renderItem={({ item: mov }) => {
                const inflow = isInflowMovementType(mov.movementType);
                const canReverse =
                  canCash &&
                  mov.status === 'CONFIRMADO' &&
                  !mov.reversalOfMovementId &&
                  mov.movementType !== 'AJUSTE_SOBRANTE' &&
                  mov.movementType !== 'AJUSTE_FALTANTE';
                return (
                  <View className="px-4 py-3 flex-row items-center justify-between gap-3">
                    <View className="flex-1 gap-1">
                      <Text className="text-sm font-semibold text-[#0B1F3A]" numberOfLines={1}>
                        {mov.description}
                      </Text>
                      <View className="flex-row flex-wrap items-center gap-2">
                        <Text className="text-xs text-slate-500">
                          {accountNameById.get(mov.financialAccountId) ?? 'Cuenta'} · {mov.paymentMethod} ·{' '}
                          {new Date(mov.occurredAtUtc).toLocaleDateString('es-PE')}
                        </Text>
                        <InsigniaEstado texto={mov.status} />
                      </View>
                    </View>

                    <View className="items-end gap-1">
                      <Text className={`text-sm font-bold ${inflow ? 'text-emerald-700' : 'text-red-700'}`}>
                        {inflow ? '+' : '-'}
                        {formatMoneyMinor(mov.amountMinor, mov.currencyIso)}
                      </Text>
                      {canReverse ? (
                        <Pressable
                          onPress={() => {
                            setReverseTarget(mov);
                            setReverseReason('');
                            setReverseError(null);
                          }}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 active:bg-slate-100">
                          <Text className="text-[11px] font-semibold text-blue-700">Extornar</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                );
              }}
            />
          </View>
        )}
      </View>

      <FormModal
        visible={Boolean(reverseTarget)}
        title="Extornar movimiento"
        onDismiss={() => setReverseTarget(null)}
        footer={
          <>
            <Button onPress={() => setReverseTarget(null)}>Cancelar</Button>
            <Button mode="contained" loading={submittingReverse} onPress={() => void handleConfirmReverse()}>
              Confirmar extorno
            </Button>
          </>
        }>
        <Text className="text-sm text-slate-600 leading-5">
          El extorno no elimina el registro original; genera un movimiento inverso auditable por{' '}
          {reverseTarget ? formatMoneyMinor(reverseTarget.amountMinor, reverseTarget.currencyIso) : ''}.
        </Text>
        <TextInput
          mode="outlined"
          label="Motivo del extorno (obligatorio)"
          value={reverseReason}
          onChangeText={setReverseReason}
          multiline
          numberOfLines={3}
        />
        {reverseError ? <Text className="text-xs font-semibold text-red-700">{reverseError}</Text> : null}
      </FormModal>
    </View>
  );
}