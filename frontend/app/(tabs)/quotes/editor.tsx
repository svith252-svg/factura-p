import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import {
  ActivityIndicator,
  Button,
  Checkbox,
  Chip,
  Dialog,
  HelperText,
  IconButton,
  Portal,
  SegmentedButtons,
  Switch,
  TextInput,
} from 'react-native-paper';
import { uuidv7 } from 'uuidv7';

import { ContenedorPagina } from '@/componentes/diseno/ContenedorPagina';
import { TarjetaSeccion } from '@/componentes/diseno/TarjetaSeccion';
import { FormModal } from '@/components/ui/FormModal';
import { listProducts, type ProductRow } from '@/database/repositories/catalogRepository';
import { listClients, type ClientRow } from '@/database/repositories/clientsRepository';
import { getFullQuote, saveOrEmitQuoteOffline } from '@/database/repositories/quotesRepository';
import {
  getBusinessProfile,
  listCommercialConditions,
} from '@/database/repositories/settingsRepository';
import {
  getFullTemplate,
  listTemplates,
  type ServiceTemplateRow,
} from '@/database/repositories/templatesRepository';
import { CURRENCY_CATALOG, formatMinorToInput, formatMoneyMinor, parseMajorToMinor } from '@/domain/currency';
import { TAX_MODES, type TaxMode } from '@/domain/schemas/masters';
import { exportQuoteA4Pdf } from '@/services/pdf/pdfExporter';
import { useAuthStore } from '@/store/useAuthStore';
import { useQuoteEditorStore, type EditorQuoteItem } from '@/store/useQuoteEditorStore';
import { useSyncStore } from '@/store/useSyncStore';
import { PALETA } from '@/tema/paleta';

const STEP_TITLES = [
  'Cliente y Proyecto',
  'Plantilla y Medidas',
  'Conceptos y Materiales',
  'Precios e Impuestos',
  'Plan de Pagos',
  'Vista Previa y Emisión',
];

