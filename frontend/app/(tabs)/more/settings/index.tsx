import { zodResolver } from '@hookform/resolvers/zod';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Image, Text, View } from 'react-native';
import {
  ActivityIndicator,
  Button,
  Chip,
  HelperText,
  IconButton,
  SegmentedButtons,
  Switch,
  TextInput,
} from 'react-native-paper';

import { ContenedorPagina } from '@/componentes/diseno/ContenedorPagina';
import { EncabezadoPagina } from '@/componentes/diseno/EncabezadoPagina';
import { InsigniaEstado } from '@/componentes/diseno/InsigniaEstado';
import { TarjetaSeccion } from '@/componentes/diseno/TarjetaSeccion';
import { FormModal } from '@/components/ui/FormModal';
import {
  deleteCommercialConditionOffline,
  getBusinessProfile,
  listCommercialConditions,
  listDocumentSeries,
  saveBusinessProfileOffline,
  saveCommercialConditionOffline,
  saveDocumentSeriesOffline,
  type BusinessProfileRow,
  type CommercialConditionRow,
  type DocumentSeriesRow,
} from '@/database/repositories/settingsRepository';
import { CURRENCY_CATALOG, formatMinorToInput, parseMajorToMinor } from '@/domain/currency';
import {
  businessProfileSchema,
  commercialConditionSchema,
  DOCUMENT_TYPES,
  documentSeriesSchema,
  TAX_MODES,
  type BusinessProfileFormValues,
  type CommercialConditionFormValues,
  type DocumentSeriesFormValues,
  type DocumentType,
  type TaxMode,
} from '@/domain/schemas/masters';
import { getApiBaseUrl } from '@/services/api/apiClient';
import { canEditSettings, useAuthStore } from '@/store/useAuthStore';
import { useSyncStore } from '@/store/useSyncStore';
import { PALETA } from '@/tema/paleta';

