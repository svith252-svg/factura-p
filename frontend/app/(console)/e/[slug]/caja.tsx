import * as Linking from 'expo-linking';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { TenantLoading, TenantMessage, TenantPage, TenantPanel, formatDate, formatMinor } from '@/components/tenant/TenantPage';
import { useTenant } from '@/components/tenant/TenantContext';
import { ResponsiveTable } from '@/components/tenant/ResponsiveTable';
import type { ResponsiveTableColumn } from '@/components/tenant/ResponsiveTable.types';
import { apiRequest } from '@/services/api/apiClient';
import type {
  CashCategoryRecord,
  CashMovementRecord,
  CashSessionRecord,
  ClientRecord,
  FinancialAccountRecord,
  PaymentLinkRecord,
  PagedResult,
  ReceivableRecord,
} from '@/services/api/contracts';
import { canManageCash, useAuthStore } from '@/store/useAuthStore';

type CashTab = 'turnos' | 'cuentas' | 'links' | 'receivables';
interface CashData {
  accounts: FinancialAccountRecord[];
  categories: CashCategoryRecord[];
  sessions: Record<string, CashSessionRecord | null>;
  movements: CashMovementRecord[];
  receivables: ReceivableRecord[];
  clients: ClientRecord[];
  paymentLinks: PaymentLinkRecord[];
}

const paymentMethods = ['EFECTIVO', 'TRANSFERENCIA', 'YAPE_PLIN', 'TARJETA', 'DEPOSITO', 'OTRO'];

function toMinor(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
}