export default function QuoteEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const isOnline = useSyncStore((s) => s.isOnline);
  const refreshCounts = useSyncStore((s) => s.refreshCounts);
  const syncNow = useSyncStore((s) => s.syncNow);

  const store = useQuoteEditorStore();
  const [step, setStep] = useState(0);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [templates, setTemplates] = useState<ServiceTemplateRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [excludeTarget, setExcludeTarget] = useState<EditorQuoteItem | null>(null);
  const [excludeReason, setExcludeReason] = useState('');
  const [subTarget, setSubTarget] = useState<EditorQuoteItem | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<ProductRow | null>(null);
  const [manualModal, setManualModal] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualUnit, setManualUnit] = useState('und');
  const [manualQty, setManualQty] = useState('1');
  const [manualPrice, setManualPrice] = useState('0.00');
  const [manualType, setManualType] = useState<'MATERIAL' | 'MANO_DE_OBRA' | 'TRANSPORTE'>('MATERIAL');

  useEffect(() => {
    let active = true;
    (async () => {
      if (!user) return;
      try {
        const [cliList, tplList, prodList, profile, condList] = await Promise.all([
          listClients(user.companyId),
          listTemplates(user.companyId),
          listProducts(user.companyId),
          getBusinessProfile(user.companyId),
          listCommercialConditions(user.companyId),
        ]);
        if (!active) return;
        setClients(cliList);
        setTemplates(tplList);
        setProducts(prodList);

        if (id) {
          const full = await getFullQuote(id);
          if (full) {
            store.loadFromQuote(full);
          }
        } else {
          store.initNew({
            currencyIso: profile?.currencyIso ?? 'PEN',
            taxMode: (profile?.taxMode as TaxMode) ?? 'IMPUESTO_ANADIDO',
            taxRateBps: profile?.taxRateBps ?? 1800,
            conditions: condList
              .filter((c) => c.isDefault && c.isActive)
              .map((c) => ({ id: uuidv7(), title: c.title, body: c.body, displayOrder: c.displayOrder })),
          });
          if (cliList[0]) {
            store.setHeader({ clientId: cliList[0].id });
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, user?.companyId]);

  const handlePersist = async (emitNow: boolean) => {
    if (!user) return;
    setError(null);
    if (!store.clientId) {
      setError('Selecciona un cliente en el paso 1.');
      setStep(0);
      return;
    }
    if (!store.projectName.trim()) {
      setError('Ingresa el nombre del proyecto en el paso 1.');
      setStep(0);
      return;
    }
    if (emitNow && store.items.every((i) => !i.isIncluded)) {
      setError('Incluye al menos un concepto antes de emitir el presupuesto.');
      setStep(2);
      return;
    }

    setSaving(true);
    try {
      const existing = id ? (await getFullQuote(id))?.quote : undefined;
      const savedId = await saveOrEmitQuoteOffline(user.companyId, user.id, store.toDraftInput(), {
        emitNow,
        existing,
      });
      await refreshCounts();
      if (isOnline) void syncNow();
      router.replace(`/(tabs)/quotes/${savedId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el presupuesto.');
    } finally {
      setSaving(false);
    }
  };

  const applySplitSchedule = (firstPercent: number) => {
    const total = store.totals.totalFinalMinor;
    const firstAmount = Math.round((total * firstPercent) / 100);
    const secondAmount = total - firstAmount;
    const baseDate = new Date(store.issuedAtUtc);
    const secondDate = new Date(baseDate.getTime() + 15 * 86_400_000);
    store.setPaymentSchedules([
      {
        id: uuidv7(),
        installmentNumber: 1,
        title: `Adelanto ${firstPercent}%`,
        percentageBps: firstPercent * 100,
        dueAmountMinor: firstAmount,
        dueDateUtc: baseDate.toISOString(),
      },
      {
        id: uuidv7(),
        installmentNumber: 2,
        title: `Entrega ${100 - firstPercent}%`,
        percentageBps: (100 - firstPercent) * 100,
        dueAmountMinor: secondAmount,
        dueDateUtc: secondDate.toISOString(),
      },
    ]);
  };

  if (loading) {
    return (
      <View className="flex-1 bg-slate-100 items-center justify-center gap-3">
        <ActivityIndicator size="large" color={PALETA.primario} />
        <Text className="text-sm text-slate-500">Preparando editor...</Text>
      </View>
    );
  }

  const selectedClient = clients.find((c) => c.id === store.clientId);

  return (
    <View className="flex-1 bg-slate-100">
      <View className="bg-white border-b border-slate-200 px-4 md:px-6 py-3">
        <View className="max-w-7xl w-full mx-auto gap-3">
          <View className="flex-row items-center justify-between gap-4">
            <View className="flex-1">
              <Text className="text-xs font-semibold uppercase tracking-wider text-blue-700">
                Paso {step + 1} de {STEP_TITLES.length}
              </Text>
              <Text className="text-base font-bold text-slate-900">{STEP_TITLES[step]}</Text>
            </View>
            <View className="items-end">
              <Text className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Total estimado</Text>
              <Text className="text-lg font-bold text-blue-800">
                {formatMoneyMinor(store.totals.totalFinalMinor, store.currencyIso)}
              </Text>
            </View>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {STEP_TITLES.map((tituloPaso, indice) => {
              const esActual = indice === step;
              const completado = indice < step;
              return (
                <Pressable
                  key={tituloPaso}
                  onPress={() => setStep(indice)}
                  className={`flex-row items-center gap-2 rounded-xl border px-3 py-1.5 ${
                    esActual
                      ? 'bg-blue-700 border-blue-700'
                      : completado
                        ? 'bg-emerald-50 border-emerald-200'
                        : 'bg-slate-50 border-slate-200'
                  }`}>
                  <View
                    className={`w-5 h-5 rounded-full items-center justify-center ${
                      esActual ? 'bg-white/20' : completado ? 'bg-emerald-600' : 'bg-slate-200'
                    }`}>
                    <Text
                      className={`text-[11px] font-bold ${
                        esActual || completado ? 'text-white' : 'text-slate-600'
                      }`}>
                      {indice + 1}
                    </Text>
                  </View>
                  <Text
                    className={`text-xs font-semibold ${
                      esActual ? 'text-white' : completado ? 'text-emerald-800' : 'text-slate-600'
                    }`}>
                    {tituloPaso}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>

      {error ? (
        <View className="bg-red-50 border-b border-red-200 px-4 py-2.5">
          <View className="max-w-7xl w-full mx-auto">
            <Text className="text-xs font-semibold text-red-700">{error}</Text>
          </View>
        </View>
      ) : null}

      <ContenedorPagina sinPaddingInferior classNameContenido="pb-6">
        {step === 0 ? (
          <TarjetaSeccion titulo="Datos generales del cliente y obra" icono="building">
            <View className="gap-4">
              <View className="gap-2">
                <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">Cliente</Text>
                <View className="flex-row flex-wrap gap-2">
                  {clients.map((c) => (
                    <Chip
                      key={c.id}
                      selected={store.clientId === c.id}
                      onPress={() => store.setHeader({ clientId: c.id })}>
                      {c.name}
                    </Chip>
                  ))}
                </View>
                {clients.length === 0 ? (
                  <HelperText type="error">Crea primero un cliente en Más &gt; Clientes.</HelperText>
                ) : null}
              </View>

              <View className="flex-col md:flex-row gap-3">
                <View className="flex-1">
                  <TextInput
                    label="Nombre del proyecto u obra"
                    mode="outlined"
                    value={store.projectName}
                    onChangeText={(txt) => store.setHeader({ projectName: txt })}
                  />
                </View>
                <View className="md:w-44">
                  <TextInput
                    label="Días de vigencia"
                    mode="outlined"
                    keyboardType="numeric"
                    value={String(store.validityDays)}
                    onChangeText={(txt) =>
                      store.setHeader({ validityDays: Math.max(1, Number.parseInt(txt, 10) || 15) })
                    }
                  />
                </View>
              </View>

              <TextInput
                label="Dirección de la obra"
                mode="outlined"
                value={store.projectAddress}
                onChangeText={(txt) => store.setHeader({ projectAddress: txt })}
              />

              <View className="gap-2">
                <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Moneda del presupuesto
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {Object.values(CURRENCY_CATALOG).map((c) => (
                    <Chip
                      key={c.iso}
                      selected={store.currencyIso === c.iso}
                      onPress={() => store.setHeader({ currencyIso: c.iso })}>
                      {c.iso} ({c.symbol})
                    </Chip>
                  ))}
                </View>
              </View>
            </View>
          </TarjetaSeccion>
        ) : null}

        {step === 1 ? (
          <TarjetaSeccion titulo="Plantilla técnica y variables paramétricas" icono="layers">
            <View className="gap-4">
              <View className="gap-2">
                <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Plantilla base (opcional)
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  <Chip selected={!store.templateId} onPress={() => store.setHeader({})}>
                    Presupuesto libre
                  </Chip>
                  {templates.map((t) => (
                    <Chip
                      key={t.id}
                      selected={store.templateId === t.id}
                      onPress={async () => {
                        const full = await getFullTemplate(t.id);
                        if (full) store.applyTemplate(full);
                      }}>
                      {t.name}
                    </Chip>
                  ))}
                </View>
              </View>

              <View className="border-t border-slate-100 pt-4 gap-3">
                <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Medidas y variables de obra
                </Text>
                {store.dimensions.length === 0 ? (
                  <View className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                    <Text className="text-sm text-slate-500">
                      Sin variables paramétricas. Puedes agregar conceptos manuales en el siguiente paso.
                    </Text>
                  </View>
                ) : (
                  <View className="gap-2.5">
                    {store.dimensions.map((d) => (
                      <View
                        key={d.id}
                        className="flex-row items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
                        <View className="flex-1">
                          <Text className="text-sm font-semibold text-slate-900">
                            {d.label} ({d.unit})
                          </Text>
                          {d.isDerived ? (
                            <Text className="text-xs text-slate-500">Fórmula: {d.formula}</Text>
                          ) : null}
                        </View>
                        {d.isDerived ? (
                          <View className="flex-row items-center gap-1.5">
                            <Text className="text-xs text-slate-500">Manual</Text>
                            <Switch
                              value={d.isManualOverride}
                              onValueChange={(v) => store.updateDimensionValue(d.key, d.value, v)}
                            />
                          </View>
                        ) : null}
                        <TextInput
                          mode="outlined"
                          dense
                          style={{ width: 96, backgroundColor: '#FFFFFF' }}
                          keyboardType="decimal-pad"
                          editable={!d.isDerived || d.isManualOverride}
                          value={String(d.value)}
                          onChangeText={(txt) => {
                            const val = Number.parseFloat(txt.replace(',', '.'));
                            if (Number.isFinite(val)) store.updateDimensionValue(d.key, val);
                          }}
                        />
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </View>
          </TarjetaSeccion>
        ) : null}

        {step === 2 ? (
          <View className="gap-4">
            <View className="flex-row items-center justify-between">
              <Text className="text-sm font-semibold text-slate-700">
                Partidas y conceptos ({store.items.length})
              </Text>
              <Button mode="contained-tonal" icon="plus" onPress={() => setManualModal(true)}>
                Agregar concepto manual
              </Button>
            </View>

            {store.items.length === 0 ? (
              <TarjetaSeccion>
                <Text className="text-sm text-slate-500">
                  Agrega un concepto manual o elige una plantilla en el paso anterior.
                </Text>
              </TarjetaSeccion>
            ) : (
              store.items.map((item) => (
                <View
                  key={item.id}
                  className={`bg-white rounded-2xl border border-slate-200 p-4 shadow-sm gap-3 ${
                    !item.isIncluded ? 'opacity-60' : ''
                  }`}>
                  <View className="flex-row items-center gap-2">
                    <Checkbox
                      status={item.isIncluded ? 'checked' : 'unchecked'}
                      onPress={() => {
                        if (item.isIncluded && item.inclusionRule === 'OBLIGATORIO') {
                          setExcludeTarget(item);
                          setExcludeReason('');
                        } else {
                          store.toggleItemIncluded(item.id, !item.isIncluded);
                        }
                      }}
                    />
                    <View className="flex-1">
                      <Text className="text-sm font-bold text-slate-900">{item.name}</Text>
                      <Text className="text-xs text-slate-500">
                        {item.conceptType} · {item.inclusionRule} · {item.unit}
                        {item.isQuantityManual ? ' · Manual' : ''}
                        {!item.isIncluded ? ' · Excluido' : ''}
                      </Text>
                    </View>
                    <IconButton
                      icon="sync"
                      size={18}
                      accessibilityLabel={`Sustituir producto en ${item.name}`}
                      onPress={() => {
                        setSubTarget(item);
                        setSelectedProduct(products[0] ?? null);
                      }}
                    />
                  </View>

                  {item.isIncluded ? (
                    <View className="flex-row items-center justify-between gap-4 pl-2">
                      <View className="w-44">
                        <TextInput
                          label={`Cant. base (${item.unit})`}
                          mode="outlined"
                          dense
                          keyboardType="decimal-pad"
                          value={String(item.baseQuantity)}
                          onChangeText={(txt) => {
                            const val = Number.parseFloat(txt.replace(',', '.'));
                            if (Number.isFinite(val)) store.updateItemQuantityManual(item.id, val);
                          }}
                        />
                      </View>
                      <Text className="text-base font-bold text-blue-800">
                        {formatMoneyMinor(
                          store.totals.lines.find((l) => l.id === item.id)?.lineNetMinor ?? 0,
                          store.currencyIso
                        )}
                      </Text>
                    </View>
                  ) : null}

                  {item.hasPendingRecalcWarning && item.suggestedQuantity !== null ? (
                    <View className="rounded-xl bg-amber-50 border border-amber-200 p-3 gap-2">
                      <Text className="text-xs font-medium text-amber-900">
                        Recálculo pendiente: la fórmula sugiere {item.suggestedQuantity} {item.unit}.
                      </Text>
                      <View className="flex-row flex-wrap gap-2">
                        <Button compact onPress={() => store.resolveRecalcWarning(item.id, 'keep_manual')}>
                          Conservar manual
                        </Button>
                        <Button
                          compact
                          mode="contained-tonal"
                          onPress={() => store.resolveRecalcWarning(item.id, 'apply_suggested')}>
                          Aplicar recalculado
                        </Button>
                      </View>
                    </View>
                  ) : null}
                </View>
              ))
            )}
          </View>
        ) : null}

        {step === 3 ? (
          <View className="gap-4">
            {store.items
              .filter((i) => i.isIncluded)
              .map((item) => (
                <TarjetaSeccion key={item.id}>
                  <View className="gap-3">
                    <Text className="text-sm font-bold text-slate-900">{item.name}</Text>
                    <View className="flex-col md:flex-row gap-3">
                      <View className="flex-1">
                        <TextInput
                          label={`Precio unit. (${store.currencyIso})`}
                          mode="outlined"
                          dense
                          keyboardType="decimal-pad"
                          defaultValue={formatMinorToInput(item.appliedUnitPriceMinor, store.currencyIso)}
                          onEndEditing={(e) => {
                            const minor = parseMajorToMinor(e.nativeEvent.text, store.currencyIso);
                            if (minor !== null) store.updateItemPricing(item.id, { appliedUnitPriceMinor: minor });
                          }}
                        />
                      </View>
                      <View className="md:w-44">
                        <TextInput
                          label="Descuento (%)"
                          mode="outlined"
                          dense
                          keyboardType="decimal-pad"
                          defaultValue={String(item.lineDiscountBps / 100)}
                          onEndEditing={(e) => {
                            const pct = Number.parseFloat(e.nativeEvent.text.replace(',', '.'));
                            const bps = Number.isFinite(pct) ? Math.round(Math.max(0, Math.min(100, pct)) * 100) : 0;
                            store.updateItemPricing(item.id, {
                              lineDiscountType: bps > 0 ? 'PERCENT' : 'NONE',
                              lineDiscountBps: bps,
                            });
                          }}
                        />
                      </View>
                    </View>
                  </View>
                </TarjetaSeccion>
              ))}

            <TarjetaSeccion titulo="Descuento global e impuestos" icono="sliders">
              <View className="gap-4">
                <TextInput
                  label="Descuento global (%)"
                  mode="outlined"
                  keyboardType="decimal-pad"
                  value={String(store.globalDiscountBps / 100)}
                  onChangeText={(txt) => {
                    const pct = Number.parseFloat(txt.replace(',', '.'));
                    const bps = Number.isFinite(pct) ? Math.round(Math.max(0, Math.min(100, pct)) * 100) : 0;
                    store.setHeader({
                      globalDiscountType: bps > 0 ? 'PERCENT' : 'NONE',
                      globalDiscountBps: bps,
                    });
                  }}
                />
                <View className="gap-2">
                  <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Tratamiento fiscal
                  </Text>
                  <SegmentedButtons
                    value={store.taxMode}
                    onValueChange={(v) => store.setHeader({ taxMode: v as TaxMode })}
                    buttons={TAX_MODES.map((m) => ({
                      value: m,
                      label: m === 'SIN_IMPUESTO' ? 'Sin imp.' : m === 'IMPUESTO_ANADIDO' ? 'Añadido' : 'Incluido',
                    }))}
                  />
                </View>
                <View className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex-row flex-wrap justify-between gap-3">
                  <Text className="text-xs text-slate-600">
                    Base gravada:{' '}
                    <Text className="font-bold text-slate-900">
                      {formatMoneyMinor(store.totals.taxableBaseMinor, store.currencyIso)}
                    </Text>
                  </Text>
                  <Text className="text-xs text-slate-600">
                    Impuesto:{' '}
                    <Text className="font-bold text-slate-900">
                      {formatMoneyMinor(store.totals.taxAmountMinor, store.currencyIso)}
                    </Text>
                  </Text>
                  <Text className="text-xs text-slate-600">
                    Total:{' '}
                    <Text className="font-bold text-blue-800">
                      {formatMoneyMinor(store.totals.totalFinalMinor, store.currencyIso)}
                    </Text>
                  </Text>
                </View>
              </View>
            </TarjetaSeccion>
          </View>
        ) : null}

        {step === 4 ? (
          <TarjetaSeccion titulo="Plan de pagos y condiciones comerciales" icono="credit-card">
            <View className="gap-4">
              <View className="gap-2">
                <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Plan de pagos sugerido
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  <Button mode="outlined" compact onPress={() => applySplitSchedule(60)}>
                    60% adelanto / 40% entrega
                  </Button>
                  <Button mode="outlined" compact onPress={() => applySplitSchedule(50)}>
                    50% / 50%
                  </Button>
                  <Button mode="text" compact onPress={() => store.setPaymentSchedules([])}>
                    Sin cuotas
                  </Button>
                </View>
              </View>

              {store.paymentSchedules.length > 0 ? (
                <View className="gap-2">
                  {store.paymentSchedules.map((p) => (
                    <View
                      key={p.id}
                      className="flex-row items-center justify-between rounded-xl bg-slate-50 border border-slate-200 px-4 py-2.5">
                      <Text className="text-sm font-medium text-slate-700">
                        {p.installmentNumber}. {p.title}
                      </Text>
                      <Text className="text-sm font-bold text-slate-900">
                        {formatMoneyMinor(p.dueAmountMinor, store.currencyIso)}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}

              <View className="border-t border-slate-100 pt-4 gap-2">
                <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Condiciones comerciales ({store.conditions.length})
                </Text>
                {store.conditions.map((c) => (
                  <Text key={c.id} className="text-xs text-slate-600 leading-5">
                    • {c.title}: {c.body}
                  </Text>
                ))}
              </View>

              <TextInput
                label="Notas adicionales"
                mode="outlined"
                multiline
                numberOfLines={3}
                value={store.notes}
                onChangeText={(txt) => store.setHeader({ notes: txt })}
              />
            </View>
          </TarjetaSeccion>
        ) : null}

        {step === 5 ? (
          <TarjetaSeccion
            titulo={store.projectName || 'Presupuesto sin nombre'}
            subtitulo={`Cliente: ${selectedClient?.name ?? 'N/D'}`}
            icono="check-circle">
            <View className="gap-4">
              {store.isDemo ? (
                <View className="rounded-xl bg-amber-50 border border-amber-200 p-3.5">
                  <Text className="text-xs font-medium text-amber-900">
                    Total calculado real: S/ 13,407.00 — Diferencia de +S/ 200.00 respecto al total de referencia del
                    documento (S/ 13,207.00) correspondiente al transporte.
                  </Text>
                </View>
              ) : null}

              <View className="gap-2">
                {store.items
                  .filter((i) => i.isIncluded)
                  .map((i) => {
                    const lineOut = store.totals.lines.find((l) => l.id === i.id);
                    return (
                      <View
                        key={i.id}
                        className="flex-row items-center justify-between gap-3 py-2 border-b border-slate-100">
                        <Text className="text-sm text-slate-700 flex-1">
                          {i.name} ({lineOut?.finalQuantity ?? i.baseQuantity} {i.unit})
                        </Text>
                        <Text className="text-sm font-bold text-slate-900">
                          {formatMoneyMinor(lineOut?.lineNetMinor ?? 0, store.currencyIso)}
                        </Text>
                      </View>
                    );
                  })}
              </View>

              <View className="rounded-xl bg-slate-50 border border-slate-200 p-4 gap-2">
                <View className="flex-row justify-between">
                  <Text className="text-xs text-slate-500">Subtotal elegible</Text>
                  <Text className="text-xs font-semibold text-slate-800">
                    {formatMoneyMinor(store.totals.eligibleSubtotalMinor, store.currencyIso)}
                  </Text>
                </View>
                <View className="flex-row justify-between">
                  <Text className="text-xs text-slate-500">Gastos adicionales</Text>
                  <Text className="text-xs font-semibold text-slate-800">
                    {formatMoneyMinor(store.totals.nonEligibleChargesMinor, store.currencyIso)}
                  </Text>
                </View>
                <View className="flex-row justify-between">
                  <Text className="text-xs text-slate-500">Descuento global</Text>
                  <Text className="text-xs font-semibold text-slate-800">
                    -{formatMoneyMinor(store.totals.globalDiscountMinor, store.currencyIso)}
                  </Text>
                </View>
                <View className="flex-row justify-between">
                  <Text className="text-xs text-slate-500">Impuesto</Text>
                  <Text className="text-xs font-semibold text-slate-800">
                    {formatMoneyMinor(store.totals.taxAmountMinor, store.currencyIso)}
                  </Text>
                </View>
                <View className="border-t border-slate-200 pt-2 mt-1 flex-row justify-between items-center">
                  <Text className="text-sm font-bold text-slate-900">Total final</Text>
                  <Text className="text-xl font-bold text-blue-800">
                    {formatMoneyMinor(store.totals.totalFinalMinor, store.currencyIso)}
                  </Text>
                </View>
              </View>
            </View>
          </TarjetaSeccion>
        ) : null}
      </ContenedorPagina>

      <View className="bg-white border-t border-slate-200 px-4 md:px-6 py-3">
        <View className="max-w-7xl w-full mx-auto flex-row items-center justify-between gap-2 flex-wrap">
          <Button
            mode="outlined"
            disabled={step === 0 || saving}
            onPress={() => setStep((s) => Math.max(0, s - 1))}
            style={{ borderRadius: 10 }}>
            Anterior
          </Button>
          {step < 5 ? (
            <Button mode="contained" onPress={() => setStep((s) => Math.min(5, s + 1))} style={{ borderRadius: 10 }}>
              Siguiente
            </Button>
          ) : (
            <View className="flex-row flex-wrap items-center gap-2">
              <Button
                mode="text"
                disabled={saving}
                onPress={async () => {
                  if (!user) return;
                  const bp = await getBusinessProfile(user.companyId);
                  await exportQuoteA4Pdf({
                    quoteMeta: {
                      localCode: store.quoteId ?? 'BORRADOR',
                      quoteNumber: null,
                      projectName: store.projectName || 'Presupuesto en borrador',
                      projectAddress: store.projectAddress,
                      issuedAtUtc: store.issuedAtUtc,
                      validUntilUtc: new Date(
                        new Date(store.issuedAtUtc).getTime() + store.validityDays * 86400_000
                      ).toISOString(),
                      validityDays: store.validityDays,
                      notes: store.notes,
                      status: 'BORRADOR',
                      isDemo: store.isDemo,
                    },
                    issuerProfile: {
                      tradeName: bp?.tradeName ?? 'Facturalo Obras',
                      legalName: bp?.legalName ?? 'Empresa Constructora',
                      taxIdLabel: bp?.taxIdLabel ?? 'RUC',
                      taxIdNumber: bp?.taxIdNumber ?? '00000000000',
                      phone: bp?.phone,
                      email: bp?.email,
                      address: bp?.address,
                      brandPrimaryHex: bp?.brandPrimaryHex ?? '#1D4ED8',
                    },
                    client: {
                      documentType: selectedClient?.documentType ?? 'SIN_DOCUMENTO',
                      documentNumber: selectedClient?.documentNumber,
                      name: selectedClient?.name ?? 'Cliente',
                      address: selectedClient?.address,
                    },
                    currencyConfig: { currencyIso: store.currencyIso, currencyDecimals: 2 },
                    taxConfig: { taxMode: store.taxMode, taxRateBps: store.taxRateBps },
                    items: store.items.map((i) => ({
                      name: i.name,
                      type: i.conceptType,
                      unit: i.unit,
                      isIncluded: i.isIncluded,
                      finalQty: store.totals.lines.find((l) => l.id === i.id)?.finalQuantity ?? i.baseQuantity,
                      appliedUnitPriceMinor: i.appliedUnitPriceMinor,
                      lineNetMinor: store.totals.lines.find((l) => l.id === i.id)?.lineNetMinor ?? 0,
                    })),
                    totals: {
                      subtotalMinor: store.totals.eligibleSubtotalMinor,
                      lineDiscountTotalMinor: store.totals.lineDiscountTotalMinor,
                      globalDiscountMinor: store.totals.globalDiscountMinor,
                      additionalChargesMinor: store.totals.nonEligibleChargesMinor,
                      taxableBaseMinor: store.totals.taxableBaseMinor,
                      taxAmountMinor: store.totals.taxAmountMinor,
                      totalFinalMinor: store.totals.totalFinalMinor,
                    },
                    paymentSchedule: store.paymentSchedules,
                    conditions: store.conditions,
                  });
                }}>
                Vista previa PDF
              </Button>
              <Button
                mode="outlined"
                loading={saving}
                disabled={saving}
                onPress={() => void handlePersist(false)}
                style={{ borderRadius: 10 }}>
                Guardar borrador
              </Button>
              <Button
                mode="contained"
                loading={saving}
                disabled={saving}
                onPress={() => void handlePersist(true)}
                style={{ borderRadius: 10 }}>
                Emitir
              </Button>
            </View>
          )}
        </View>
      </View>

      <Portal>
        <Dialog visible={Boolean(excludeTarget)} onDismiss={() => setExcludeTarget(null)}>
          <Dialog.Title>Excluir concepto obligatorio</Dialog.Title>
          <Dialog.Content>
            <TextInput
              label="Motivo de exclusión (obligatorio)"
              mode="outlined"
              value={excludeReason}
              onChangeText={setExcludeReason}
            />
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setExcludeTarget(null)}>Cancelar</Button>
            <Button
              disabled={excludeReason.trim().length < 3}
              onPress={() => {
                if (!excludeTarget) return;
                store.toggleItemIncluded(excludeTarget.id, false, excludeReason.trim());
                setExcludeTarget(null);
              }}>
              Confirmar exclusión
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>

      <FormModal visible={Boolean(subTarget)} title="Sustituir producto" onDismiss={() => setSubTarget(null)}>
        {products.length === 0 ? (
          <Text className="text-sm text-slate-500">No hay productos en el catálogo.</Text>
        ) : (
          <View className="gap-3">
            <View className="flex-row flex-wrap gap-2">
              {products.map((p) => (
                <Chip key={p.id} selected={selectedProduct?.id === p.id} onPress={() => setSelectedProduct(p)}>
                  {p.name} ({formatMoneyMinor(p.salePriceMinor, store.currencyIso)})
                </Chip>
              ))}
            </View>
            {selectedProduct && subTarget ? (
              <View className="gap-2 pt-2">
                <Button
                  mode="outlined"
                  onPress={() => {
                    store.substituteProduct(subTarget.id, selectedProduct, 'keep_current');
                    setSubTarget(null);
                  }}>
                  Mantener precio actual del presupuesto
                </Button>
                <Button
                  mode="contained"
                  onPress={() => {
                    store.substituteProduct(subTarget.id, selectedProduct, 'use_catalog');
                    setSubTarget(null);
                  }}>
                  Usar precio del catálogo ({formatMoneyMinor(selectedProduct.salePriceMinor, store.currencyIso)})
                </Button>
              </View>
            ) : null}
          </View>
        )}
      </FormModal>

      <FormModal
        visible={manualModal}
        title="Agregar concepto manual"
        onDismiss={() => setManualModal(false)}
        footer={
          <>
            <Button onPress={() => setManualModal(false)}>Cancelar</Button>
            <Button
              mode="contained"
              onPress={() => {
                if (!manualName.trim()) return;
                const qty = Number.parseFloat(manualQty.replace(',', '.')) || 1;
                const price = parseMajorToMinor(manualPrice, store.currencyIso) ?? 0;
                store.addManualItem({
                  templateItemId: null,
                  productId: null,
                  name: manualName.trim(),
                  conceptType: manualType,
                  inclusionRule: 'INDEPENDIENTE',
                  unit: manualUnit.trim() || 'und',
                  formulaUsed: null,
                  baseQuantity: qty,
                  applyWaste: false,
                  wasteBps: 0,
                  roundingMode: 'NONE',
                  commercialStep: null,
                  roundingDecimals: null,
                  catalogPurchasePriceMinor: 0,
                  originalUnitPriceMinor: price,
                  appliedUnitPriceMinor: price,
                  lineDiscountType: 'NONE',
                  lineDiscountBps: 0,
                  lineDiscountFixedMinor: 0,
                  taxAffectation: 'GRAVADO',
                  isIncluded: true,
                  exclusionReason: null,
                  isManual: true,
                  isQuantityManual: true,
                  isEligibleForGlobalDiscount: manualType !== 'TRANSPORTE',
                });
                setManualModal(false);
                setManualName('');
              }}>
              Agregar
            </Button>
          </>
        }>
        <SegmentedButtons
          value={manualType}
          onValueChange={(v) => setManualType(v as 'MATERIAL' | 'MANO_DE_OBRA' | 'TRANSPORTE')}
          buttons={[
            { value: 'MATERIAL', label: 'Material' },
            { value: 'MANO_DE_OBRA', label: 'M. Obra' },
            { value: 'TRANSPORTE', label: 'Transporte' },
          ]}
        />
        <TextInput label="Descripción" mode="outlined" value={manualName} onChangeText={setManualName} />
        <TextInput label="Unidad" mode="outlined" value={manualUnit} onChangeText={setManualUnit} />
        <TextInput
          label="Cantidad"
          mode="outlined"
          keyboardType="decimal-pad"
          value={manualQty}
          onChangeText={setManualQty}
        />
        <TextInput
          label={`Precio unitario (${store.currencyIso})`}
          mode="outlined"
          keyboardType="decimal-pad"
          value={manualPrice}
          onChangeText={setManualPrice}
        />
      </FormModal>
    </View>
  );
}
