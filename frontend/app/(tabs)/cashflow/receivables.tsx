import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Button, Chip, Switch, TextInput } from 'react-native-paper';

import { ContenedorPagina } from '@/componentes/diseno/ContenedorPagina';
import { EncabezadoPagina } from '@/componentes/diseno/EncabezadoPagina';
import { EstadoVacio } from '@/componentes/diseno/EstadoVacio';
import { InsigniaEstado } from '@/componentes/diseno/InsigniaEstado';
import { TarjetaSeccion } from '@/componentes/diseno/TarjetaSeccion';
import { FormModal } from '@/components/ui/FormModal';
import {
  createCashMovementOffline,
  listCashCategories,
  listLocalReceivables,
} from '@/database/repositories/cashflowRepository';
import { formatMoneyMinor, getCurrencyDecimals, parseDecimalToMinor } from '@/domain/currency';
import { useAuthStore } from '@/store/useAuthStore';
import { useCashSessionStore } from '@/store/useCashSessionStore';
import { useSyncStore } from '@/store/useSyncStore';
import { PALETA } from '@/tema/paleta';

type ReceivableItem = Awaited<ReturnType<typeof listLocalReceivables>>[number];

export default function ReceivablesScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const accounts = useCashSessionStore((s) => s.accounts);
  const activeSessionsByAccount = useCashSessionStore((s) => s.activeSessionsByAccount);
  const refreshCashState = useCashSessionStore((s) => s.refreshCashState);
  const dataRevision = useSyncStore((s) => s.dataRevision);
  const isOnline = useSyncStore((s) => s.isOnline);
  const refreshCounts = useSyncStore((s) => s.refreshCounts);
  const syncNow = useSyncStore((s) => s.syncNow);

  const [items, setItems] = useState<ReceivableItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<ReceivableItem | null>(null);
  const [accountId, setAccountId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('EFECTIVO');
  const [amountText, setAmountText] = useState('');
  const [emitReceiptSwitch, setEmitReceiptSwitch] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      await refreshCashState(user.companyId);
      setItems(await listLocalReceivables(user.companyId));
    } finally {
      setLoading(false);
    }
  }, [user, refreshCashState]);

  useEffect(() => {
    void load();
  }, [load, dataRevision]);

  const activeAccounts = accounts.filter((a) => a.isActive);

  const openCollectModal = (item: ReceivableItem) => {
    const currency = item.quote?.currencyIso ?? 'PEN';
    const dec = getCurrencyDecimals(currency);
    const matchingAcc = activeAccounts.find((a) => a.currencyIso === currency) ?? activeAccounts[0];
    setSelected(item);
    setAccountId(matchingAcc?.id ?? '');
    setPaymentMethod('EFECTIVO');
    setAmountText((item.balanceMinor / 10 ** dec).toFixed(dec));
    setEmitReceiptSwitch(false);
    setErrorMsg(null);
  };

  const handleConfirmCollect = async () => {
    if (!user || !selected || !selected.quote) return;
    const acc = activeAccounts.find((a) => a.id === accountId);
    if (!acc) {
      setErrorMsg('Selecciona una cuenta financiera.');
      return;
    }

    const currency = selected.quote.currencyIso;
    const dec = getCurrencyDecimals(currency);
    const amountMinor = parseDecimalToMinor(amountText || '0', dec);
    if (amountMinor <= 0) {
      setErrorMsg('El monto debe ser mayor a cero.');
      return;
    }

    if (emitReceiptSwitch) {
      const qId = selected.quote.id;
      const schId = selected.schedule.id;
      setSelected(null);
      router.push(`/(tabs)/billing/emit?quoteId=${qId}&scheduleId=${schId}&amountMinor=${amountMinor}`);
      return;
    }

    const sess = activeSessionsByAccount[acc.id];
    if (acc.requiresCashSession && !sess) {
      setErrorMsg(`Debes abrir turno de caja en ${acc.name} antes de cobrar en efectivo.`);
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    try {
      const cats = (await listCashCategories(user.companyId)).filter((c) => c.movementType === 'INGRESO');
      const catId = cats[0]?.id;
      if (!catId) {
        throw new Error('No hay categoría de ingreso configurada.');
      }

      await createCashMovementOffline(user.companyId, user.id, {
        financialAccountId: acc.id,
        cashSessionId: sess?.id ?? null,
        categoryId: catId,
        movementType: 'INGRESO',
        paymentMethod,
        amountMinor,
        currencyIso: acc.currencyIso,
        appliedQuoteAmountMinor: amountMinor,
        description: `Cobro cuota "${selected.schedule.title}" - ${selected.quote.projectName}`,
        quoteId: selected.quote.id,
        quotePaymentScheduleId: selected.schedule.id,
        clientId: selected.quote.clientId,
      });

      await refreshCounts();
      await load();
      setSelected(null);
      if (isOnline) void syncNow();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Error al registrar el cobro.');
    } finally {
      setBusy(false);
    }
  };

  if (loading && items.length === 0) {
    return (
      <View className="flex-1 bg-slate-100 items-center justify-center gap-3">
        <ActivityIndicator size="large" color={PALETA.primario} />
        <Text className="text-sm text-slate-500">Cargando cuentas por cobrar...</Text>
      </View>
    );
  }

  return (
    <ContenedorPagina>
      <EncabezadoPagina
        etiqueta="Cartera de Cobranzas"
        titulo="Cuentas por cobrar"
        subtitulo="Cuotas pactadas de obras aceptadas con cobro directo o emisión simultánea de boleta"
      />

      {items.length === 0 ? (
        <EstadoVacio
          icono="check-circle"
          titulo="Sin cuotas pendientes por cobrar"
          descripcion="Todas las cuotas programadas en tus presupuestos aceptados están al día."
        />
      ) : (
        <View className="gap-4">
          {items.map((item) => {
            const currency = item.quote?.currencyIso ?? 'PEN';
            return (
              <TarjetaSeccion key={item.schedule.id}>
                <View className="flex-col md:flex-row md:items-center justify-between gap-4">
                  <View className="flex-1 gap-1.5">
                    <View className="flex-row flex-wrap items-center gap-2">
                      <Text className="text-base font-bold text-slate-900">
                        {item.clientName} · {item.schedule.title}
                      </Text>
                      <InsigniaEstado
                        texto={item.isOverdue ? 'VENCIDO' : item.schedule.status}
                        variante={item.isOverdue ? 'peligro' : 'alerta'}
                      />
                    </View>
                    <Text className="text-xs text-slate-500">
                      {item.quote?.quoteNumber ?? item.quote?.localCode ?? ''} · {item.quote?.projectName ?? ''}
                    </Text>
                    <Text className="text-xs text-slate-500">
                      Vence: {new Date(item.schedule.dueDateUtc).toLocaleDateString('es-PE')} · Pactado:{' '}
                      {formatMoneyMinor(item.schedule.dueAmountMinor, currency)}
                    </Text>
                  </View>

                  <View className="flex-row md:flex-col items-center md:items-end justify-between gap-2 border-t md:border-t-0 border-slate-100 pt-3 md:pt-0">
                    <View className="md:items-end">
                      <Text className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Saldo pendiente
                      </Text>
                      <Text className="text-xl font-bold text-blue-800">
                        {formatMoneyMinor(item.balanceMinor, currency)}
                      </Text>
                    </View>
                    <Button mode="contained" onPress={() => openCollectModal(item)} style={{ borderRadius: 10 }}>
                      Cobrar cuota
                    </Button>
                  </View>
                </View>
              </TarjetaSeccion>
            );
          })}
        </View>
      )}

      <FormModal
        visible={Boolean(selected)}
        title="Registrar cobro de cuota"
        onDismiss={() => setSelected(null)}
        footer={
          <>
            <Button onPress={() => setSelected(null)}>Cancelar</Button>
            <Button mode="contained" loading={busy} onPress={() => void handleConfirmCollect()}>
              {emitReceiptSwitch ? 'Continuar a comprobante' : 'Registrar cobro'}
            </Button>
          </>
        }>
        <Text className="text-sm font-bold text-slate-900">
          {selected?.clientName} · {selected?.schedule.title}
        </Text>
        <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500 mt-1">Cuenta receptora</Text>
        <View className="flex-row flex-wrap gap-2">
          {activeAccounts.map((acc) => (
            <Chip key={acc.id} selected={acc.id === accountId} onPress={() => setAccountId(acc.id)}>
              {acc.name} ({acc.currencyIso})
            </Chip>
          ))}
        </View>
        <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500 mt-1">Método de pago</Text>
        <View className="flex-row flex-wrap gap-2">
          {['EFECTIVO', 'TRANSFERENCIA', 'YAPE_PLIN', 'TARJETA'].map((pm) => (
            <Chip key={pm} selected={pm === paymentMethod} onPress={() => setPaymentMethod(pm)}>
              {pm}
            </Chip>
          ))}
        </View>
        <TextInput
          mode="outlined"
          label="Monto a cobrar"
          keyboardType="decimal-pad"
          value={amountText}
          onChangeText={setAmountText}
        />
        <View className="flex-row items-center justify-between gap-3 py-1">
          <Text className="text-sm text-slate-700 flex-1">Emitir Boleta / Comprobante en el mismo paso</Text>
          <Switch value={emitReceiptSwitch} onValueChange={setEmitReceiptSwitch} />
        </View>
        {errorMsg ? <Text className="text-xs font-semibold text-red-700">{errorMsg}</Text> : null}
      </FormModal>
    </ContenedorPagina>
  );
}
