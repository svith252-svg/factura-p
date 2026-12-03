import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Chip, SegmentedButtons, TextInput } from 'react-native-paper';

import { ContenedorPagina } from '@/componentes/diseno/ContenedorPagina';
import { EncabezadoPagina } from '@/componentes/diseno/EncabezadoPagina';
import { TarjetaSeccion } from '@/componentes/diseno/TarjetaSeccion';
import {
  createCashMovementOffline,
  listCashCategories,
  transferCashOffline,
  type CashCategoryRow,
} from '@/database/repositories/cashflowRepository';
import { listQuotes, type QuoteRow } from '@/database/repositories/quotesRepository';
import { formatMoneyMinor, getCurrencyDecimals, parseDecimalToMinor } from '@/domain/currency';
import { useAuthStore } from '@/store/useAuthStore';
import { useCashSessionStore } from '@/store/useCashSessionStore';
import { useSyncStore } from '@/store/useSyncStore';

const PAYMENT_METHODS = ['EFECTIVO', 'TRANSFERENCIA', 'YAPE_PLIN', 'TARJETA', 'DEPOSITO', 'OTRO'] as const;

export default function NewCashMovementScreen() {
  const { quoteId: initialQuoteId, type: initialType } = useLocalSearchParams<{ quoteId?: string; type?: string }>();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const accounts = useCashSessionStore((s) => s.accounts);
  const activeSessionsByAccount = useCashSessionStore((s) => s.activeSessionsByAccount);
  const refreshCashState = useCashSessionStore((s) => s.refreshCashState);
  const isOnline = useSyncStore((s) => s.isOnline);
  const refreshCounts = useSyncStore((s) => s.refreshCounts);
  const syncNow = useSyncStore((s) => s.syncNow);

  const [movementKind, setMovementKind] = useState<'INGRESO' | 'EGRESO' | 'TRANSFERENCIA'>(
    initialType === 'EGRESO' ? 'EGRESO' : 'INGRESO'
  );
  const [accountId, setAccountId] = useState('');
  const [targetAccountId, setTargetAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [quoteId, setQuoteId] = useState<string>(initialQuoteId ?? '');
  const [paymentMethod, setPaymentMethod] = useState<string>('EFECTIVO');
  const [amountText, setAmountText] = useState('');
  const [description, setDescription] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [attachmentUri, setAttachmentUri] = useState<string | null>(null);
  const [categories, setCategories] = useState<CashCategoryRow[]>([]);
  const [quotesList, setQuotesList] = useState<Array<QuoteRow & { clientName: string }>>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    await refreshCashState(user.companyId);
    const [cats, qs] = await Promise.all([listCashCategories(user.companyId), listQuotes(user.companyId)]);
    setCategories(cats.filter((c) => c.isActive));
    setQuotesList(qs.filter((q) => q.status === 'ACEPTADO' || q.status === 'EMITIDO' || q.status === 'ENVIADO'));
  }, [user, refreshCashState]);

  useEffect(() => {
    void load();
  }, [load]);

  const activeAccounts = accounts.filter((a) => a.isActive);
  useEffect(() => {
    if (!accountId && activeAccounts[0]) {
      setAccountId(activeAccounts[0].id);
    }
  }, [activeAccounts, accountId]);

  const filteredCats = categories.filter((c) => c.movementType === (movementKind === 'EGRESO' ? 'EGRESO' : 'INGRESO'));
  useEffect(() => {
    if (movementKind !== 'TRANSFERENCIA') {
      if (!filteredCats.some((c) => c.id === categoryId) && filteredCats[0]) {
        setCategoryId(filteredCats[0].id);
      }
    }
  }, [movementKind, filteredCats, categoryId]);

  const selectedAccount = activeAccounts.find((a) => a.id === accountId);
  const selectedTarget = activeAccounts.find((a) => a.id === targetAccountId);

  const pickVoucherImage = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
    });
    if (!res.canceled && res.assets[0]) {
      setAttachmentUri(res.assets[0].uri);
    }
  };

  const handleSubmit = async () => {
    if (!user || !selectedAccount) {
      setErrorMsg('Selecciona una cuenta financiera.');
      return;
    }
    setErrorMsg(null);
    const decimals = getCurrencyDecimals(selectedAccount.currencyIso);
    const amountMinor = parseDecimalToMinor(amountText || '0', decimals);
    if (amountMinor <= 0) {
      setErrorMsg('Ingresa un monto mayor a cero.');
      return;
    }
    if (!description.trim()) {
      setErrorMsg('Ingresa una descripción para el movimiento.');
      return;
    }

    const activeSess = activeSessionsByAccount[selectedAccount.id];
    if (selectedAccount.requiresCashSession && !activeSess) {
      setErrorMsg(`La cuenta ${selectedAccount.name} requiere abrir turno de caja antes de registrar movimientos.`);
      return;
    }

    setBusy(true);
    try {
      if (movementKind === 'TRANSFERENCIA') {
        if (!selectedTarget) {
          throw new Error('Selecciona una cuenta de destino.');
        }
        const targetSess = activeSessionsByAccount[selectedTarget.id];
        if (selectedTarget.requiresCashSession && !targetSess) {
          throw new Error(`La cuenta destino ${selectedTarget.name} requiere tener caja abierta.`);
        }
        await transferCashOffline(user.companyId, user.id, {
          sourceAccount: selectedAccount,
          targetAccount: selectedTarget,
          sourceCashSessionId: activeSess?.id ?? null,
          targetCashSessionId: targetSess?.id ?? null,
          amountMinor,
          description,
        });
      } else {
        if (!categoryId) {
          throw new Error('Selecciona una categoría de caja.');
        }
        await createCashMovementOffline(user.companyId, user.id, {
          financialAccountId: selectedAccount.id,
          cashSessionId: activeSess?.id ?? null,
          categoryId,
          movementType: movementKind,
          paymentMethod,
          amountMinor,
          currencyIso: selectedAccount.currencyIso,
          description,
          referenceNumber,
          quoteId: quoteId || null,
          supplierName: movementKind === 'EGRESO' ? supplierName : null,
          attachmentUri,
        });
      }
      await refreshCounts();
      await refreshCashState(user.companyId);
      if (isOnline) void syncNow();
      router.back();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Error al registrar el movimiento.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ContenedorPagina>
      <EncabezadoPagina
        etiqueta="Movimiento de Tesorería"
        titulo="Registrar movimiento"
        subtitulo="Ingresos, egresos imputables a obra o transferencias entre cuentas de la misma moneda"
      />

      <View className="gap-5">
        <SegmentedButtons
          value={movementKind}
          onValueChange={(v) => setMovementKind(v as 'INGRESO' | 'EGRESO' | 'TRANSFERENCIA')}
          buttons={[
            { value: 'INGRESO', label: 'Ingreso' },
            { value: 'EGRESO', label: 'Egreso' },
            { value: 'TRANSFERENCIA', label: 'Transferencia' },
          ]}
        />

        <View className="flex-col lg:flex-row gap-6">
          <View className="flex-1 gap-5">
            <TarjetaSeccion
              titulo={movementKind === 'TRANSFERENCIA' ? 'Cuenta origen' : 'Cuenta financiera'}
              icono="wallet">
              <View className="flex-row flex-wrap gap-2">
                {activeAccounts.map((acc) => (
                  <Chip key={acc.id} selected={acc.id === accountId} onPress={() => setAccountId(acc.id)}>
                    {acc.name} ({formatMoneyMinor(acc.currentBalanceMinor, acc.currencyIso)})
                  </Chip>
                ))}
              </View>
            </TarjetaSeccion>

            {movementKind === 'TRANSFERENCIA' ? (
              <TarjetaSeccion titulo="Cuenta destino (misma moneda)" icono="credit-card">
                <View className="flex-row flex-wrap gap-2">
                  {activeAccounts
                    .filter((a) => a.id !== accountId && a.currencyIso === selectedAccount?.currencyIso)
                    .map((acc) => (
                      <Chip
                        key={acc.id}
                        selected={acc.id === targetAccountId}
                        onPress={() => setTargetAccountId(acc.id)}>
                        {acc.name} ({acc.currencyIso})
                      </Chip>
                    ))}
                </View>
              </TarjetaSeccion>
            ) : (
              <>
                <TarjetaSeccion titulo="Categoría y método de pago" icono="sliders">
                  <View className="gap-4">
                    <View className="gap-2">
                      <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">Categoría</Text>
                      <View className="flex-row flex-wrap gap-2">
                        {filteredCats.map((cat) => (
                          <Chip key={cat.id} selected={cat.id === categoryId} onPress={() => setCategoryId(cat.id)}>
                            {cat.name}
                          </Chip>
                        ))}
                      </View>
                    </View>
                    <View className="gap-2">
                      <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Método de pago
                      </Text>
                      <View className="flex-row flex-wrap gap-2">
                        {PAYMENT_METHODS.map((pm) => (
                          <Chip key={pm} selected={pm === paymentMethod} onPress={() => setPaymentMethod(pm)}>
                            {pm}
                          </Chip>
                        ))}
                      </View>
                    </View>
                  </View>
                </TarjetaSeccion>

                <TarjetaSeccion titulo="Vincular a obra / presupuesto (opcional)" icono="building">
                  <View className="flex-row flex-wrap gap-2">
                    <Chip selected={quoteId === ''} onPress={() => setQuoteId('')}>
                      Sin vincular
                    </Chip>
                    {quotesList.slice(0, 12).map((q) => (
                      <Chip key={q.id} selected={quoteId === q.id} onPress={() => setQuoteId(q.id)}>
                        {q.quoteNumber ?? q.localCode} · {q.projectName}
                      </Chip>
                    ))}
                  </View>
                </TarjetaSeccion>
              </>
            )}
          </View>

          <View className="flex-1">
            <TarjetaSeccion titulo="Detalle del movimiento" icono="file-document">
              <View className="gap-4">
                <TextInput
                  mode="outlined"
                  label={`Monto (${selectedAccount?.currencyIso ?? 'PEN'})`}
                  keyboardType="decimal-pad"
                  value={amountText}
                  onChangeText={setAmountText}
                />
                <TextInput
                  mode="outlined"
                  label="Descripción"
                  value={description}
                  onChangeText={setDescription}
                />
                {movementKind === 'EGRESO' ? (
                  <TextInput
                    mode="outlined"
                    label="Proveedor / Beneficiario (opcional)"
                    value={supplierName}
                    onChangeText={setSupplierName}
                  />
                ) : null}
                {movementKind !== 'TRANSFERENCIA' ? (
                  <>
                    <TextInput
                      mode="outlined"
                      label="Nro. operación o referencia (opcional)"
                      value={referenceNumber}
                      onChangeText={setReferenceNumber}
                    />
                    <Button mode="outlined" icon="upload" onPress={() => void pickVoucherImage()} style={{ borderRadius: 10 }}>
                      {attachmentUri ? 'Comprobante adjunto (cambiar)' : 'Adjuntar foto de sustento'}
                    </Button>
                  </>
                ) : null}
                {errorMsg ? <Text className="text-xs font-semibold text-red-700">{errorMsg}</Text> : null}
                <Button mode="contained" loading={busy} onPress={() => void handleSubmit()} style={{ borderRadius: 10 }}>
                  Guardar movimiento
                </Button>
              </View>
            </TarjetaSeccion>
          </View>
        </View>
      </View>
    </ContenedorPagina>
  );
}
