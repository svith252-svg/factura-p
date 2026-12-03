import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Chip, TextInput } from 'react-native-paper';

import { ContenedorPagina } from '@/componentes/diseno/ContenedorPagina';
import { EncabezadoPagina } from '@/componentes/diseno/EncabezadoPagina';
import { InsigniaEstado } from '@/componentes/diseno/InsigniaEstado';
import { TarjetaSeccion } from '@/componentes/diseno/TarjetaSeccion';
import {
  closeCashSessionOffline,
  openCashSessionOffline,
  type AccountWithBalance,
} from '@/database/repositories/cashflowRepository';
import { formatMoneyMinor, getCurrencyDecimals, parseDecimalToMinor } from '@/domain/currency';
import { calculateArqueo, getDenominationsForCurrency } from '@/services/cashflow/cashMath';
import { useAuthStore } from '@/store/useAuthStore';
import { useCashSessionStore } from '@/store/useCashSessionStore';
import { useSyncStore } from '@/store/useSyncStore';

export default function CashSessionScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const accounts = useCashSessionStore((s) => s.accounts);
  const activeSessionsByAccount = useCashSessionStore((s) => s.activeSessionsByAccount);
  const refreshCashState = useCashSessionStore((s) => s.refreshCashState);
  const isOnline = useSyncStore((s) => s.isOnline);
  const refreshCounts = useSyncStore((s) => s.refreshCounts);
  const syncNow = useSyncStore((s) => s.syncNow);

  const cashAccounts = useMemo(() => accounts.filter((a) => a.isActive && a.requiresCashSession), [accounts]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [openingInput, setOpeningInput] = useState('0');
  const [openingNotes, setOpeningNotes] = useState('');
  const [countsByMinor, setCountsByMinor] = useState<Record<number, string>>({});
  const [closingNotes, setClosingNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    await refreshCashState(user.companyId);
  }, [user, refreshCashState]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!selectedAccountId && cashAccounts[0]) {
      setSelectedAccountId(cashAccounts[0].id);
    }
  }, [cashAccounts, selectedAccountId]);

  const selectedAccount: AccountWithBalance | undefined = cashAccounts.find((a) => a.id === selectedAccountId);
  const activeSession = selectedAccount ? activeSessionsByAccount[selectedAccount.id] : null;
  const denominations = getDenominationsForCurrency(selectedAccount?.currencyIso ?? 'PEN');

  const countedMinor = useMemo(() => {
    let total = 0;
    for (const den of denominations) {
      const qty = parseInt(countsByMinor[den.denominationMinor] ?? '0', 10);
      if (!Number.isNaN(qty) && qty > 0) {
        total += qty * den.denominationMinor;
      }
    }
    return total;
  }, [countsByMinor, denominations]);

  const handleOpenSession = async () => {
    if (!user || !selectedAccount) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const decimals = getCurrencyDecimals(selectedAccount.currencyIso);
      const openingMinor = parseDecimalToMinor(openingInput || '0', decimals);
      await openCashSessionOffline(user.companyId, user.id, {
        financialAccountId: selectedAccount.id,
        openingAmountMinor: openingMinor,
        openingNotes,
        confirmOpeningVariance: true,
      });
      await refreshCounts();
      await refreshCashState(user.companyId);
      if (isOnline) void syncNow();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'No se pudo abrir la sesión de caja.');
    } finally {
      setBusy(false);
    }
  };

  const handleCloseSession = async () => {
    if (!user || !selectedAccount || !activeSession) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const denJson = JSON.stringify(
        denominations.map((d) => ({
          denominationMinor: d.denominationMinor,
          label: d.label,
          quantity: parseInt(countsByMinor[d.denominationMinor] ?? '0', 10) || 0,
        }))
      );
      await closeCashSessionOffline(
        activeSession,
        user.id,
        selectedAccount.currencyIso,
        countedMinor,
        denJson,
        closingNotes
      );
      await refreshCounts();
      await refreshCashState(user.companyId);
      if (isOnline) void syncNow();
      router.back();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'No se pudo cerrar el arqueo.');
    } finally {
      setBusy(false);
    }
  };

  const liveDiff = activeSession ? countedMinor - activeSession.expectedClosingAmountMinor : 0;

  return (
    <ContenedorPagina>
      <EncabezadoPagina
        etiqueta="Turnos de Caja"
        titulo="Apertura y arqueo de caja"
        subtitulo="Gestiona el fondo inicial y realiza el conteo guiado de billetes y monedas al cierre"
      />

      <View className="gap-5">
        <TarjetaSeccion titulo="Seleccionar cuenta de caja" icono="wallet">
          {cashAccounts.length === 0 ? (
            <Text className="text-sm text-slate-500">
              No existen cuentas configuradas que requieran turno de caja.
            </Text>
          ) : (
            <View className="flex-row flex-wrap gap-2">
              {cashAccounts.map((acc) => (
                <Chip
                  key={acc.id}
                  selected={acc.id === selectedAccountId}
                  onPress={() => {
                    setSelectedAccountId(acc.id);
                    setCountsByMinor({});
                    setErrorMsg(null);
                  }}>
                  {acc.name} ({acc.currencyIso})
                </Chip>
              ))}
            </View>
          )}
        </TarjetaSeccion>

        {selectedAccount && !activeSession ? (
          <TarjetaSeccion
            titulo="Apertura de caja"
            subtitulo={`Cuenta: ${selectedAccount.name}`}
            icono="clock"
            accionDerecha={<InsigniaEstado texto="CERRADA" variante="alerta" />}>
            <View className="gap-4">
              <View className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 flex-row justify-between items-center">
                <Text className="text-xs font-medium text-slate-600">Saldo actual registrado</Text>
                <Text className="text-sm font-bold text-slate-900">
                  {formatMoneyMinor(selectedAccount.currentBalanceMinor, selectedAccount.currencyIso)}
                </Text>
              </View>
              <TextInput
                mode="outlined"
                label={`Fondo inicial (${selectedAccount.currencyIso})`}
                keyboardType="decimal-pad"
                value={openingInput}
                onChangeText={setOpeningInput}
              />
              <TextInput
                mode="outlined"
                label="Observaciones de apertura (opcional)"
                value={openingNotes}
                onChangeText={setOpeningNotes}
                multiline
              />
              {errorMsg ? <Text className="text-xs font-semibold text-red-700">{errorMsg}</Text> : null}
              <Button mode="contained" loading={busy} onPress={() => void handleOpenSession()} style={{ borderRadius: 10 }}>
                Abrir caja ahora
              </Button>
            </View>
          </TarjetaSeccion>
        ) : null}

        {selectedAccount && activeSession ? (
          <TarjetaSeccion
            titulo="Arqueo y cierre de caja"
            subtitulo={`Apertura: ${new Date(activeSession.openedAtUtc).toLocaleString('es-PE')}`}
            icono="check-circle"
            accionDerecha={<InsigniaEstado texto="ABIERTA" variante="exito" />}>
            <View className="gap-5">
              <View className="flex-col md:flex-row gap-3">
                <View className="flex-1 rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                  <Text className="text-xs text-slate-500">Fondo inicial</Text>
                  <Text className="text-lg font-bold text-slate-900 mt-0.5">
                    {formatMoneyMinor(activeSession.openingAmountMinor, selectedAccount.currencyIso)}
                  </Text>
                </View>
                <View className="flex-1 rounded-xl bg-blue-50 border border-blue-200 p-3.5">
                  <Text className="text-xs text-blue-700 font-semibold">Saldo esperado en sistema</Text>
                  <Text className="text-lg font-bold text-blue-900 mt-0.5">
                    {formatMoneyMinor(activeSession.expectedClosingAmountMinor, selectedAccount.currencyIso)}
                  </Text>
                </View>
              </View>

              <View className="gap-3">
                <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Conteo guiado de billetes y monedas
                </Text>
                <View className="flex-row flex-wrap gap-3">
                  {denominations.map((den) => (
                    <View
                      key={den.denominationMinor}
                      className="w-full md:w-[48%] flex-row items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2">
                      <Text className="text-sm font-medium text-slate-800 flex-1">{den.label}</Text>
                      <TextInput
                        mode="outlined"
                        dense
                        keyboardType="number-pad"
                        placeholder="0"
                        style={{ width: 96, backgroundColor: '#FFFFFF' }}
                        value={countsByMinor[den.denominationMinor] ?? ''}
                        onChangeText={(txt) =>
                          setCountsByMinor((prev) => ({
                            ...prev,
                            [den.denominationMinor]: txt.replace(/[^0-9]/g, ''),
                          }))
                        }
                      />
                    </View>
                  ))}
                </View>
              </View>

              <View className="rounded-xl bg-slate-50 border border-slate-200 p-4 gap-2">
                <View className="flex-row justify-between items-center">
                  <Text className="text-sm text-slate-600">Total contado físico</Text>
                  <Text className="text-base font-bold text-slate-900">
                    {formatMoneyMinor(countedMinor, selectedAccount.currencyIso)}
                  </Text>
                </View>
                <View className="flex-row justify-between items-center">
                  <Text className="text-sm text-slate-600">Diferencia (sobrante / faltante)</Text>
                  <Text className={`text-base font-bold ${liveDiff === 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                    {formatMoneyMinor(liveDiff, selectedAccount.currencyIso)}
                  </Text>
                </View>
              </View>

              <TextInput
                mode="outlined"
                label={liveDiff !== 0 ? 'Observación obligatoria de diferencia' : 'Observaciones de cierre (opcional)'}
                value={closingNotes}
                onChangeText={setClosingNotes}
                multiline
                numberOfLines={3}
              />
              {errorMsg ? <Text className="text-xs font-semibold text-red-700">{errorMsg}</Text> : null}
              <Button
                mode="contained"
                loading={busy}
                onPress={() => {
                  try {
                    calculateArqueo(
                      activeSession.openingAmountMinor,
                      activeSession.expectedClosingAmountMinor - activeSession.openingAmountMinor,
                      0,
                      countedMinor,
                      closingNotes
                    );
                    void handleCloseSession();
                  } catch (e) {
                    setErrorMsg(e instanceof Error ? e.message : 'Verifica las observaciones.');
                  }
                }}
                style={{ borderRadius: 10 }}>
                Cerrar turno y guardar arqueo
              </Button>
            </View>
          </TarjetaSeccion>
        ) : null}
      </View>
    </ContenedorPagina>
  );
}