export default function SettingsScreen() {
  const user = useAuthStore((s) => s.user);
  const canEdit = canEditSettings(user);
  const dataRevision = useSyncStore((s) => s.dataRevision);
  const isOnline = useSyncStore((s) => s.isOnline);
  const refreshCounts = useSyncStore((s) => s.refreshCounts);
  const syncNow = useSyncStore((s) => s.syncNow);

  const [section, setSection] = useState<'profile' | 'series' | 'conditions'>('profile');
  const [profile, setProfile] = useState<BusinessProfileRow | null>(null);
  const [series, setSeries] = useState<DocumentSeriesRow[]>([]);
  const [conditions, setConditions] = useState<CommercialConditionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [taxPercentInput, setTaxPercentInput] = useState('18');
  const [thresholdInput, setThresholdInput] = useState('700.00');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [seriesModal, setSeriesModal] = useState(false);
  const [editingSeries, setEditingSeries] = useState<DocumentSeriesRow | undefined>(undefined);

  const [condModal, setCondModal] = useState(false);
  const [editingCond, setEditingCond] = useState<CommercialConditionRow | undefined>(undefined);

  const profileForm = useForm<BusinessProfileFormValues>({
    resolver: zodResolver(businessProfileSchema),
    defaultValues: {
      tradeName: '',
      legalName: '',
      taxIdLabel: 'RUC',
      taxIdNumber: '',
      logoUrl: null,
      signatureUrl: null,
      phone: '',
      whatsApp: '',
      email: '',
      address: '',
      website: '',
      managerName: '',
      managerTitle: '',
      brandPrimaryHex: '#1D4ED8',
      countryCode: 'PE',
      currencyIso: 'PEN',
      taxMode: 'IMPUESTO_ANADIDO',
      taxRateBps: 1800,
      boletaIdThresholdMinor: 70000,
      ticketWidthMm: 80,
    },
  });

  const seriesForm = useForm<DocumentSeriesFormValues>({
    resolver: zodResolver(documentSeriesSchema),
    defaultValues: {
      documentType: 'BOLETA',
      seriesCode: 'B002',
      isDefault: false,
      isElectronic: true,
      isActive: true,
    },
  });

  const condForm = useForm<CommercialConditionFormValues>({
    resolver: zodResolver(commercialConditionSchema),
    defaultValues: { title: '', body: '', displayOrder: 1, isDefault: true, isActive: true },
  });

  const loadData = useCallback(async () => {
    if (!user) return;
    try {
      const [bp, ser, cond] = await Promise.all([
        getBusinessProfile(user.companyId),
        listDocumentSeries(user.companyId),
        listCommercialConditions(user.companyId),
      ]);
      setProfile(bp);
      setSeries(ser);
      setConditions(cond);

      if (bp) {
        setTaxPercentInput(String(bp.taxRateBps / 100));
        setThresholdInput(formatMinorToInput(bp.boletaIdThresholdMinor, bp.currencyIso));
        profileForm.reset({
          tradeName: bp.tradeName,
          legalName: bp.legalName,
          taxIdLabel: bp.taxIdLabel,
          taxIdNumber: bp.taxIdNumber,
          logoUrl: bp.logoUrl,
          signatureUrl: bp.signatureUrl,
          phone: bp.phone ?? '',
          whatsApp: bp.whatsApp ?? '',
          email: bp.email ?? '',
          address: bp.address ?? '',
          website: bp.website ?? '',
          managerName: bp.managerName ?? '',
          managerTitle: bp.managerTitle ?? '',
          brandPrimaryHex: bp.brandPrimaryHex,
          countryCode: bp.countryCode,
          currencyIso: bp.currencyIso,
          taxMode: bp.taxMode as TaxMode,
          taxRateBps: bp.taxRateBps,
          boletaIdThresholdMinor: bp.boletaIdThresholdMinor,
          ticketWidthMm: bp.ticketWidthMm === 58 ? 58 : 80,
        });
      }
    } finally {
      setLoading(false);
    }
  }, [user, profileForm]);

  useEffect(() => {
    void loadData();
  }, [loadData, dataRevision]);

  const pickLogo = async () => {
    if (!canEdit) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.75,
      allowsEditing: true,
    });
    if (!result.canceled && result.assets[0]?.uri) {
      profileForm.setValue('logoUrl', result.assets[0].uri);
    }
  };

  const onSaveProfile = async (values: BusinessProfileFormValues) => {
    if (!profile) return;
    const taxRate = Number.parseFloat(taxPercentInput.replace(',', '.'));
    const taxRateBps = Number.isFinite(taxRate) ? Math.round(Math.max(0, Math.min(100, taxRate)) * 100) : 1800;
    const thresholdMinor = parseMajorToMinor(thresholdInput, values.currencyIso) ?? values.boletaIdThresholdMinor;

    await saveBusinessProfileOffline(profile, {
      ...values,
      taxRateBps,
      boletaIdThresholdMinor: thresholdMinor,
    });
    await refreshCounts();
    setSavedNotice('Perfil guardado localmente y encolado para sincronizar.');
    await loadData();
    if (isOnline) void syncNow();
  };

  const logoPreviewUri = profileForm.watch('logoUrl');
  const resolvedLogoUri = logoPreviewUri
    ? logoPreviewUri.startsWith('/uploads/')
      ? `${getApiBaseUrl().replace(/\/api\/v1$/, '')}${logoPreviewUri}`
      : logoPreviewUri
    : null;

  if (loading) {
    return (
      <View className="flex-1 bg-slate-100 items-center justify-center gap-3">
        <ActivityIndicator size="large" color={PALETA.primario} />
        <Text className="text-sm text-slate-500">Cargando configuración...</Text>
      </View>
    );
  }

  return (
    <ContenedorPagina>
      <EncabezadoPagina
        etiqueta="Configuración"
        titulo="Configuración del negocio"
        subtitulo="Identidad fiscal, moneda e impuestos, series correlativas y condiciones comerciales"
      />

      <View className="gap-5">
        <SegmentedButtons
          value={section}
          onValueChange={(v) => setSection(v as 'profile' | 'series' | 'conditions')}
          buttons={[
            { value: 'profile', label: 'Negocio' },
            { value: 'series', label: 'Series' },
            { value: 'conditions', label: 'Condiciones' },
          ]}
        />

        {savedNotice ? (
          <View className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5">
            <Text className="text-xs font-semibold text-emerald-800">{savedNotice}</Text>
          </View>
        ) : null}

        {section === 'profile' ? (
          !profile ? (
            <TarjetaSeccion>
              <Text className="text-sm text-slate-600">
                Aún no se ha sincronizado el perfil de negocio desde el servidor. Conéctate y presiona "Sincronizar
                ahora".
              </Text>
            </TarjetaSeccion>
          ) : (
            <TarjetaSeccion titulo="Perfil empresarial y tributario" icono="building">
              <View className="gap-4">
                <View className="flex-row items-center gap-4">
                  {resolvedLogoUri ? (
                    <Image
                      source={{ uri: resolvedLogoUri }}
                      style={{ width: 72, height: 72, borderRadius: 12, backgroundColor: '#F1F5F9' }}
                      resizeMode="contain"
                    />
                  ) : (
                    <View className="w-[72px] h-[72px] rounded-xl bg-slate-100 border border-slate-200 items-center justify-center">
                      <Text className="text-[11px] text-slate-500">Sin logo</Text>
                    </View>
                  )}
                  {canEdit ? (
                    <Button mode="outlined" icon="cloud-upload" onPress={() => void pickLogo()} style={{ borderRadius: 10 }}>
                      Elegir logotipo
                    </Button>
                  ) : null}
                </View>

                <View className="flex-col md:flex-row gap-3">
                  <View className="flex-1">
                    <Controller
                      control={profileForm.control}
                      name="tradeName"
                      render={({ field: { value, onChange, onBlur } }) => (
                        <View>
                          <TextInput
                            label="Nombre comercial"
                            mode="outlined"
                            editable={canEdit}
                            value={value}
                            onBlur={onBlur}
                            onChangeText={onChange}
                            error={Boolean(profileForm.formState.errors.tradeName)}
                          />
                          {profileForm.formState.errors.tradeName ? (
                            <HelperText type="error">{profileForm.formState.errors.tradeName.message}</HelperText>
                          ) : null}
                        </View>
                      )}
                    />
                  </View>
                  <View className="flex-1">
                    <Controller
                      control={profileForm.control}
                      name="legalName"
                      render={({ field: { value, onChange, onBlur } }) => (
                        <TextInput
                          label="Razón social"
                          mode="outlined"
                          editable={canEdit}
                          value={value}
                          onBlur={onBlur}
                          onChangeText={onChange}
                        />
                      )}
                    />
                  </View>
                </View>

                <Controller
                  control={profileForm.control}
                  name="taxIdNumber"
                  render={({ field: { value, onChange, onBlur } }) => (
                    <View>
                      <TextInput
                        label="Número de RUC / ID fiscal"
                        mode="outlined"
                        editable={canEdit}
                        value={value}
                        onBlur={onBlur}
                        onChangeText={onChange}
                        error={Boolean(profileForm.formState.errors.taxIdNumber)}
                      />
                      {profileForm.formState.errors.taxIdNumber ? (
                        <HelperText type="error">{profileForm.formState.errors.taxIdNumber.message}</HelperText>
                      ) : null}
                    </View>
                  )}
                />

                <View className="gap-2">
                  <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Moneda principal
                  </Text>
                  <Controller
                    control={profileForm.control}
                    name="currencyIso"
                    render={({ field: { value, onChange } }) => (
                      <View className="flex-row flex-wrap gap-2">
                        {Object.values(CURRENCY_CATALOG).map((c) => (
                          <Chip key={c.iso} selected={value === c.iso} onPress={() => canEdit && onChange(c.iso)}>
                            {c.iso} ({c.symbol})
                          </Chip>
                        ))}
                      </View>
                    )}
                  />
                </View>

                <View className="gap-2">
                  <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Tratamiento fiscal
                  </Text>
                  <Controller
                    control={profileForm.control}
                    name="taxMode"
                    render={({ field: { value, onChange } }) => (
                      <SegmentedButtons
                        value={value}
                        onValueChange={(v) => canEdit && onChange(v)}
                        buttons={TAX_MODES.map((m) => ({
                          value: m,
                          label: m === 'SIN_IMPUESTO' ? 'Sin imp.' : m === 'IMPUESTO_ANADIDO' ? 'Añadido' : 'Incluido',
                        }))}
                      />
                    )}
                  />
                </View>

                <View className="flex-col md:flex-row gap-3">
                  <View className="flex-1">
                    <TextInput
                      label="Tasa de impuesto (%)"
                      mode="outlined"
                      editable={canEdit}
                      keyboardType="decimal-pad"
                      value={taxPercentInput}
                      onChangeText={setTaxPercentInput}
                    />
                  </View>
                  <View className="flex-1">
                    <TextInput
                      label="Umbral DNI en boleta (ej. 700.00)"
                      mode="outlined"
                      editable={canEdit}
                      keyboardType="decimal-pad"
                      value={thresholdInput}
                      onChangeText={setThresholdInput}
                    />
                  </View>
                </View>

                <View className="gap-2">
                  <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Ancho ticket térmico
                  </Text>
                  <Controller
                    control={profileForm.control}
                    name="ticketWidthMm"
                    render={({ field: { value, onChange } }) => (
                      <SegmentedButtons
                        value={String(value)}
                        onValueChange={(v) => canEdit && onChange(v === '58' ? 58 : 80)}
                        buttons={[
                          { value: '80', label: '80 mm' },
                          { value: '58', label: '58 mm' },
                        ]}
                      />
                    )}
                  />
                </View>

                {canEdit ? (
                  <Button
                    mode="contained"
                    onPress={() => void profileForm.handleSubmit(onSaveProfile)()}
                    style={{ borderRadius: 10 }}>
                    Guardar configuración
                  </Button>
                ) : (
                  <Text className="text-xs text-slate-500">
                    Solo el rol Administrador puede editar la configuración del negocio.
                  </Text>
                )}
              </View>
            </TarjetaSeccion>
          )
        ) : null}

        {section === 'series' ? (
          <TarjetaSeccion
            titulo="Series correlativas"
            icono="receipt"
            accionDerecha={
              canEdit ? (
                <Button
                  mode="contained"
                  compact
                  icon="plus"
                  onPress={() => {
                    setEditingSeries(undefined);
                    seriesForm.reset({
                      documentType: 'BOLETA',
                      seriesCode: '',
                      isDefault: false,
                      isElectronic: true,
                      isActive: true,
                    });
                    setSeriesModal(true);
                  }}>
                  Agregar serie
                </Button>
              ) : null
            }>
            {series.length === 0 ? (
              <Text className="text-sm text-slate-500">No hay series registradas.</Text>
            ) : (
              <View className="gap-2">
                {series.map((s) => (
                  <View
                    key={s.id}
                    className="flex-row items-center justify-between gap-3 py-2.5 border-b border-slate-100">
                    <View className="flex-1 gap-1">
                      <Text className="text-sm font-bold text-slate-900">
                        {s.documentType} · {s.seriesCode}
                      </Text>
                      <View className="flex-row flex-wrap items-center gap-2">
                        <Text className="text-xs text-slate-500">Último correlativo: {s.lastCorrelative}</Text>
                        {s.isDefault ? <InsigniaEstado texto="Por defecto" variante="marca" /> : null}
                        <InsigniaEstado
                          texto={s.isActive ? 'Activa' : 'Inactiva'}
                          variante={s.isActive ? 'exito' : 'neutro'}
                        />
                      </View>
                    </View>
                    {canEdit ? (
                      <IconButton
                        icon="pencil"
                        accessibilityLabel={`Editar serie ${s.seriesCode}`}
                        onPress={() => {
                          setEditingSeries(s);
                          seriesForm.reset({
                            documentType: s.documentType as DocumentType,
                            seriesCode: s.seriesCode,
                            isDefault: s.isDefault,
                            isElectronic: s.isElectronic,
                            isActive: s.isActive,
                          });
                          setSeriesModal(true);
                        }}
                      />
                    ) : null}
                  </View>
                ))}
              </View>
            )}
          </TarjetaSeccion>
        ) : null}

        {section === 'conditions' ? (
          <TarjetaSeccion
            titulo="Condiciones comerciales"
            icono="file-document"
            accionDerecha={
              canEdit ? (
                <Button
                  mode="contained"
                  compact
                  icon="plus"
                  onPress={() => {
                    setEditingCond(undefined);
                    condForm.reset({
                      title: '',
                      body: '',
                      displayOrder: conditions.length + 1,
                      isDefault: true,
                      isActive: true,
                    });
                    setCondModal(true);
                  }}>
                  Agregar condición
                </Button>
              ) : null
            }>
            {conditions.length === 0 ? (
              <Text className="text-sm text-slate-500">No hay condiciones comerciales registradas.</Text>
            ) : (
              <View className="gap-2">
                {conditions.map((c) => (
                  <View
                    key={c.id}
                    className="flex-row items-center justify-between gap-3 py-2.5 border-b border-slate-100">
                    <View className="flex-1 gap-0.5">
                      <Text className="text-sm font-bold text-slate-900">
                        {c.displayOrder}. {c.title}
                      </Text>
                      <Text className="text-xs text-slate-500" numberOfLines={2}>
                        {c.body}
                      </Text>
                    </View>
                    {canEdit ? (
                      <View className="flex-row items-center">
                        <IconButton
                          icon="pencil"
                          accessibilityLabel={`Editar condición ${c.title}`}
                          onPress={() => {
                            setEditingCond(c);
                            condForm.reset({
                              title: c.title,
                              body: c.body,
                              displayOrder: c.displayOrder,
                              isDefault: c.isDefault,
                              isActive: c.isActive,
                            });
                            setCondModal(true);
                          }}
                        />
                        <IconButton
                          icon="delete"
                          iconColor="#B91C1C"
                          accessibilityLabel={`Eliminar condición ${c.title}`}
                          onPress={async () => {
                            await deleteCommercialConditionOffline(c);
                            await refreshCounts();
                            await loadData();
                            if (isOnline) void syncNow();
                          }}
                        />
                      </View>
                    ) : null}
                  </View>
                ))}
              </View>
            )}
          </TarjetaSeccion>
        ) : null}
      </View>

      <FormModal
        visible={seriesModal}
        title={editingSeries ? 'Editar serie' : 'Nueva serie'}
        onDismiss={() => setSeriesModal(false)}
        footer={
          <>
            <Button onPress={() => setSeriesModal(false)}>Cancelar</Button>
            <Button
              mode="contained"
              onPress={() =>
                void seriesForm.handleSubmit(async (values) => {
                  if (!user) return;
                  await saveDocumentSeriesOffline(user.companyId, values, editingSeries);
                  await refreshCounts();
                  setSeriesModal(false);
                  await loadData();
                  if (isOnline) void syncNow();
                })()
              }>
              Guardar
            </Button>
          </>
        }>
        <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">Tipo de comprobante</Text>
        <Controller
          control={seriesForm.control}
          name="documentType"
          render={({ field: { value, onChange } }) => (
            <View className="flex-row flex-wrap gap-2">
              {DOCUMENT_TYPES.map((t) => (
                <Chip
                  key={t}
                  selected={value === t}
                  onPress={() => !(editingSeries && editingSeries.lastCorrelative > 0) && onChange(t)}>
                  {t}
                </Chip>
              ))}
            </View>
          )}
        />
        <Controller
          control={seriesForm.control}
          name="seriesCode"
          render={({ field: { value, onChange, onBlur } }) => (
            <View>
              <TextInput
                label="Código de serie (4 caracteres, ej. B001)"
                mode="outlined"
                autoCapitalize="characters"
                editable={!(editingSeries && editingSeries.lastCorrelative > 0)}
                value={value}
                onBlur={onBlur}
                onChangeText={(txt) => onChange(txt.toUpperCase())}
                error={Boolean(seriesForm.formState.errors.seriesCode)}
              />
              {seriesForm.formState.errors.seriesCode ? (
                <HelperText type="error">{seriesForm.formState.errors.seriesCode.message}</HelperText>
              ) : null}
            </View>
          )}
        />
        <Controller
          control={seriesForm.control}
          name="isDefault"
          render={({ field: { value, onChange } }) => (
            <View className="flex-row items-center justify-between py-1">
              <Text className="text-sm text-slate-700">Serie por defecto</Text>
              <Switch value={value} onValueChange={onChange} />
            </View>
          )}
        />
        <Controller
          control={seriesForm.control}
          name="isActive"
          render={({ field: { value, onChange } }) => (
            <View className="flex-row items-center justify-between py-1">
              <Text className="text-sm text-slate-700">Activa</Text>
              <Switch value={value} onValueChange={onChange} />
            </View>
          )}
        />
      </FormModal>

      <FormModal
        visible={condModal}
        title={editingCond ? 'Editar condición' : 'Nueva condición comercial'}
        onDismiss={() => setCondModal(false)}
        footer={
          <>
            <Button onPress={() => setCondModal(false)}>Cancelar</Button>
            <Button
              mode="contained"
              onPress={() =>
                void condForm.handleSubmit(async (values) => {
                  if (!user) return;
                  await saveCommercialConditionOffline(user.companyId, values, editingCond);
                  await refreshCounts();
                  setCondModal(false);
                  await loadData();
                  if (isOnline) void syncNow();
                })()
              }>
              Guardar
            </Button>
          </>
        }>
        <Controller
          control={condForm.control}
          name="title"
          render={({ field: { value, onChange, onBlur } }) => (
            <View>
              <TextInput
                label="Título"
                mode="outlined"
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                error={Boolean(condForm.formState.errors.title)}
              />
              {condForm.formState.errors.title ? (
                <HelperText type="error">{condForm.formState.errors.title.message}</HelperText>
              ) : null}
            </View>
          )}
        />
        <Controller
          control={condForm.control}
          name="body"
          render={({ field: { value, onChange, onBlur } }) => (
            <View>
              <TextInput
                label="Texto de la cláusula"
                mode="outlined"
                multiline
                numberOfLines={3}
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                error={Boolean(condForm.formState.errors.body)}
              />
              {condForm.formState.errors.body ? (
                <HelperText type="error">{condForm.formState.errors.body.message}</HelperText>
              ) : null}
            </View>
          )}
        />
      </FormModal>
    </ContenedorPagina>
  );
}