export default function TenantCashflow() {
  const tenant = useTenant();
  const user = useAuthStore((state) => state.user);
  const [data, setData] = useState<CashData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ message: string; tone: 'success' | 'error' | 'warning' } | null>(null);
  const [tab, setTab] = useState<CashTab>('turnos');
  const [accountId, setAccountId] = useState('');
  const [openingAmount, setOpeningAmount] = useState('');
  const [closingAmount, setClosingAmount] = useState('');
  const [movementType, setMovementType] = useState<'INGRESO' | 'EGRESO'>('INGRESO');
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('EFECTIVO');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [selectedReceivable, setSelectedReceivable] = useState<ReceivableRecord | null>(null);
  const [collectAccountId, setCollectAccountId] = useState('');
  const [collectAmount, setCollectAmount] = useState('');
  const [collectMethod, setCollectMethod] = useState('EFECTIVO');
  const [paymentClientId, setPaymentClientId] = useState('');
  const [paymentAccountId, setPaymentAccountId] = useState('');
  const [paymentProvider, setPaymentProvider] = useState('CULQI');
  const [checkoutUrl, setCheckoutUrl] = useState('');
  const [paymentDescription, setPaymentDescription] = useState('');
  const [paymentPrice, setPaymentPrice] = useState('');
  const [createdPaymentLink, setCreatedPaymentLink] = useState<PaymentLinkRecord | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [accountsResult, categories, movementsPage, receivables, clientsPage, paymentLinksPage] = await Promise.all([
        apiRequest<FinancialAccountRecord[]>('/cashflow/accounts'),
        apiRequest<CashCategoryRecord[]>('/cashflow/categories'),
        apiRequest<PagedResult<CashMovementRecord>>('/cashflow/movements?page=1&pageSize=50'),
        apiRequest<ReceivableRecord[]>('/cashflow/receivables'),
        apiRequest<PagedResult<ClientRecord>>('/clients?page=1&pageSize=200'),
        apiRequest<PagedResult<PaymentLinkRecord>>('/payment-links?page=1&pageSize=50'),
      ]);
      const accounts = accountsResult.filter((account) => account.isActive);
      const sessions = await Promise.all(accounts.map(async (account) => [
        account.id,
        await apiRequest<CashSessionRecord | null>(
          `/cashflow/sessions/active?financialAccountId=${encodeURIComponent(account.id)}`,
        ),
      ] as const));
      setData({
        accounts,
        categories: categories.filter((category) => category.isActive),
        sessions: Object.fromEntries(sessions),
        movements: movementsPage.items,
        receivables,
        clients: clientsPage.items,
        paymentLinks: paymentLinksPage.items,
      });
      setAccountId((current) => current || accounts[0]?.id || '');
      setPaymentAccountId((current) => current || accounts.find((account) => account.currencyIso === tenant.defaults.currencyIso)?.id || '');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo cargar caja y tesorería.');
    } finally {
      setLoading(false);
    }
  }, [tenant.defaults.currencyIso]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedAccount = data?.accounts.find((account) => account.id === accountId);
  const activeSession = accountId ? data?.sessions[accountId] ?? null : null;
  const availableCategories = data?.categories.filter((category) => category.movementType === movementType) ?? [];
  const paymentAccounts = data?.accounts.filter((account) =>
    account.currencyIso === tenant.defaults.currencyIso &&
    (paymentProvider !== 'MANUAL_YAPE' || account.accountType === 'BILLETERA_DIGITAL'),
  ) ?? [];
  const canOperate = canManageCash(user);

  const mutate = async (path: string, body: unknown, success: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(path, { method: 'POST', body });
      setNotice({ message: success, tone: 'success' });
      await load();
      return true;
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo completar la operación.', tone: 'error' });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const openSession = async () => {
    if (!selectedAccount || toMinor(openingAmount) < 0) return;
    const success = await mutate('/cashflow/sessions/open', {
      financialAccountId: selectedAccount.id,
      openingAmountMinor: toMinor(openingAmount),
      openingDenominationsJson: null,
      openingNotes: null,
      confirmOpeningVariance: false,
    }, 'Sesión de caja abierta.');
    if (success) setOpeningAmount('');
  };

  const closeSession = async () => {
    if (!activeSession) return;
    const success = await mutate(`/cashflow/sessions/${encodeURIComponent(activeSession.id)}/close`, {
      declaredClosingAmountMinor: toMinor(closingAmount),
      closingDenominationsJson: null,
      closingNotes: null,
    }, 'Sesión de caja cerrada.');
    if (success) setClosingAmount('');
  };

  const createMovement = async () => {
    if (!selectedAccount || !categoryId || toMinor(amount) <= 0 || !description.trim()) {
      setNotice({ message: 'Selecciona cuenta y categoría, e ingresa un importe y descripción válidos.', tone: 'error' });
      return;
    }
    if (selectedAccount.requiresCashSession && !activeSession) {
      setNotice({ message: 'Abre una sesión de caja en esta cuenta antes de registrar un movimiento.', tone: 'warning' });
      return;
    }
    const success = await mutate('/cashflow/movements', {
      financialAccountId: selectedAccount.id,
      cashSessionId: activeSession?.id ?? null,
      categoryId,
      movementType,
      paymentMethod,
      amountMinor: toMinor(amount),
      exchangeRate: null,
      appliedQuoteAmountMinor: null,
      occurredAtUtc: new Date().toISOString(),
      description: description.trim(),
      referenceNumber: null,
      quoteId: null,
      quotePaymentScheduleId: null,
      clientId: null,
      supplierName: null,
      attachmentUrl: null,
      isDemo: false,
    }, 'Movimiento de caja registrado.');
    if (success) {
      setAmount('');
      setDescription('');
    }
  };

  const collectReceivable = async () => {
    if (!selectedReceivable || !collectAccountId || toMinor(collectAmount) <= 0) {
      setNotice({ message: 'Selecciona una cuenta e ingresa el importe del cobro.', tone: 'error' });
      return;
    }
    const account = data?.accounts.find((item) => item.id === collectAccountId);
    if (!account) return;
    let cashSessionId: string | null = null;
    if (account.requiresCashSession) {
      try {
        const session = await apiRequest<CashSessionRecord | null>(
          `/cashflow/sessions/active?financialAccountId=${encodeURIComponent(account.id)}`,
        );
        if (!session) {
          setNotice({ message: 'Abre una sesión de caja antes de aplicar el cobro.', tone: 'warning' });
          return;
        }
        cashSessionId = session.id;
      } catch (cause) {
        setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo consultar la sesión de caja.', tone: 'error' });
        return;
      }
    }
    const success = await mutate(`/cashflow/quotes/${encodeURIComponent(selectedReceivable.quoteId)}/collect`, {
      financialAccountId: account.id,
      cashSessionId,
      scheduleId: selectedReceivable.scheduleId,
      paymentMethod: collectMethod,
      amountMinor: toMinor(collectAmount),
      exchangeRate: null,
      referenceNumber: null,
      notes: null,
    }, 'Cobro aplicado a la cuenta por cobrar.');
    if (success) {
      setCollectAmount('');
      setSelectedReceivable(null);
    }
  };

  const createPaymentLink = async () => {
    if (!data || !paymentClientId || !paymentAccountId || !paymentDescription.trim() || toMinor(paymentPrice) <= 0) {
      setNotice({ message: 'Completa el cliente, cuenta, descripción e importe del link.', tone: 'error' });
      return;
    }
    if (paymentProvider !== 'MANUAL_YAPE') {
      try {
        if (new URL(checkoutUrl).protocol !== 'https:') throw new Error();
      } catch {
        setNotice({ message: 'Ingresa una URL de checkout HTTPS válida.', tone: 'error' });
        return;
      }
    }
    setBusy(true);
    setNotice(null);
    setCreatedPaymentLink(null);
    try {
      const created = await apiRequest<PaymentLinkRecord>('/payment-links', {
        method: 'POST',
        body: {
          clientId: paymentClientId,
          financialAccountId: paymentAccountId,
          documentType: 'BOLETA',
          series: null,
          currencyIso: tenant.defaults.currencyIso,
          provider: paymentProvider,
          checkoutUrl: paymentProvider === 'MANUAL_YAPE' ? null : checkoutUrl.trim(),
          expiresAtUtc: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          items: [{
            description: paymentDescription.trim(),
            unitCode: 'NIU',
            quantity: 1,
            unitPrice: Number(paymentPrice),
            taxAffectation: tenant.defaults.defaultTaxAffectation,
          }],
        },
      });
      setCreatedPaymentLink(created);
      setNotice({ message: 'Link creado. Comparte el enlace; la pasarela procesa el checkout externo.', tone: 'success' });
      setPaymentDescription('');
      setPaymentPrice('');
      setCheckoutUrl('');
      await load();
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo crear el link de cobro.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const sharePaymentLink = async (link: PaymentLinkRecord) => {
    const text = `Hola, aquí tienes el link de pago de ${formatMinor(link.amountMinor, link.currencyIso)}: ${link.publicPath}`;
    try {
      await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`);
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo abrir WhatsApp.', tone: 'error' });
    }
  };

  const changeTab = (next: CashTab) => {
    setTab(next);
    setNotice(null);
  };

  const collectAccounts = useMemo(
    () => data?.accounts.filter((account) => !selectedReceivable || account.currencyIso === selectedReceivable.currencyIso) ?? [],
    [data, selectedReceivable],
  );
  const accountColumns: ResponsiveTableColumn<FinancialAccountRecord>[] = [
    { key: 'name', title: 'Cuenta', render: (account) => <Text className="text-sm font-semibold text-slate-900">{account.name}</Text> },
    { key: 'type', title: 'Tipo', render: (account) => <Text className="text-sm text-slate-700">{account.accountType}</Text> },
    {
      key: 'session',
      title: 'Sesión',
      render: (account) => <Text className="text-sm text-slate-600">{account.requiresCashSession ? 'Requiere apertura de turno' : 'Sin turno de caja'}</Text>,
    },
    {
      key: 'balance',
      title: 'Saldo actual',
      render: (account) => <Text className="text-sm font-semibold text-slate-900">{formatMinor(account.currentBalanceMinor, account.currencyIso)}</Text>,
    },
  ];
  const movementColumns: ResponsiveTableColumn<CashMovementRecord>[] = [
    { key: 'date', title: 'Fecha', render: (item) => <Text className="text-sm text-slate-600">{formatDate(item.occurredAtUtc)}</Text> },
    { key: 'description', title: 'Descripción', render: (item) => <Text className="text-sm font-medium text-slate-900">{item.description}</Text> },
    { key: 'type', title: 'Tipo', render: (item) => <Text className="text-sm text-slate-700">{item.movementType.replaceAll('_', ' ')}</Text> },
    { key: 'method', title: 'Medio', render: (item) => <Text className="text-sm text-slate-700">{item.paymentMethod.replaceAll('_', ' ')}</Text> },
    { key: 'status', title: 'Estado', render: (item) => <Text className="text-sm text-slate-700">{item.status.replaceAll('_', ' ')}</Text> },
    { key: 'amount', title: 'Importe', render: (item) => <Text className="text-sm font-semibold text-slate-900">{formatMinor(item.amountMinor, item.currencyIso)}</Text> },
  ];
  const receivableColumns: ResponsiveTableColumn<ReceivableRecord>[] = [
    {
      key: 'client',
      title: 'Cliente / presupuesto',
      render: (item) => (
        <View className="gap-0.5">
          <Text className="text-sm font-semibold text-slate-900">{item.clientName}</Text>
          <Text className="text-xs text-slate-500">{item.quoteCode} · {item.projectName}</Text>
        </View>
      ),
    },
    { key: 'installment', title: 'Cuota', render: (item) => <Text className="text-sm text-slate-700">{item.installmentNumber} · {item.title}</Text> },
    { key: 'due', title: 'Vencimiento', render: (item) => <Text className="text-sm text-slate-600">{formatDate(item.dueDateUtc)}</Text> },
    { key: 'status', title: 'Estado', render: (item) => <Text className="text-sm text-slate-700">{item.status.replaceAll('_', ' ')}</Text> },
    { key: 'balance', title: 'Saldo', render: (item) => <Text className="text-sm font-semibold text-slate-900">{formatMinor(item.balanceMinor, item.currencyIso)}</Text> },
    ...(canOperate ? [{
      key: 'actions',
      title: 'Acciones',
      render: (item: ReceivableRecord) => (
        <Pressable onPress={() => { setSelectedReceivable(item); setCollectAmount((item.balanceMinor / 100).toFixed(2)); }} className="rounded-lg bg-slate-100 px-3 py-2">
          <Text className="text-xs font-semibold text-slate-700">Cobrar</Text>
        </Pressable>
      ),
    }] : []),
  ];
  const paymentLinkColumns: ResponsiveTableColumn<PaymentLinkRecord>[] = [
    { key: 'client', title: 'Cliente', render: (item) => <Text className="text-sm font-semibold text-slate-900">{item.clientName}</Text> },
    { key: 'provider', title: 'Proveedor', render: (item) => <Text className="text-sm text-slate-700">{item.provider.replaceAll('_', ' ')}</Text> },
    { key: 'amount', title: 'Importe', render: (item) => <Text className="text-sm font-semibold text-slate-900">{formatMinor(item.amountMinor, item.currencyIso)}</Text> },
    { key: 'status', title: 'Estado', render: (item) => <Text className="text-sm text-slate-700">{item.status.replaceAll('_', ' ')}</Text> },
    { key: 'expires', title: 'Vencimiento', render: (item) => <Text className="text-sm text-slate-600">{formatDate(item.expiresAtUtc)}</Text> },
    { key: 'link', title: 'Enlace público', render: (item) => <Text selectable className="text-xs text-blue-700">{item.publicPath}</Text> },
    {
      key: 'actions',
      title: 'Acciones',
      render: (item) => (
        <Pressable onPress={() => void sharePaymentLink(item)} className="rounded-lg bg-slate-100 px-3 py-2">
          <Text className="text-xs font-semibold text-slate-700">Compartir</Text>
        </Pressable>
      ),
    },
  ];

  return (
    <TenantPage eyebrow="Tesorería" title="Caja y cobros" description={`Entorno fiscal: ${tenant.company.sunatEnvironment === 'PRODUCCION' ? 'Producción' : 'Beta'}.`}>
      {error ? <TenantMessage tone="error">{error}</TenantMessage> : null}
      {notice ? <TenantMessage tone={notice.tone}>{notice.message}</TenantMessage> : null}
      <View className="flex-row flex-wrap gap-2">
        {([
          ['turnos', 'Turnos'],
          ['cuentas', 'Cuentas'],
          ['links', 'Links de cobro'],
          ['receivables', 'Por cobrar'],
        ] as const).map(([key, title]) => (
          <Pressable key={key} onPress={() => changeTab(key)} className={`rounded-full px-3 py-2 ${tab === key ? 'bg-blue-700' : 'bg-white'}`}>
            <Text className={`text-xs font-semibold ${tab === key ? 'text-white' : 'text-slate-600'}`}>{title}</Text>
          </Pressable>
        ))}
      </View>
      {loading && !data ? <TenantLoading label="Cargando caja y tesorería…" /> : null}
      {data && tab === 'cuentas' ? (
        <TenantPanel title="Cuentas activas">
          <ResponsiveTable rows={data.accounts} columns={accountColumns} getRowKey={(account) => account.id} label="Cuentas activas" emptyMessage="No hay cuentas activas." />
        </TenantPanel>
      ) : null}
      {data && tab === 'turnos' ? (
        <>
          <TenantPanel title="Sesión de caja">
            <ChoiceGroup
              label="Cuenta"
              options={data.accounts.map((account) => ({ value: account.id, label: `${account.name} · ${account.currencyIso}` }))}
              value={accountId}
              onChange={setAccountId}
            />
            {selectedAccount && selectedAccount.requiresCashSession && !activeSession && canOperate ? (
              <>
                <CashField label="Monto de apertura" value={openingAmount} onChangeText={setOpeningAmount} keyboardType="decimal-pad" />
                <PrimaryButton busy={busy} title="Abrir caja" onPress={() => void openSession()} />
              </>
            ) : null}
            {activeSession ? (
              <View className="gap-3">
                <Text className="text-sm text-slate-600">
                  Abierta {formatDate(activeSession.openedAtUtc)} · Esperado {formatMinor(activeSession.expectedClosingAmountMinor, selectedAccount?.currencyIso ?? tenant.defaults.currencyIso)}
                </Text>
                {canOperate ? (
                  <>
                    <CashField label="Efectivo declarado al cierre" value={closingAmount} onChangeText={setClosingAmount} keyboardType="decimal-pad" />
                    <PrimaryButton busy={busy} title="Cerrar sesión" onPress={() => void closeSession()} secondary />
                  </>
                ) : null}
              </View>
            ) : null}
            {selectedAccount && !selectedAccount.requiresCashSession ? <Text className="text-sm text-slate-500">Esta cuenta no requiere apertura de turno.</Text> : null}
          </TenantPanel>
          {canOperate ? (
            <TenantPanel title="Registrar ingreso o egreso">
              <View className="flex-row gap-2">
                {(['INGRESO', 'EGRESO'] as const).map((type) => (
                  <Pressable key={type} onPress={() => { setMovementType(type); setCategoryId(''); }} className={`rounded-full px-3 py-2 ${movementType === type ? 'bg-blue-700' : 'bg-slate-100'}`}>
                    <Text className={`text-xs font-semibold ${movementType === type ? 'text-white' : 'text-slate-600'}`}>{type}</Text>
                  </Pressable>
                ))}
              </View>
              <ChoiceGroup label="Categoría" options={availableCategories.map((item) => ({ value: item.id, label: item.name }))} value={categoryId} onChange={setCategoryId} />
              <ChoiceGroup label="Medio de pago" options={paymentMethods.map((value) => ({ value, label: value.replaceAll('_', ' ') }))} value={paymentMethod} onChange={setPaymentMethod} />
              <CashField label="Importe" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
              <CashField label="Descripción" value={description} onChangeText={setDescription} />
              {selectedAccount?.requiresCashSession && !activeSession ? <TenantMessage tone="warning">Abre una sesión de caja antes de registrar movimientos.</TenantMessage> : null}
              <PrimaryButton busy={busy} title="Registrar movimiento" onPress={() => void createMovement()} />
            </TenantPanel>
          ) : null}
          <TenantPanel title="Movimientos recientes">
            <ResponsiveTable rows={data.movements} columns={movementColumns} getRowKey={(item) => item.id} label="Movimientos recientes" emptyMessage="No hay movimientos recientes." />
          </TenantPanel>
        </>
      ) : null}
      {data && tab === 'receivables' ? (
        <>
          <TenantPanel title="Cuentas por cobrar">
            <ResponsiveTable rows={data.receivables} columns={receivableColumns} getRowKey={(item) => item.scheduleId} label="Cuentas por cobrar" emptyMessage="No hay cuotas pendientes." />
          </TenantPanel>
          {selectedReceivable && canOperate ? (
            <TenantPanel title={`Registrar cobro · ${selectedReceivable.clientName}`}>
              <ChoiceGroup label="Cuenta" options={collectAccounts.map((account) => ({ value: account.id, label: `${account.name} · ${account.currencyIso}` }))} value={collectAccountId} onChange={setCollectAccountId} />
              <CashField label={`Importe (saldo ${formatMinor(selectedReceivable.balanceMinor, selectedReceivable.currencyIso)})`} value={collectAmount} onChangeText={setCollectAmount} keyboardType="decimal-pad" />
              <ChoiceGroup label="Medio de pago" options={paymentMethods.map((value) => ({ value, label: value.replaceAll('_', ' ') }))} value={collectMethod} onChange={setCollectMethod} />
              <View className="flex-row gap-2">
                <PrimaryButton busy={busy} title="Aplicar cobro" onPress={() => void collectReceivable()} />
                <PrimaryButton busy={busy} title="Cancelar" onPress={() => setSelectedReceivable(null)} secondary />
              </View>
            </TenantPanel>
          ) : null}
        </>
      ) : null}
      {data && tab === 'links' ? (
        <>
          {canOperate ? (
            <TenantPanel title="Crear link de cobro">
              <ChoiceGroup label="Cliente" options={data.clients.map((client) => ({ value: client.id, label: `${client.name} · ${client.documentType}` }))} value={paymentClientId} onChange={setPaymentClientId} />
              <ChoiceGroup
                label="Cuenta receptora"
                options={paymentAccounts.map((account) => ({ value: account.id, label: account.name }))}
                value={paymentAccountId}
                onChange={setPaymentAccountId}
              />
              <ChoiceGroup
                label="Proveedor"
                options={[
                  { value: 'CULQI', label: 'Culqi · checkout externo' },
                  { value: 'IZIPAY', label: 'Izipay · checkout externo' },
                  { value: 'NIUBIZ', label: 'Niubiz · checkout externo' },
                  { value: 'MERCADOPAGO', label: 'Mercado Pago · checkout externo' },
                  { value: 'MANUAL_YAPE', label: 'Yape / Plin · confirmación manual' },
                ]}
                value={paymentProvider}
                onChange={(value) => {
                  setPaymentProvider(value);
                  setPaymentAccountId('');
                  setCheckoutUrl('');
                }}
              />
              {paymentProvider !== 'MANUAL_YAPE' ? <CashField label="URL de checkout" value={checkoutUrl} onChangeText={setCheckoutUrl} /> : null}
              {paymentProvider === 'MANUAL_YAPE' && paymentAccounts.length === 0 ? (
                <TenantMessage tone="warning">Configura una cuenta activa de tipo Billetera digital antes de crear links de Yape/Plin.</TenantMessage>
              ) : null}
              <CashField label="Descripción" value={paymentDescription} onChangeText={setPaymentDescription} />
              <CashField label="Importe" value={paymentPrice} onChangeText={setPaymentPrice} keyboardType="decimal-pad" />
              <PrimaryButton busy={busy} title="Crear link de cobro" onPress={() => void createPaymentLink()} />
              {createdPaymentLink ? (
                <View className="gap-2 rounded-xl bg-emerald-50 p-3">
                  <Text className="text-sm font-semibold text-emerald-900">Link creado · {formatMinor(createdPaymentLink.amountMinor, createdPaymentLink.currencyIso)}</Text>
                  <Text selectable className="text-xs text-emerald-800">{createdPaymentLink.publicPath}</Text>
                  <Pressable onPress={() => void sharePaymentLink(createdPaymentLink)} className="self-start rounded-lg bg-white px-3 py-2">
                    <Text className="text-xs font-semibold text-slate-700">Compartir por WhatsApp</Text>
                  </Pressable>
                </View>
              ) : null}
            </TenantPanel>
          ) : null}
          <TenantPanel title="Links de cobro">
            <ResponsiveTable rows={data.paymentLinks} columns={paymentLinkColumns} getRowKey={(link) => link.id} label="Links de cobro" emptyMessage="No hay links de cobro." />
          </TenantPanel>
        </>
      ) : null}
    </TenantPage>
  );
}

function ChoiceGroup({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ value: string; label: string }>;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <View className="gap-2">
      <Text className="text-sm font-medium text-slate-700">{label}</Text>
      <View className="flex-row flex-wrap gap-2">
        {options.map((option) => (
          <Pressable key={option.value} onPress={() => onChange(option.value)} className={`rounded-full px-3 py-2 ${value === option.value ? 'bg-blue-700' : 'bg-slate-100'}`}>
            <Text className={`text-xs font-medium ${value === option.value ? 'text-white' : 'text-slate-600'}`}>{option.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function CashField({
  label,
  value,
  onChangeText,
  keyboardType = 'default',
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  keyboardType?: 'default' | 'decimal-pad';
}) {
  return (
    <View className="gap-1">
      <Text className="text-sm font-medium text-slate-700">{label}</Text>
      <TextInput accessibilityLabel={label} keyboardType={keyboardType} onChangeText={onChangeText} value={value} className="rounded-xl border border-slate-300 px-3.5 py-3" />
    </View>
  );
}

function PrimaryButton({ title, onPress, busy, secondary = false }: { title: string; onPress: () => void; busy: boolean; secondary?: boolean }) {
  return (
    <Pressable disabled={busy} onPress={onPress} className={`self-start rounded-xl px-4 py-3 disabled:opacity-60 ${secondary ? 'bg-slate-100' : 'bg-blue-700'}`}>
      <Text className={`font-semibold ${secondary ? 'text-slate-700' : 'text-white'}`}>{title}</Text>
    </Pressable>
  );
}
