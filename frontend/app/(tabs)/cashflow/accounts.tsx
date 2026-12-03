import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Chip, Switch, TextInput } from 'react-native-paper';

import { ContenedorPagina } from '@/componentes/diseno/ContenedorPagina';
import { EncabezadoPagina } from '@/componentes/diseno/EncabezadoPagina';
import { InsigniaEstado } from '@/componentes/diseno/InsigniaEstado';
import { TarjetaSeccion } from '@/componentes/diseno/TarjetaSeccion';
import { FormModal } from '@/components/ui/FormModal';
import {
  listCashCategories,
  saveCashCategoryOffline,
  saveFinancialAccountOffline,
  type AccountWithBalance,
  type CashCategoryRow,
} from '@/database/repositories/cashflowRepository';
import { CURRENCY_CATALOG, formatMoneyMinor, getCurrencyDecimals, parseDecimalToMinor } from '@/domain/currency';
import { canEditSettings, useAuthStore } from '@/store/useAuthStore';
import { useCashSessionStore } from '@/store/useCashSessionStore';
import { useSyncStore } from '@/store/useSyncStore';

export default function AccountsAndCategoriesScreen() {
  const user = useAuthStore((s) => s.user);
  const canAdmin = canEditSettings(user);
  const accounts = useCashSessionStore((s) => s.accounts);
  const refreshCashState = useCashSessionStore((s) => s.refreshCashState);
  const dataRevision = useSyncStore((s) => s.dataRevision);
  const isOnline = useSyncStore((s) => s.isOnline);
  const refreshCounts = useSyncStore((s) => s.refreshCounts);
  const syncNow = useSyncStore((s) => s.syncNow);

  const [categories, setCategories] = useState<CashCategoryRow[]>([]);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<AccountWithBalance | undefined>();
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<'EFECTIVO' | 'BANCO' | 'BILLETERA_DIGITAL' | 'TARJETA_POS'>('EFECTIVO');
  const [accCurrency, setAccCurrency] = useState('PEN');
  const [accInitial, setAccInitial] = useState('0');
  const [accRequiresSession, setAccRequiresSession] = useState(true);
  const [accAllowOverdraft, setAccAllowOverdraft] = useState(false);

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<CashCategoryRow | undefined>();
  const [catName, setCatName] = useState('');
  const [catType, setCatType] = useState<'INGRESO' | 'EGRESO'>('EGRESO');
  const [catProjectCost, setCatProjectCost] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    await refreshCashState(user.companyId);
    setCategories(await listCashCategories(user.companyId));
  }, [user, refreshCashState]);

  useEffect(() => {
    void load();
  }, [load, dataRevision]);

  const openAccountForm = (acc?: AccountWithBalance) => {
    setEditingAccount(acc);
    setAccName(acc?.name ?? '');
    setAccType((acc?.accountType as typeof accType) ?? 'EFECTIVO');
    setAccCurrency(acc?.currencyIso ?? 'PEN');
    const dec = getCurrencyDecimals(acc?.currencyIso ?? 'PEN');
    setAccInitial(acc ? (acc.initialBalanceMinor / 10 ** dec).toFixed(dec) : '0');
    setAccRequiresSession(acc?.requiresCashSession ?? true);
    setAccAllowOverdraft(acc?.allowOverdraft ?? false);
    setErrorMsg(null);
    setAccountModalOpen(true);
  };

  const handleSaveAccount = async () => {
    if (!user) return;
    if (!accName.trim()) {
      setErrorMsg('El nombre de la cuenta es obligatorio.');
      return;
    }
    const dec = getCurrencyDecimals(accCurrency);
    await saveFinancialAccountOffline(
      user.companyId,
      {
        name: accName,
        accountType: accType,
        currencyIso: accCurrency,
        initialBalanceMinor: parseDecimalToMinor(accInitial || '0', dec),
        requiresCashSession: accRequiresSession,
        allowOverdraft: accAllowOverdraft,
        isActive: true,
        displayOrder: editingAccount?.displayOrder ?? accounts.length + 1,
      },
      editingAccount
    );
    await refreshCounts();
    await load();
    setAccountModalOpen(false);
    if (isOnline) void syncNow();
  };

  const openCategoryForm = (cat?: CashCategoryRow) => {
    setEditingCat(cat);
    setCatName(cat?.name ?? '');
    setCatType((cat?.movementType as 'INGRESO' | 'EGRESO') ?? 'EGRESO');
    setCatProjectCost(cat?.isProjectCost ?? true);
    setErrorMsg(null);
    setCatModalOpen(true);
  };

  const handleSaveCategory = async () => {
    if (!user) return;
    if (!catName.trim()) {
      setErrorMsg('El nombre de la categoría es obligatorio.');
      return;
    }
    await saveCashCategoryOffline(
      user.companyId,
      {
        name: catName,
        movementType: catType,
        isProjectCost: catType === 'EGRESO' ? catProjectCost : false,
        isActive: true,
      },
      editingCat
    );
    await refreshCounts();
    await load();
    setCatModalOpen(false);
    if (isOnline) void syncNow();
  };

  return (
    <ContenedorPagina>
      <EncabezadoPagina
        etiqueta="Configuración de Tesorería"
        titulo="Cuentas y categorías"
        subtitulo="Administra cajas físicas, cuentas bancarias, billeteras digitales y conceptos de flujo"
      />

      <View className="flex-col lg:flex-row gap-6">
        <View className="flex-1">
          <TarjetaSeccion
            titulo="Cuentas financieras"
            icono="wallet"
            accionDerecha={
              canAdmin ? (
                <Button mode="contained" compact icon="plus" onPress={() => openAccountForm()}>
                  Nueva
                </Button>
              ) : null
            }>
            <View className="gap-2">
              {accounts.map((acc) => (
                <View
                  key={acc.id}
                  className="flex-row items-center justify-between gap-3 py-2.5 border-b border-slate-100">
                  <View className="flex-1 gap-0.5">
                    <Text className="text-sm font-bold text-slate-900">{acc.name}</Text>
                    <Text className="text-xs text-slate-500">
                      {acc.accountType} · {acc.currencyIso} · {acc.requiresCashSession ? 'Con turno de caja' : 'Libre'}
                    </Text>
                  </View>
                  <Text className="text-sm font-bold text-blue-800">
                    {formatMoneyMinor(acc.currentBalanceMinor, acc.currencyIso)}
                  </Text>
                  {canAdmin ? (
                    <Button compact onPress={() => openAccountForm(acc)}>
                      Editar
                    </Button>
                  ) : null}
                </View>
              ))}
            </View>
          </TarjetaSeccion>
        </View>

        <View className="flex-1">
          <TarjetaSeccion
            titulo="Categorías de caja"
            icono="sliders"
            accionDerecha={
              canAdmin ? (
                <Button mode="contained" compact icon="plus" onPress={() => openCategoryForm()}>
                  Nueva
                </Button>
              ) : null
            }>
            <View className="gap-2">
              {categories.map((cat) => (
                <View
                  key={cat.id}
                  className="flex-row items-center justify-between gap-3 py-2.5 border-b border-slate-100">
                  <View className="flex-1 gap-1">
                    <Text className="text-sm font-bold text-slate-900">{cat.name}</Text>
                    <View className="flex-row flex-wrap items-center gap-1.5">
                      <InsigniaEstado
                        texto={cat.movementType}
                        variante={cat.movementType === 'INGRESO' ? 'exito' : 'alerta'}
                      />
                      {cat.isProjectCost ? <InsigniaEstado texto="Costo de obra" variante="info" /> : null}
                    </View>
                  </View>
                  {canAdmin && !cat.isSystem ? (
                    <Button compact onPress={() => openCategoryForm(cat)}>
                      Editar
                    </Button>
                  ) : null}
                </View>
              ))}
            </View>
          </TarjetaSeccion>
        </View>
      </View>

      <FormModal
        visible={accountModalOpen}
        title={editingAccount ? 'Editar cuenta' : 'Nueva cuenta financiera'}
        onDismiss={() => setAccountModalOpen(false)}
        footer={
          <>
            <Button onPress={() => setAccountModalOpen(false)}>Cancelar</Button>
            <Button mode="contained" onPress={() => void handleSaveAccount()}>
              Guardar
            </Button>
          </>
        }>
        <TextInput mode="outlined" label="Nombre" value={accName} onChangeText={setAccName} />
        <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">Tipo de cuenta</Text>
        <View className="flex-row flex-wrap gap-2">
          {(['EFECTIVO', 'BANCO', 'BILLETERA_DIGITAL', 'TARJETA_POS'] as const).map((t) => (
            <Chip key={t} selected={accType === t} onPress={() => setAccType(t)}>
              {t}
            </Chip>
          ))}
        </View>
        <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">Moneda</Text>
        <View className="flex-row flex-wrap gap-2">
          {Object.keys(CURRENCY_CATALOG).map((iso) => (
            <Chip key={iso} selected={accCurrency === iso} onPress={() => setAccCurrency(iso)}>
              {iso}
            </Chip>
          ))}
        </View>
        <TextInput
          mode="outlined"
          label="Saldo inicial"
          keyboardType="decimal-pad"
          value={accInitial}
          onChangeText={setAccInitial}
        />
        <View className="flex-row items-center justify-between py-1">
          <Text className="text-sm text-slate-700">Requiere turno de caja</Text>
          <Switch value={accRequiresSession} onValueChange={setAccRequiresSession} />
        </View>
        <View className="flex-row items-center justify-between py-1">
          <Text className="text-sm text-slate-700">Permitir sobregiro</Text>
          <Switch value={accAllowOverdraft} onValueChange={setAccAllowOverdraft} />
        </View>
        {errorMsg ? <Text className="text-xs font-semibold text-red-700">{errorMsg}</Text> : null}
      </FormModal>

      <FormModal
        visible={catModalOpen}
        title={editingCat ? 'Editar categoría' : 'Nueva categoría de caja'}
        onDismiss={() => setCatModalOpen(false)}
        footer={
          <>
            <Button onPress={() => setCatModalOpen(false)}>Cancelar</Button>
            <Button mode="contained" onPress={() => void handleSaveCategory()}>
              Guardar
            </Button>
          </>
        }>
        <TextInput mode="outlined" label="Nombre de categoría" value={catName} onChangeText={setCatName} />
        <View className="flex-row flex-wrap gap-2">
          <Chip selected={catType === 'INGRESO'} onPress={() => setCatType('INGRESO')}>
            INGRESO
          </Chip>
          <Chip selected={catType === 'EGRESO'} onPress={() => setCatType('EGRESO')}>
            EGRESO
          </Chip>
        </View>
        {catType === 'EGRESO' ? (
          <View className="flex-row items-center justify-between py-1">
            <Text className="text-sm text-slate-700">Imputar como costo real de obra</Text>
            <Switch value={catProjectCost} onValueChange={setCatProjectCost} />
          </View>
        ) : null}
        {errorMsg ? <Text className="text-xs font-semibold text-red-700">{errorMsg}</Text> : null}
      </FormModal>
    </ContenedorPagina>
  );
}
