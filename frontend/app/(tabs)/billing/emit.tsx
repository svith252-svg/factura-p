import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button, Chip, SegmentedButtons, TextInput } from 'react-native-paper';

import { ContenedorPagina } from '@/componentes/diseno/ContenedorPagina';
import { EncabezadoPagina } from '@/componentes/diseno/EncabezadoPagina';
import { TarjetaSeccion } from '@/componentes/diseno/TarjetaSeccion';
import { listProducts, type ProductRow } from '@/database/repositories/catalogRepository';
import { listClients, type ClientRow } from '@/database/repositories/clientsRepository';
import { getFullQuote, listQuotes, type FullQuote, type QuoteRow } from '@/database/repositories/quotesRepository';
import { emitReceiptOffline, listReceipts } from '@/database/repositories/receiptsRepository';
import {
  getBusinessProfile,
  listDocumentSeries,
  type BusinessProfileRow,
  type DocumentSeriesRow,
} from '@/database/repositories/settingsRepository';
import { formatMoneyMinor, getCurrencyDecimals, parseDecimalToMinor } from '@/domain/currency';
import type { ClientDocumentType, DocumentType, TaxAffectation, TaxMode } from '@/domain/schemas/masters';
import { validateReceiptFiscalRules } from '@/services/billing/fiscalValidation';
import { calculateQuoteFinancials } from '@/services/calculator/financial';
import { useAuthStore } from '@/store/useAuthStore';
import { useCashSessionStore } from '@/store/useCashSessionStore';
import { useSyncStore } from '@/store/useSyncStore';

interface DraftLine {
  key: string;
  productId: string | null;
  quoteItemId: string | null;
  description: string;
  unit: string;
  quantity: string;
  unitPriceText: string;
  taxAffectation: TaxAffectation;
}

interface DraftPayment {
  key: string;
  financialAccountId: string;
  paymentMethod: string;
  amountText: string;
  tenderedText: string;
  referenceNumber: string;
}

const EMITTABLE_TYPES: Array<{ value: DocumentType; label: string }> = [
  { value: 'BOLETA', label: 'Boleta' },
  { value: 'FACTURA', label: 'Factura' },
  { value: 'NOTA_VENTA', label: 'Nota Venta' },
  { value: 'RECIBO_ADELANTO', label: 'Adelanto' },
];

