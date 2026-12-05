import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getIndustryCatalog, lookupRuc, registerCompany } from '@/services/api/apiClient';
import type { IndustryCatalogItem, RegisterCompanyRequest } from '@/services/api/contracts';

type OnboardingForm = Omit<RegisterCompanyRequest, 'industryCode'> & {
  industryCode: RegisterCompanyRequest['industryCode'] | '';
};

const initialForm: OnboardingForm = {
  ruc: '',
  companyName: '',
  tradeName: '',
  legalName: '',
  address: '',
  industryCode: '',
  ciiuCode: '',
  ciiuDescription: '',
  fullName: '',
  email: '',
  password: '',
  phone: '',
};

export default function OnboardingScreen() {
  const router = useRouter();
  const [form, setForm] = useState(initialForm);
  const [industries, setIndustries] = useState<IndustryCatalogItem[]>([]);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [useCase, setUseCase] = useState<'business' | 'integration'>('business');
  const [location, setLocation] = useState({ department: '', province: '', district: '', ubigeo: '' });
  const [lookingUp, setLookingUp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadingIndustries, setLoadingIndustries] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lookupComplete, setLookupComplete] = useState(false);
  const [createdName, setCreatedName] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getIndustryCatalog()
      .then((catalog) => {
        if (active) {
          setIndustries(catalog);
          const defaultIndustry = catalog.find((industry) => industry.code === 'COMERCIO') ?? catalog[0];
          if (defaultIndustry) setForm((current) => ({ ...current, industryCode: defaultIndustry.code }));
        }
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'No se pudo cargar el catálogo de rubros.');
      })
      .finally(() => {
        if (active) setLoadingIndustries(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const update = <K extends keyof OnboardingForm>(key: K, value: OnboardingForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const queryRuc = async () => {
    setError(null);
    if (!/^\d{11}$/.test(form.ruc)) {
      setError('Ingresa un RUC de 11 dígitos.');
      return;
    }
    setLookingUp(true);
    try {
      const result = await lookupRuc(form.ruc);
      setLocation({
        department: result.department ?? '',
        province: result.province ?? '',
        district: result.district ?? '',
        ubigeo: result.ubigeo ?? '',
      });
      setForm((current) => ({
        ...current,
        legalName: result.legalName,
        companyName: current.companyName || result.legalName,
        tradeName: current.tradeName || result.legalName,
        address: current.address || result.address || '',
      }));
      setLookupComplete(true);
    } catch (cause) {
      setLookupComplete(false);
      setError(cause instanceof Error ? cause.message : 'No se pudo consultar el RUC.');
    } finally {
      setLookingUp(false);
    }
  };

  const continueToAccount = () => {
    setError(null);
    if (!lookupComplete) return setError('Consulta el RUC antes de continuar.');
    if (!form.companyName.trim() || !form.tradeName.trim() || !form.legalName.trim()) {
      return setError('Completa los nombres legal y comercial de la empresa.');
    }
    if (!form.industryCode) return setError('Selecciona el rubro de tu empresa.');
    setStep(2);
  };

  const continueToConfirmation = () => {
    setError(null);
    if (!form.fullName.trim() || !form.email.trim() || form.password.length < 12) {
      return setError('Completa el nombre, correo y una contraseña de al menos 12 caracteres.');
    }
    setStep(3);
  };

  const submit = async () => {
    setError(null);
    if (!lookupComplete) return setError('Consulta el RUC antes de continuar.');
    if (!form.industryCode) return setError('Selecciona el rubro de tu empresa.');
    if (!form.fullName.trim() || !form.email.trim() || form.password.length < 12) {
      return setError('Completa el nombre, correo y una contraseña de al menos 12 caracteres.');
    }
    setSubmitting(true);
    try {
      const request: RegisterCompanyRequest = {
        ...form,
        industryCode: form.industryCode,
        ...(form.ciiuCode?.trim() ? { ciiuCode: form.ciiuCode.trim() } : {}),
        ...(form.ciiuDescription?.trim() ? { ciiuDescription: form.ciiuDescription.trim() } : {}),
        ...(form.phone?.trim() ? { phone: form.phone.trim() } : {}),
        ...(form.address?.trim() ? { address: form.address.trim() } : {}),
      };
      const response = await registerCompany(request);
      setCreatedName(response.companyName);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo registrar la empresa.');
    } finally {
      setSubmitting(false);
    }
  };

  const field = (label: string, key: keyof OnboardingForm, options: { keyboardType?: 'default' | 'email-address' | 'phone-pad' | 'numeric'; secureTextEntry?: boolean; editable?: boolean } = {}) => (
    <View className="gap-1.5">
      <Text className="text-sm font-medium text-slate-700">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize={key === 'email' ? 'none' : 'sentences'}
        editable={options.editable}
        keyboardType={options.keyboardType}
        onChangeText={(value) => {
          update(key, value as OnboardingForm[typeof key]);
          if (key === 'ruc') {
            setLookupComplete(false);
            setLocation({ department: '', province: '', district: '', ubigeo: '' });
            setError(null);
          }
        }}
        secureTextEntry={options.secureTextEntry}
        value={String(form[key] ?? '')}
        className="rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-slate-900"
      />
    </View>
  );

  if (createdName) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-slate-50 p-5">
        <View className="w-full max-w-lg items-start gap-4 rounded-2xl border border-slate-200 bg-white p-6">
          <Text className="text-xs font-bold uppercase tracking-widest text-blue-700">Registro completado</Text>
          <Text className="text-2xl font-bold text-slate-900">Empresa creada</Text>
          <Text className="text-sm leading-6 text-slate-600">
            {createdName} se registró en el ambiente Beta con sus series iniciales. Configura tus credenciales fiscales
            antes de emitir comprobantes oficiales.
          </Text>
          <Pressable onPress={() => router.replace('/(auth)/login')} className="rounded-xl bg-blue-700 px-5 py-3">
            <Text className="font-semibold text-white">Ir al inicio de sesión</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-slate-50">
      <ScrollView contentContainerClassName="items-center p-5">
        <View className="w-full max-w-2xl gap-5 rounded-2xl border border-slate-200 bg-white p-5 md:p-8">
          <View className="gap-1">
            <Text className="text-xs font-bold uppercase tracking-widest text-blue-700">Factura-P</Text>
            <Text className="text-2xl font-bold text-slate-900">Registra tu empresa</Text>
            <Text className="text-sm text-slate-500">Registro de empresa · Paso {step} de 3</Text>
          </View>
          <View className="flex-row gap-2" accessibilityLabel={`Paso ${step} de 3`}>
            {['Empresa y rubro', 'Cuenta administradora', 'Confirmación'].map((label, index) => (
              <View key={label} className={`flex-1 rounded-full py-2 ${step >= index + 1 ? 'bg-blue-700' : 'bg-slate-200'}`}>
                <Text className={`text-center text-[10px] font-semibold ${step >= index + 1 ? 'text-white' : 'text-slate-500'}`}>{label}</Text>
              </View>
            ))}
          </View>
          {step === 1 ? (
            <>
              <View className="gap-2">
                <Text className="text-sm font-semibold text-slate-800">¿Cómo usarás Factura-P?</Text>
                <View className="flex-row gap-2">
                  {([
                    ['business', 'Para vender en mi negocio'],
                    ['integration', 'Para conectar mi sistema'],
                  ] as const).map(([key, label]) => (
                    <Pressable
                      key={key}
                      accessibilityRole="button"
                      accessibilityState={{ selected: useCase === key }}
                      onPress={() => setUseCase(key)}
                      className={`flex-1 rounded-xl border p-3 ${useCase === key ? 'border-blue-700 bg-blue-50' : 'border-slate-200 bg-white'}`}>
                      <Text className={`text-xs font-semibold ${useCase === key ? 'text-blue-800' : 'text-slate-700'}`}>{label}</Text>
                    </Pressable>
                  ))}
                </View>
                <Text className="text-xs text-slate-500">
                  {useCase === 'business'
                    ? 'Emite desde la consola web o móvil y usa las herramientas de tu rubro.'
                    : 'Conecta tu sistema mediante API REST y webhooks.'}
                </Text>
              </View>
              {field('RUC', 'ruc', { keyboardType: 'numeric' })}
              <Pressable
                accessibilityRole="button"
                disabled={lookingUp || form.ruc.length !== 11}
                onPress={() => void queryRuc()}
                className="self-start rounded-xl bg-slate-100 px-4 py-2.5 disabled:opacity-50">
                <Text className="font-semibold text-slate-700">{lookingUp ? 'Consultando…' : 'Consultar RUC'}</Text>
              </Pressable>
              {lookupComplete ? (
                <>
                  {field('Razón social', 'legalName')}
                  {field('Nombre de la empresa', 'companyName')}
                  {field('Nombre comercial', 'tradeName')}
                  {field('Dirección', 'address')}
                  <View className="gap-2 rounded-xl bg-slate-50 p-3">
                    <Text className="text-sm font-semibold text-slate-800">Ubicación consultada</Text>
                    <Text className="text-xs text-slate-600">
                      {[location.district, location.province, location.department].filter(Boolean).join(' · ') || 'No informada por el servicio'}
                    </Text>
                    <Text className="text-xs text-slate-500">Ubigeo: {location.ubigeo || 'No informado por el servicio'}</Text>
                  </View>
                  <View className="gap-2">
                    <Text className="text-sm font-medium text-slate-700">Rubro</Text>
                    {loadingIndustries ? (
                      <ActivityIndicator color="#1D4ED8" />
                    ) : (
                      <View className="flex-row flex-wrap gap-2">
                        {industries.map((industry) => (
                          <Pressable
                            key={industry.code}
                            onPress={() => update('industryCode', industry.code)}
                            className={`rounded-full border px-3 py-2 ${
                              form.industryCode === industry.code
                                ? 'border-blue-700 bg-blue-50'
                                : 'border-slate-200 bg-white'
                            }`}>
                            <Text className={`text-xs font-medium ${form.industryCode === industry.code ? 'text-blue-800' : 'text-slate-600'}`}>
                              {industry.name}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    )}
                  </View>
                  {field('Código CIIU (opcional)', 'ciiuCode')}
                  {field('Descripción CIIU (opcional)', 'ciiuDescription')}
                </>
              ) : null}
            </>
          ) : null}
          {step === 2 ? (
            <>
              <Text className="text-base font-semibold text-slate-800">Cuenta administradora</Text>
              {field('Nombre completo', 'fullName')}
              {field('Correo electrónico', 'email', { keyboardType: 'email-address' })}
              {field('Contraseña (mínimo 12 caracteres)', 'password', { secureTextEntry: true })}
              {field('Teléfono (opcional)', 'phone', { keyboardType: 'phone-pad' })}
            </>
          ) : null}
          {step === 3 ? (
            <>
              <Text className="text-base font-semibold text-slate-800">Confirma los datos del registro</Text>
              {[
                ['Empresa', form.companyName],
                ['Razón social', form.legalName],
                ['RUC', form.ruc],
                ['Rubro', industries.find((industry) => industry.code === form.industryCode)?.name ?? form.industryCode],
                ['Cuenta administradora', `${form.fullName} · ${form.email}`],
              ].map(([label, value]) => (
                <View key={label} className="border-b border-slate-100 py-2">
                  <Text className="text-xs font-medium text-slate-500">{label}</Text>
                  <Text className="text-sm text-slate-800">{value}</Text>
                </View>
              ))}
              <View className="gap-1 rounded-xl bg-blue-50 p-3">
                <Text className="text-sm font-semibold text-blue-900">Ambiente inicial: SUNAT Beta</Text>
                <Text className="text-xs leading-5 text-blue-800">
                  La conexión real requiere configurar el certificado y las credenciales fiscales; este paso no envía comprobantes a SUNAT.
                </Text>
              </View>
            </>
          ) : null}
          {error ? <Text accessibilityRole="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</Text> : null}
          {step === 1 ? (
            <Pressable
              accessibilityRole="button"
              disabled={!lookupComplete}
              onPress={continueToAccount}
              className="items-center rounded-xl bg-blue-700 px-5 py-3.5 disabled:opacity-50">
              <Text className="font-semibold text-white">Continuar</Text>
            </Pressable>
          ) : (
            <View className="flex-row justify-between gap-2">
              <Pressable
                accessibilityRole="button"
                disabled={submitting}
                onPress={() => setStep(step === 3 ? 2 : 1)}
                className="rounded-xl bg-slate-100 px-5 py-3 disabled:opacity-50">
                <Text className="font-semibold text-slate-700">Atrás</Text>
              </Pressable>
              {step === 2 ? (
                <Pressable onPress={continueToConfirmation} className="rounded-xl bg-blue-700 px-5 py-3">
                  <Text className="font-semibold text-white">Revisar registro</Text>
                </Pressable>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  disabled={submitting}
                  onPress={() => void submit()}
                  className="rounded-xl bg-blue-700 px-5 py-3 disabled:opacity-60">
                  <Text className="font-semibold text-white">{submitting ? 'Creando empresa…' : 'Crear empresa en Beta'}</Text>
                </Pressable>
              )}
            </View>
          )}
          <Pressable onPress={() => router.replace('/(auth)/login')} className="self-center py-2">
            <Text className="text-sm text-slate-600">¿Ya tienes una cuenta? <Text className="font-semibold text-blue-700">Inicia sesión</Text></Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
