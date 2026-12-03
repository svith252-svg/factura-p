import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { ActivityIndicator, Button, Chip, SegmentedButtons, TextInput } from 'react-native-paper';

import { ContenedorPagina } from '@/componentes/diseno/ContenedorPagina';
import { EncabezadoPagina } from '@/componentes/diseno/EncabezadoPagina';
import { TarjetaSeccion } from '@/componentes/diseno/TarjetaSeccion';
import {
  getFullReceipt,
  issueCreditNoteOffline,
  type ReceiptRow,
} from '@/database/repositories/receiptsRepository';
import { formatMoneyMinor, getCurrencyDecimals, parseDecimalToMinor } from '@/domain/currency';
import { CREDIT_NOTE_REASONS } from '@/services/billing/fiscalValidation';
import { useAuthStore } from '@/store/useAuthStore';
import { useCashSessionStore } from '@/store/useCashSessionStore';
import { useSyncStore } from '@/store/useSyncStore';
import { PALETA } from '@/tema/paleta';

export default function CreditNoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const accounts = useCashSessionStore((s) => s.accounts);
  const activeSessionsByAccount = useCashSessionStore((s) => s.activeSessionsByAccount);
  const refreshCashState = useCashSessionStore((s) => s.refreshCashState);
  const isOnline = useSyncStore((s) => s.isOnline);
  const refreshCounts = useSyncStore((s) => s.refreshCounts);
  const syncNow = useSyncStore((s) => s.syncNow);

  const [reference, setReference] = useState<ReceiptRow | null>(null);
  const [reasonCode, setReasonCode] = useState<string>('01');
  const [reasonDesc, setReasonDesc] = useState('Anulación de la operación');
  const [partialText, setPartialText] = useState('');
  const [refundMode, setRefundMode] = useState<'DEVOLVER_AHORA' | 'SALDO_A_FAVOR'>('DEVOLVER_AHORA');
  const [refundAccountId, setRefundAccountId] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id || !user) return;
    await refreshCashState(user.companyId);
    const full = await getFullReceipt(id);
    if (full) {
      setReference(full.receipt);
      const dec = getCurrencyDecimals(full.receipt.currencyIso);
      setPartialText((full.receipt.totalAmountMinor / 10 ** dec).toFixed(dec));
    }
  }, [id, user, refreshCashState]);

  useEffect(() => {
    void load();
  }, [load]);

  const matchingAccounts = accounts.filter(
    (a) => a.isActive && (!reference || a.currencyIso === reference.currencyIso)
  );
  useEffect(() => {
    if (!refundAccountId && matchingAccounts[0]) {
      setRefundAccountId(matchingAccounts[0].id);
    }
  }, [matchingAccounts, refundAccountId]);

  if (!reference) {
    return (
      <View className="flex-1 bg-slate-100 items-center justify-center gap-3">
        <ActivityIndicator size="large" color={PALETA.primario} />
        <Text className="text-sm text-slate-500">Cargando documento de referencia...</Text>
      </View>
    );
  }

  const handleSubmit = async () => {
    if (!user) return;
    setErrorMsg(null);
    const dec = getCurrencyDecimals(reference.currencyIso);
    const amountMinor = parseDecimalToMinor(partialText || '0', dec);

    const refundCashNow = refundMode === 'DEVOLVER_AHORA';
    const refundAcc = matchingAccounts.find((a) => a.id === refundAccountId);
    const refundSess = refundAcc ? activeSessionsByAccount[refundAcc.id] : null;
    if (refundCashNow) {
      if (!refundAcc) {
        setErrorMsg('Selecciona una cuenta financiera para devolver el dinero.');
        return;
      }
      if (refundAcc.requiresCashSession && !refundSess) {
        setErrorMsg(`La cuenta ${refundAcc.name} requiere turno de caja abierto para devolver efectivo.`);
        return;
      }
    }

    setBusy(true);
    try {
      const ncId = await issueCreditNoteOffline(reference, user.id, {
        creditNoteReasonCode: reasonCode,
        creditNoteReasonDescription: reasonDesc,
        refundCashNow,
        refundAccountId: refundCashNow ? refundAcc?.id ?? null : null,
        refundCashSessionId: refundCashNow ? refundSess?.id ?? null : null,
        partialAmountMinor: amountMinor,
      });
      await refreshCounts();
      await refreshCashState(user.companyId);
      if (isOnline) void syncNow();
      router.replace(`/(tabs)/billing/${ncId}`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'No se pudo emitir la Nota de Crédito.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ContenedorPagina>
      <EncabezadoPagina
        etiqueta="Nota de Crédito"
        titulo={`Referencia: ${reference.fullNumber ?? reference.localReceiptCode}`}
        subtitulo={`${reference.clientName} · Importe original: ${formatMoneyMinor(
          reference.totalAmountMinor,
          reference.currencyIso
        )}`}
      />

      <TarjetaSeccion titulo="Motivo y tratamiento de tesorería" icono="receipt">
        <View className="gap-4">
          <View className="gap-2">
            <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Motivo de Nota de Crédito
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {CREDIT_NOTE_REASONS.map((r) => (
                <Chip
                  key={r.code}
                  selected={reasonCode === r.code}
                  onPress={() => {
                    setReasonCode(r.code);
                    setReasonDesc(r.label.slice(5));
                  }}>
                  {r.label}
                </Chip>
              ))}
            </View>
          </View>

          <View className="flex-col md:flex-row gap-3">
            <View className="flex-1">
              <TextInput mode="outlined" label="Sustento del motivo" value={reasonDesc} onChangeText={setReasonDesc} />
            </View>
            <View className="md:w-56">
              <TextInput
                mode="outlined"
                label={`Monto a acreditar (${reference.currencyIso})`}
                keyboardType="decimal-pad"
                value={partialText}
                onChangeText={setPartialText}
              />
            </View>
          </View>

          <View className="gap-2">
            <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Tratamiento de tesorería
            </Text>
            <SegmentedButtons
              value={refundMode}
              onValueChange={(v) => setRefundMode(v as 'DEVOLVER_AHORA' | 'SALDO_A_FAVOR')}
              buttons={[
                { value: 'DEVOLVER_AHORA', label: 'Devolver dinero ahora' },
                { value: 'SALDO_A_FAVOR', label: 'Dejar saldo a favor' },
              ]}
            />
          </View>

          {refundMode === 'DEVOLVER_AHORA' ? (
            <View className="flex-row flex-wrap gap-2">
              {matchingAccounts.map((a) => (
                <Chip key={a.id} selected={a.id === refundAccountId} onPress={() => setRefundAccountId(a.id)}>
                  {a.name} ({formatMoneyMinor(a.currentBalanceMinor, a.currencyIso)})
                </Chip>
              ))}
            </View>
          ) : (
            <View className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <Text className="text-xs text-slate-600">
                No se generará salida de caja; el monto quedará liberado en el documento/presupuesto.
              </Text>
            </View>
          )}

          {errorMsg ? (
            <View className="rounded-xl bg-red-50 border border-red-200 p-3">
              <Text className="text-xs font-semibold text-red-700">{errorMsg}</Text>
            </View>
          ) : null}

          <Button mode="contained" loading={busy} onPress={() => void handleSubmit()} style={{ borderRadius: 10 }}>
            Emitir Nota de Crédito
          </Button>
        </View>
      </TarjetaSeccion>
    </ContenedorPagina>
  );
}