export default function EmitReceiptScreen() {
  const params = useLocalSearchParams<{ quoteId?: string; scheduleId?: string; amountMinor?: string }>();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const accounts = useCashSessionStore((s) => s.accounts);
  const activeSessionsByAccount = useCashSessionStore((s) => s.activeSessionsByAccount);
  const refreshCashState = useCashSessionStore((s) => s.refreshCashState);
  const isOnline = useSyncStore((s) => s.isOnline);
  const refreshCounts = useSyncStore((s) => s.refreshCounts);
  const syncNow = useSyncStore((s) => s.syncNow);

  const [profile, setProfile] = useState<BusinessProfileRow | null>(null);
  const [seriesList, setSeriesList] = useState<DocumentSeriesRow[]>([]);
  const [clientsList, setClientsList] = useState<ClientRow[]>([]);
  const [productsList, setProductsList] = useState<ProductRow[]>([]);
  const [quotesList, setQuotesList] = useState<Array<QuoteRow & { clientName: string }>>([]);

  const [docType, setDocType] = useState<DocumentType>('BOLETA');
  const [seriesId, setSeriesId] = useState('');
  const [selectedQuoteId, setSelectedQuoteId] = useState(params.quoteId ?? '');
  const [selectedQuote, setSelectedQuote] = useState<FullQuote | null>(null);
  const [previouslyInvoiced, setPreviouslyInvoiced] = useState(0);

  const [clientId, setClientId] = useState<string | null>(null);
  const [clientDocType, setClientDocType] = useState<ClientDocumentType>('SIN_DOCUMENTO');
  const [clientDocNumber, setClientDocNumber] = useState('');
  const [clientName, setClientName] = useState('CLIENTES VARIOS');
  const [clientAddress, setClientAddress] = useState('');

  const [paymentCondition, setPaymentCondition] = useState<'CONTADO' | 'CREDITO'>('CONTADO');
  const [dueDateText, setDueDateText] = useState(new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10));
  const [lines, setLines] = useState<DraftLine[]>([
    {
      key: '1',
      productId: null,
      quoteItemId: null,
      description: 'Servicio de obra',
      unit: 'und',
      quantity: '1',
      unitPriceText: '0',
      taxAffectation: 'GRAVADO',
    },
  ]);
  const [payments, setPayments] = useState<DraftPayment[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadInitial = useCallback(async () => {
    if (!user) return;
    await refreshCashState(user.companyId);
    const [bp, ser, cli, prods, qs] = await Promise.all([
      getBusinessProfile(user.companyId),
      listDocumentSeries(user.companyId),
      listClients(user.companyId),
      listProducts(user.companyId),
      listQuotes(user.companyId),
    ]);
    setProfile(bp);
    setSeriesList(ser.filter((s) => s.isActive && s.documentType !== 'NOTA_CREDITO'));
    setClientsList(cli);
    setProductsList(prods.filter((p) => p.isActive));
    setQuotesList(qs.filter((q) => q.status === 'ACEPTADO' || q.status === 'EMITIDO' || q.status === 'ENVIADO'));
  }, [user, refreshCashState]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    const matching = seriesList.filter((s) => s.documentType === docType);
    const preferred = matching.find((s) => s.isDefault) ?? matching[0];
    if (preferred) setSeriesId(preferred.id);
    else setSeriesId('');
  }, [docType, seriesList]);

  useEffect(() => {
    if (!user || !selectedQuoteId) {
      setSelectedQuote(null);
      setPreviouslyInvoiced(0);
      return;
    }
    void (async () => {
      const [full, recs] = await Promise.all([getFullQuote(selectedQuoteId), listReceipts(user.companyId)]);
      setSelectedQuote(full);
      if (full) {
        const cli = clientsList.find((c) => c.id === full.quote.clientId);
        if (cli) {
          setClientId(cli.id);
          setClientDocType(cli.documentType as ClientDocumentType);
          setClientDocNumber(cli.documentNumber ?? '');
          setClientName(cli.name);
          setClientAddress(cli.address ?? '');
        }
        const active = recs.filter(
          (r) => r.quoteId === full.quote.id && (r.status === 'EMITIDO' || r.status === 'PENDIENTE_EMISION_OFICIAL')
        );
        const net =
          active
            .filter((r) => r.documentType === 'BOLETA' || r.documentType === 'FACTURA' || r.documentType === 'NOTA_VENTA')
            .reduce((a, b) => a + b.totalAmountMinor, 0) -
          active.filter((r) => r.documentType === 'NOTA_CREDITO').reduce((a, b) => a + b.totalAmountMinor, 0);
        setPreviouslyInvoiced(net);

        const dec = getCurrencyDecimals(full.quote.currencyIso);
        const prefillMinor = params.amountMinor ? Number(params.amountMinor) : full.quote.totalFinalMinor - net;
        if (params.scheduleId || params.amountMinor) {
          setLines([
            {
              key: '1',
              productId: null,
              quoteItemId: null,
              description: `Pago de presupuesto ${full.quote.quoteNumber ?? full.quote.localCode} - ${full.quote.projectName}`,
              unit: 'srv',
              quantity: '1',
              unitPriceText: (Math.max(0, prefillMinor) / 10 ** dec).toFixed(dec),
              taxAffectation: 'GRAVADO',
            },
          ]);
        } else {
          const included = full.items.filter((i) => i.isIncluded);
          if (included.length > 0) {
            setLines(
              included.map((i, idx) => ({
                key: String(idx + 1),
                productId: i.productId,
                quoteItemId: i.id,
                description: i.name,
                unit: i.unit,
                quantity: String(i.finalQuantity),
                unitPriceText: (i.appliedUnitPriceMinor / 10 ** dec).toFixed(dec),
                taxAffectation: (i.taxAffectation as TaxAffectation) || 'GRAVADO',
              }))
            );
          }
        }
      }
    })();
  }, [selectedQuoteId, user, clientsList, params.amountMinor, params.scheduleId]);

  const activeAccounts = accounts.filter((a) => a.isActive);
  useEffect(() => {
    if (payments.length === 0 && activeAccounts[0]) {
      setPayments([
        {
          key: 'p1',
          financialAccountId: activeAccounts[0].id,
          paymentMethod: activeAccounts[0].accountType === 'EFECTIVO' ? 'EFECTIVO' : 'TRANSFERENCIA',
          amountText: '0',
          tenderedText: '0',
          referenceNumber: '',
        },
      ]);
    }
  }, [activeAccounts, payments.length]);

  const currencyIso = selectedQuote?.quote.currencyIso ?? profile?.currencyIso ?? 'PEN';
  const currencyDecimals = getCurrencyDecimals(currencyIso);
  const taxMode = (selectedQuote?.quote.taxMode ?? profile?.taxMode ?? 'IMPUESTO_ANADIDO') as TaxMode;
  const taxRateBps = selectedQuote?.quote.taxRateBps ?? profile?.taxRateBps ?? 1800;

  const financials = useMemo(() => {
    return calculateQuoteFinancials({
      lines: lines.map((l) => ({
        id: l.key,
        baseQuantity: Number(l.quantity) || 0,
        applyWaste: false,
        wasteBps: 0,
        roundingMode: 'NONE',
        unitPriceMinor: parseDecimalToMinor(l.unitPriceText || '0', currencyDecimals),
        lineDiscountType: 'NONE',
        lineDiscountBps: 0,
        lineDiscountFixedMinor: 0,
        taxAffectation: l.taxAffectation,
        isIncluded: true,
        isEligibleForGlobalDiscount: true,
      })),
      globalDiscountType: 'NONE',
      globalDiscountBps: 0,
      globalDiscountFixedMinor: 0,
      taxMode,
      taxRateBps,
    });
  }, [lines, currencyDecimals, taxMode, taxRateBps]);

  const fillFullPayment = () => {
    const formatted = (financials.totalFinalMinor / 10 ** currencyDecimals).toFixed(currencyDecimals);
    setPayments((prev) => {
      if (prev.length === 0) return prev;
      const first = prev[0]!;
      return [{ ...first, amountText: formatted, tenderedText: formatted }, ...prev.slice(1)];
    });
  };

  const applyClient = (cli: ClientRow) => {
    setClientId(cli.id);
    setClientDocType(cli.documentType as ClientDocumentType);
    setClientDocNumber(cli.documentNumber ?? '');
    setClientName(cli.name);
    setClientAddress(cli.address ?? '');
  };

  const addProductLine = (prod: ProductRow) => {
    setLines((prev) => [
      ...prev,
      {
        key: String(Date.now()),
        productId: prod.id,
        quoteItemId: null,
        description: prod.name,
        unit: prod.unit,
        quantity: '1',
        unitPriceText: (prod.salePriceMinor / 10 ** currencyDecimals).toFixed(currencyDecimals),
        taxAffectation: (prod.taxAffectation as TaxAffectation) || 'GRAVADO',
      },
    ]);
  };

  const fiscalCheckError = useMemo(() => {
    if (!profile) return null;
    try {
      validateReceiptFiscalRules({
        documentType: docType,
        totalAmountMinor: financials.totalFinalMinor,
        boletaIdThresholdMinor: profile.boletaIdThresholdMinor,
        countryCode: profile.countryCode,
        clientDocumentType: clientDocType,
        clientDocumentNumber: clientDocNumber,
        clientName,
        quoteId: selectedQuoteId || null,
        quoteTotalFinalMinor: selectedQuote?.quote.totalFinalMinor ?? null,
        previouslyInvoicedNetMinor: previouslyInvoiced,
      });
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : 'Validación fiscal pendiente.';
    }
  }, [
    profile,
    docType,
    financials.totalFinalMinor,
    clientDocType,
    clientDocNumber,
    clientName,
    selectedQuoteId,
    selectedQuote,
    previouslyInvoiced,
  ]);

  const handleEmit = async () => {
    if (!user) return;
    setErrorMsg(null);
    if (!seriesId) {
      setErrorMsg(`No hay una serie activa configurada para ${docType}.`);
      return;
    }
    if (paymentCondition === 'CONTADO') {
      for (const p of payments) {
        const acc = activeAccounts.find((a) => a.id === p.financialAccountId);
        if (acc?.requiresCashSession && !activeSessionsByAccount[acc.id]) {
          setErrorMsg(`Abre turno de caja en ${acc.name} antes de cobrar en efectivo.`);
          return;
        }
      }
    }

    setBusy(true);
    try {
      const receiptId = await emitReceiptOffline(user.companyId, user.id, {
        documentSeriesId: seriesId,
        documentType: docType,
        quoteId: selectedQuoteId || null,
        scheduleId: params.scheduleId || null,
        clientId,
        clientDocumentType: clientDocType,
        clientDocumentNumber: clientDocNumber || null,
        clientName,
        clientAddress: clientAddress || null,
        paymentCondition,
        dueDateUtc: paymentCondition === 'CREDITO' ? new Date(`${dueDateText}T23:59:59.000Z`).toISOString() : null,
        currencyIso,
        taxMode,
        taxRateBps,
        items: lines.map((l) => ({
          productId: l.productId,
          quoteItemId: l.quoteItemId,
          description: l.description,
          unit: l.unit,
          quantity: Number(l.quantity) || 0,
          unitPriceMinor: parseDecimalToMinor(l.unitPriceText || '0', currencyDecimals),
          discountType: 'NONE',
          discountBps: 0,
          discountFixedMinor: 0,
          taxAffectation: l.taxAffectation,
        })),
        payments:
          paymentCondition === 'CONTADO'
            ? payments.map((p) => ({
                financialAccountId: p.financialAccountId,
                cashSessionId: activeSessionsByAccount[p.financialAccountId]?.id ?? null,
                paymentMethod: p.paymentMethod,
                amountMinor: parseDecimalToMinor(p.amountText || '0', currencyDecimals),
                tenderedAmountMinor: parseDecimalToMinor(p.tenderedText || p.amountText || '0', currencyDecimals),
                referenceNumber: p.referenceNumber || null,
              }))
            : [],
      });

      await refreshCounts();
      await refreshCashState(user.companyId);
      if (isOnline) void syncNow();
      router.replace(`/(tabs)/billing/${receiptId}`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'No se pudo emitir el comprobante.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ContenedorPagina>
      <EncabezadoPagina
        etiqueta="Nuevo Comprobante"
        titulo="Emitir comprobante"
        subtitulo="Emisión unificada con validación tributaria SUNAT y actualización instantánea de caja"
      />

      <View className="flex-col lg:flex-row gap-6">
        <View className="flex-1 lg:flex-[1.3] gap-5">
          <TarjetaSeccion titulo="1. Tipo de comprobante y serie" icono="receipt">
            <View className="gap-4">
              <View className="flex-row flex-wrap gap-2">
                {EMITTABLE_TYPES.map((t) => (
                  <Chip key={t.value} selected={docType === t.value} onPress={() => setDocType(t.value)}>
                    {t.label}
                  </Chip>
                ))}
              </View>
              <View className="flex-row flex-wrap gap-2">
                {seriesList
                  .filter((s) => s.documentType === docType)
                  .map((s) => (
                    <Chip key={s.id} selected={s.id === seriesId} onPress={() => setSeriesId(s.id)}>
                      Serie {s.seriesCode}
                    </Chip>
                  ))}
              </View>
              <View className="gap-2">
                <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Vincular a presupuesto (opcional)
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  <Chip selected={selectedQuoteId === ''} onPress={() => setSelectedQuoteId('')}>
                    Venta directa
                  </Chip>
                  {quotesList.slice(0, 10).map((q) => (
                    <Chip key={q.id} selected={selectedQuoteId === q.id} onPress={() => setSelectedQuoteId(q.id)}>
                      {q.quoteNumber ?? q.localCode} · {q.projectName}
                    </Chip>
                  ))}
                </ScrollView>
              </View>
            </View>
          </TarjetaSeccion>

          <TarjetaSeccion titulo="2. Datos del cliente" icono="users">
            <View className="gap-3.5">
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {clientsList.slice(0, 12).map((cli) => (
                  <Chip key={cli.id} selected={clientId === cli.id} onPress={() => applyClient(cli)}>
                    {cli.name}
                  </Chip>
                ))}
              </ScrollView>
              <View className="flex-row flex-wrap gap-2">
                {(['SIN_DOCUMENTO', 'DNI', 'RUC'] as const).map((dt) => (
                  <Chip key={dt} selected={clientDocType === dt} onPress={() => setClientDocType(dt)}>
                    {dt}
                  </Chip>
                ))}
              </View>
              {clientDocType !== 'SIN_DOCUMENTO' ? (
                <TextInput
                  mode="outlined"
                  label={clientDocType === 'RUC' ? 'Número de RUC (11 dígitos)' : 'Número de DNI (8 dígitos)'}
                  keyboardType="number-pad"
                  value={clientDocNumber}
                  onChangeText={setClientDocNumber}
                />
              ) : null}
              <TextInput mode="outlined" label="Nombre o razón social" value={clientName} onChangeText={setClientName} />
              <TextInput mode="outlined" label="Dirección (opcional)" value={clientAddress} onChangeText={setClientAddress} />
            </View>
          </TarjetaSeccion>

          <TarjetaSeccion titulo="3. Conceptos a facturar" icono="layers">
            <View className="gap-3.5">
              {productsList.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {productsList.slice(0, 8).map((p) => (
                    <Chip key={p.id} onPress={() => addProductLine(p)}>
                      + {p.name}
                    </Chip>
                  ))}
                </ScrollView>
              ) : null}

              {lines.map((line, index) => (
                <View key={line.key} className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 gap-2.5">
                  <TextInput
                    mode="outlined"
                    dense
                    label={`Concepto ${index + 1}`}
                    value={line.description}
                    onChangeText={(v) =>
                      setLines((prev) => prev.map((l) => (l.key === line.key ? { ...l, description: v } : l)))
                    }
                  />
                  <View className="flex-row gap-2.5">
                    <TextInput
                      mode="outlined"
                      dense
                      label="Cant."
                      keyboardType="decimal-pad"
                      style={{ flex: 1, backgroundColor: '#FFFFFF' }}
                      value={line.quantity}
                      onChangeText={(v) =>
                        setLines((prev) => prev.map((l) => (l.key === line.key ? { ...l, quantity: v } : l)))
                      }
                    />
                    <TextInput
                      mode="outlined"
                      dense
                      label={`P. Unit (${currencyIso})`}
                      keyboardType="decimal-pad"
                      style={{ flex: 1, backgroundColor: '#FFFFFF' }}
                      value={line.unitPriceText}
                      onChangeText={(v) =>
                        setLines((prev) => prev.map((l) => (l.key === line.key ? { ...l, unitPriceText: v } : l)))
                      }
                    />
                  </View>
                </View>
              ))}

              <Button
                mode="outlined"
                icon="plus"
                onPress={() =>
                  setLines((prev) => [
                    ...prev,
                    {
                      key: String(Date.now()),
                      productId: null,
                      quoteItemId: null,
                      description: 'Concepto adicional',
                      unit: 'und',
                      quantity: '1',
                      unitPriceText: '0',
                      taxAffectation: 'GRAVADO',
                    },
                  ])
                }
                style={{ borderRadius: 10 }}>
                Agregar línea manual
              </Button>
            </View>
          </TarjetaSeccion>
        </View>

        <View className="flex-1 lg:flex-[0.95] gap-5">
          <TarjetaSeccion titulo="4. Condición y pagos" icono="credit-card">
            <View className="gap-4">
              <SegmentedButtons
                value={paymentCondition}
                onValueChange={(v) => setPaymentCondition(v as 'CONTADO' | 'CREDITO')}
                buttons={[
                  { value: 'CONTADO', label: 'Contado' },
                  { value: 'CREDITO', label: 'Crédito' },
                ]}
              />
              {paymentCondition === 'CREDITO' ? (
                <TextInput
                  mode="outlined"
                  label="Fecha de vencimiento (YYYY-MM-DD)"
                  value={dueDateText}
                  onChangeText={setDueDateText}
                />
              ) : (
                <View className="gap-3">
                  <Button mode="outlined" onPress={fillFullPayment} style={{ borderRadius: 10 }}>
                    Completar total en el primer pago
                  </Button>
                  {payments.map((pay, idx) => {
                    const amountMinor = parseDecimalToMinor(pay.amountText || '0', currencyDecimals);
                    const tenderedMinor = parseDecimalToMinor(pay.tenderedText || pay.amountText || '0', currencyDecimals);
                    const changeMinor = pay.paymentMethod === 'EFECTIVO' ? Math.max(0, tenderedMinor - amountMinor) : 0;
                    return (
                      <View key={pay.key} className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 gap-2.5">
                        <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Pago {idx + 1}
                        </Text>
                        <View className="flex-row flex-wrap gap-1.5">
                          {activeAccounts
                            .filter((a) => a.currencyIso === currencyIso)
                            .map((a) => (
                              <Chip
                                key={a.id}
                                selected={pay.financialAccountId === a.id}
                                onPress={() =>
                                  setPayments((prev) =>
                                    prev.map((p) => (p.key === pay.key ? { ...p, financialAccountId: a.id } : p))
                                  )
                                }>
                                {a.name}
                              </Chip>
                            ))}
                        </View>
                        <View className="flex-row flex-wrap gap-1.5">
                          {(['EFECTIVO', 'TRANSFERENCIA', 'YAPE_PLIN', 'TARJETA'] as const).map((pm) => (
                            <Chip
                              key={pm}
                              selected={pay.paymentMethod === pm}
                              onPress={() =>
                                setPayments((prev) =>
                                  prev.map((p) => (p.key === pay.key ? { ...p, paymentMethod: pm } : p))
                                )
                              }>
                              {pm}
                            </Chip>
                          ))}
                        </View>
                        <View className="flex-row gap-2.5">
                          <TextInput
                            mode="outlined"
                            dense
                            label="Monto aplicado"
                            keyboardType="decimal-pad"
                            style={{ flex: 1, backgroundColor: '#FFFFFF' }}
                            value={pay.amountText}
                            onChangeText={(v) =>
                              setPayments((prev) => prev.map((p) => (p.key === pay.key ? { ...p, amountText: v } : p)))
                            }
                          />
                          {pay.paymentMethod === 'EFECTIVO' ? (
                            <TextInput
                              mode="outlined"
                              dense
                              label="Recibido"
                              keyboardType="decimal-pad"
                              style={{ flex: 1, backgroundColor: '#FFFFFF' }}
                              value={pay.tenderedText}
                              onChangeText={(v) =>
                                setPayments((prev) =>
                                  prev.map((p) => (p.key === pay.key ? { ...p, tenderedText: v } : p))
                                )
                              }
                            />
                          ) : null}
                        </View>
                        {changeMinor > 0 ? (
                          <Text className="text-xs font-bold text-emerald-700">
                            Vuelto a entregar: {formatMoneyMinor(changeMinor, currencyIso)}
                          </Text>
                        ) : null}
                      </View>
                    );
                  })}
                  <Button
                    mode="text"
                    onPress={() => {
                      if (!activeAccounts[0]) return;
                      setPayments((prev) => [
                        ...prev,
                        {
                          key: String(Date.now()),
                          financialAccountId: activeAccounts[0]!.id,
                          paymentMethod: 'TRANSFERENCIA',
                          amountText: '0',
                          tenderedText: '0',
                          referenceNumber: '',
                        },
                      ]);
                    }}>
                    Agregar segundo método de pago (pago mixto)
                  </Button>
                </View>
              )}
            </View>
          </TarjetaSeccion>

          <TarjetaSeccion titulo="Resumen tributario" icono="shield-check">
            <View className="gap-3">
              <View className="rounded-xl bg-slate-50 border border-slate-200 p-4 gap-2">
                <View className="flex-row justify-between">
                  <Text className="text-xs text-slate-500">Operación gravada / base</Text>
                  <Text className="text-xs font-semibold text-slate-800">
                    {formatMoneyMinor(financials.taxableBaseMinor, currencyIso)}
                  </Text>
                </View>
                <View className="flex-row justify-between">
                  <Text className="text-xs text-slate-500">Impuesto (IGV)</Text>
                  <Text className="text-xs font-semibold text-slate-800">
                    {formatMoneyMinor(financials.taxAmountMinor, currencyIso)}
                  </Text>
                </View>
                <View className="border-t border-slate-200 pt-2 mt-1 flex-row justify-between items-center">
                  <Text className="text-sm font-bold text-slate-900">Total comprobante</Text>
                  <Text className="text-2xl font-bold text-blue-800">
                    {formatMoneyMinor(financials.totalFinalMinor, currencyIso)}
                  </Text>
                </View>
              </View>

              {fiscalCheckError ? (
                <View className="rounded-xl bg-red-50 border border-red-200 p-3">
                  <Text className="text-xs font-semibold text-red-700">{fiscalCheckError}</Text>
                </View>
              ) : null}
              {errorMsg ? (
                <View className="rounded-xl bg-red-50 border border-red-200 p-3">
                  <Text className="text-xs font-semibold text-red-700">{errorMsg}</Text>
                </View>
              ) : null}

              <Button
                mode="contained"
                loading={busy}
                disabled={Boolean(fiscalCheckError)}
                onPress={() => void handleEmit()}
                contentStyle={{ paddingVertical: 4 }}
                style={{ borderRadius: 10 }}>
                Emitir comprobante
              </Button>
            </View>
          </TarjetaSeccion>
        </View>
      </View>
    </ContenedorPagina>
  );
}
