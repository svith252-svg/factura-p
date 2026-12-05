import * as DocumentPicker from 'expo-document-picker';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { TenantLoading, TenantMessage, TenantPage, TenantPanel, formatDate } from '@/components/tenant/TenantPage';
import { apiRequest } from '@/services/api/apiClient';
import { appendUpload } from '@/services/api/appendUpload';
import type { FiscalConfigRecord } from '@/services/api/contracts';

export default function SunatSettings() {
  const [config, setConfig] = useState<FiscalConfigRecord | null>(null);
  const [solUser, setSolUser] = useState('');
  const [solPassword, setSolPassword] = useState('');
  const [environment, setEnvironment] = useState<'BETA' | 'PRODUCCION'>('BETA');
  const [providerType, setProviderType] = useState('SUNAT_DIRECT');
  const [ubigeo, setUbigeo] = useState('');
  const [certificatePassword, setCertificatePassword] = useState('');
  const [certificateName, setCertificateName] = useState('');
  const [certificateAsset, setCertificateAsset] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; tone: 'success' | 'error' | 'warning' } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const current = await apiRequest<FiscalConfigRecord>('/fiscal/config');
      setConfig(current);
      setEnvironment(current.environment);
      setProviderType(current.providerType);
      setUbigeo(current.ubigeo ?? '');
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo cargar la configuración fiscal.', tone: 'error' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveConfig = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const updated = await apiRequest<FiscalConfigRecord>('/fiscal/config', {
        method: 'PUT',
        body: { solUser: solUser.trim(), solPassword, environment, providerType: providerType.trim(), ubigeo: ubigeo || null },
      });
      setSolPassword('');
      setConfig(updated);
      setNotice({ message: 'Configuración fiscal guardada; las credenciales se mantienen protegidas.', tone: 'success' });
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo guardar la configuración fiscal.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const chooseCertificate = async () => {
    try {
      const selection = await DocumentPicker.getDocumentAsync({
        type: ['application/x-pkcs12', 'application/octet-stream'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (selection.canceled) return;
      const asset = selection.assets[0];
      if (!asset) throw new Error('No se pudo leer el archivo seleccionado.');
      setCertificateAsset(asset);
      setCertificateName(asset.name);
      setNotice(null);
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo seleccionar el certificado.', tone: 'error' });
    }
  };

  const uploadCertificate = async () => {
    if (!certificateAsset || !certificatePassword) {
      setNotice({ message: 'Selecciona un archivo PFX e ingresa la contraseña del certificado.', tone: 'error' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const formData = new FormData();
      appendUpload(formData, certificateAsset);
      formData.append('password', certificatePassword);
      await apiRequest('/fiscal/certificate', { method: 'POST', formData });
      setCertificateAsset(null);
      setCertificateName('');
      setCertificatePassword('');
      setNotice({ message: 'Certificado validado y almacenado de forma protegida.', tone: 'success' });
      await load();
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo cargar el certificado.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const testConnection = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const result = await apiRequest<{ isSuccess: boolean; humanMessage: string; testedAtUtc: string }>(
        '/fiscal/test-connection',
        { method: 'POST' },
      );
      setNotice({
        message: `${result.humanMessage} (${formatDate(result.testedAtUtc)})`,
        tone: result.isSuccess ? 'success' : 'warning',
      });
      await load();
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo probar la conexión.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <TenantPage eyebrow="Configuración de empresa" title="SUNAT y certificado" description="Configura el entorno fiscal, las credenciales SOL y el certificado de la empresa activa.">
      {notice ? <TenantMessage tone={notice.tone}>{notice.message}</TenantMessage> : null}
      {loading && !config ? <TenantLoading label="Cargando configuración fiscal…" /> : null}
      {config ? (
        <>
          <View className="flex-row flex-wrap gap-3">
            {[
              ['RUC emisor', config.ruc, config.environment === 'BETA' ? 'Ambiente Beta' : 'Producción'],
              ['Credenciales', config.hasSolUser && config.hasSolPassword ? 'Configuradas' : 'Pendientes', 'Los secretos no se muestran'],
              ['Certificado', config.hasCertificate ? 'Cargado' : 'Pendiente', config.certificateExpiresAtUtc ? `Vence ${formatDate(config.certificateExpiresAtUtc)}` : config.certificateSubject ?? 'Sin certificado'],
            ].map(([label, value, detail]) => (
              <View key={label} className="min-w-[45%] flex-1 gap-1 rounded-xl border border-slate-200 bg-white p-4">
                <Text className="text-xs text-slate-500">{label}</Text>
                <Text className="text-base font-bold text-slate-900">{value}</Text>
                <Text className="text-xs text-slate-500">{detail}</Text>
              </View>
            ))}
          </View>
          <TenantPanel title="Datos de conexión fiscal">
            <View className="gap-3">
              <SettingsField label="Usuario SOL" value={solUser} onChangeText={setSolUser} />
              <SettingsField label="Clave SOL" value={solPassword} onChangeText={setSolPassword} secureTextEntry />
              <Text className="text-xs text-slate-500">La clave se guarda cifrada; no se vuelve a mostrar.</Text>
              <Text className="text-sm font-medium text-slate-700">Entorno SUNAT</Text>
              <View className="flex-row gap-2">
                {(['BETA', 'PRODUCCION'] as const).map((value) => (
                  <Pressable key={value} onPress={() => setEnvironment(value)} className={`rounded-full px-3 py-2 ${environment === value ? 'bg-blue-700' : 'bg-slate-100'}`}>
                    <Text className={`text-xs font-semibold ${environment === value ? 'text-white' : 'text-slate-600'}`}>{value === 'BETA' ? 'Beta' : 'Producción'}</Text>
                  </Pressable>
                ))}
              </View>
              <SettingsField label="Proveedor fiscal" value={providerType} onChangeText={setProviderType} />
              <SettingsField label="Ubigeo del emisor" value={ubigeo} onChangeText={setUbigeo} maxLength={6} />
              <View className="flex-row flex-wrap gap-2">
                <Pressable disabled={busy} onPress={() => void saveConfig()} className="rounded-xl bg-blue-700 px-4 py-3 disabled:opacity-60">
                  <Text className="font-semibold text-white">Guardar configuración</Text>
                </Pressable>
                <Pressable disabled={busy} onPress={() => void testConnection()} className="rounded-xl bg-slate-100 px-4 py-3 disabled:opacity-60">
                  <Text className="font-semibold text-slate-700">Probar conexión en vivo</Text>
                </Pressable>
              </View>
              {config.lastConnectionTestAtUtc ? (
                <Text className="text-xs text-slate-500">
                  Última prueba: {formatDate(config.lastConnectionTestAtUtc)} · {config.lastConnectionOk ? 'Exitosa' : 'No exitosa'}
                </Text>
              ) : null}
            </View>
          </TenantPanel>
          <TenantPanel title="Certificado digital (.pfx)">
            <Text className="text-sm leading-5 text-slate-500">El archivo se valida en el backend y se almacena cifrado para esta empresa.</Text>
            <Pressable onPress={() => void chooseCertificate()} className="self-start rounded-xl bg-slate-100 px-4 py-3">
              <Text className="font-semibold text-slate-700">{certificateName || 'Seleccionar archivo PFX'}</Text>
            </Pressable>
            <SettingsField label="Contraseña del certificado" value={certificatePassword} onChangeText={setCertificatePassword} secureTextEntry />
            <Pressable disabled={busy || !certificateAsset} onPress={() => void uploadCertificate()} className="self-start rounded-xl bg-blue-700 px-4 py-3 disabled:opacity-50">
              <Text className="font-semibold text-white">{busy ? 'Validando…' : 'Validar y guardar PFX'}</Text>
            </Pressable>
          </TenantPanel>
        </>
      ) : null}
    </TenantPage>
  );
}

function SettingsField({
  label,
  value,
  onChangeText,
  secureTextEntry = false,
  maxLength,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  secureTextEntry?: boolean;
  maxLength?: number;
}) {
  return (
    <View className="gap-1">
      <Text className="text-sm font-medium text-slate-700">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize="none"
        maxLength={maxLength}
        onChangeText={onChangeText}
        secureTextEntry={secureTextEntry}
        value={value}
        className="rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-slate-900"
      />
    </View>
  );
}
