import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, Text, TextInput, View } from 'react-native';

import { TenantLoading, TenantMessage, TenantPage, TenantPanel, formatDate } from '@/components/tenant/TenantPage';
import { apiRequest } from '@/services/api/apiClient';
import type { ApiKeyRecord, CreateApiKeyResult, CreateWebhookResult, WebhookEndpointRecord } from '@/services/api/contracts';

const webhookEvents = ['receipt.accepted', 'receipt.rejected', 'payment.confirmed'];

export default function IntegrationsSettings() {
  const [apiKeys, setApiKeys] = useState<ApiKeyRecord[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookEndpointRecord[]>([]);
  const [keyName, setKeyName] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [selectedEvents, setSelectedEvents] = useState<string[]>([webhookEvents[0] ?? '']);
  const [secret, setSecret] = useState<{ title: string; value: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [keys, hooks] = await Promise.all([
        apiRequest<ApiKeyRecord[]>('/integrations/api-keys'),
        apiRequest<WebhookEndpointRecord[]>('/integrations/webhooks'),
      ]);
      setApiKeys(keys);
      setWebhooks(hooks);
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudieron cargar las integraciones.', tone: 'error' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createApiKey = async () => {
    if (!keyName.trim()) return setNotice({ message: 'Ingresa un nombre para la integración.', tone: 'error' });
    setBusy(true);
    setNotice(null);
    try {
      const result = await apiRequest<CreateApiKeyResult>('/integrations/api-keys', {
        method: 'POST',
        body: { name: keyName.trim(), scopes: ['receipts:read', 'receipts:write'], expiresAtUtc: null },
      });
      setKeyName('');
      setSecret({ title: 'API key — guárdala ahora', value: result.secret });
      setNotice({ message: 'API key creada. El secreto completo solo se muestra esta vez.', tone: 'success' });
      await load();
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo crear la API key.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const revokeKey = async (item: ApiKeyRecord) => {
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`/integrations/api-keys/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      setNotice({ message: `API key "${item.name}" revocada.`, tone: 'success' });
      await load();
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo revocar la API key.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const createWebhook = async () => {
    if (!/^https:\/\/.+/.test(webhookUrl.trim())) {
      return setNotice({ message: 'Ingresa una URL HTTPS válida.', tone: 'error' });
    }
    if (selectedEvents.length === 0) return setNotice({ message: 'Selecciona al menos un evento.', tone: 'error' });
    setBusy(true);
    setNotice(null);
    try {
      const result = await apiRequest<CreateWebhookResult>('/integrations/webhooks', {
        method: 'POST',
        body: { url: webhookUrl.trim(), subscribedEvents: selectedEvents },
      });
      setWebhookUrl('');
      setSelectedEvents([webhookEvents[0] ?? '']);
      setSecret({ title: 'Secreto de firma — guárdalo ahora', value: result.signingSecret });
      setNotice({ message: 'Webhook configurado. El secreto completo solo se muestra esta vez.', tone: 'success' });
      await load();
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo configurar el webhook.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const testWebhook = async (item: WebhookEndpointRecord) => {
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`/integrations/webhooks/${encodeURIComponent(item.id)}/test`, { method: 'POST' });
      setNotice({ message: 'Prueba encolada. La entrega aparecerá en el registro.', tone: 'success' });
      await load();
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo encolar la prueba.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const toggleEvent = (event: string) => {
    setSelectedEvents((current) => current.includes(event) ? current.filter((value) => value !== event) : [...current, event]);
  };

  return (
    <TenantPage eyebrow="Configuración de empresa" title="Integraciones" description="Administra credenciales para ERP y destinos de eventos. Los secretos se muestran una sola vez.">
      {notice ? <TenantMessage tone={notice.tone}>{notice.message}</TenantMessage> : null}
      <TenantPanel title="Crear API key">
        <Text className="text-sm text-slate-500">La llave permite emitir y consultar comprobantes con los scopes configurados.</Text>
        <TextInput accessibilityLabel="Nombre de la integración" maxLength={100} onChangeText={setKeyName} placeholder="Nombre de la integración" value={keyName} className="rounded-xl border border-slate-300 px-3.5 py-3" />
        <Text className="text-xs text-slate-500">Scopes: receipts:read y receipts:write. Límite: 60 solicitudes por minuto.</Text>
        <Pressable disabled={busy} onPress={() => void createApiKey()} className="self-start rounded-xl bg-blue-700 px-4 py-3 disabled:opacity-60">
          <Text className="font-semibold text-white">Crear API key</Text>
        </Pressable>
      </TenantPanel>
      <TenantPanel title="API keys">
        {loading && apiKeys.length === 0 ? <TenantLoading label="Cargando API keys…" /> : null}
        {apiKeys.map((item) => (
          <View key={item.id} className="flex-row items-center justify-between gap-3 border-b border-slate-100 py-3">
            <View className="flex-1 gap-1">
              <Text className="text-sm font-semibold text-slate-900">{item.name}</Text>
              <Text className="text-xs text-slate-500">{item.keyPrefix}… · {item.scopes.join(', ')}</Text>
              <Text className="text-xs text-slate-500">{item.isActive ? 'Activa' : 'Revocada'} · Último uso {item.lastUsedAtUtc ? formatDate(item.lastUsedAtUtc) : 'Sin uso'}</Text>
            </View>
            {item.isActive ? (
              <Pressable disabled={busy} onPress={() => void revokeKey(item)} className="rounded-lg bg-slate-100 px-3 py-2">
                <Text className="text-xs font-semibold text-slate-700">Revocar</Text>
              </Pressable>
            ) : null}
          </View>
        ))}
        {!loading && apiKeys.length === 0 ? <Text className="text-sm text-slate-500">No hay API keys configuradas.</Text> : null}
      </TenantPanel>
      <TenantPanel title="Configurar webhook">
        <Text className="text-sm text-slate-500">Se enviarán eventos HTTPS con firma HMAC-SHA256 en X-Signature-256.</Text>
        <TextInput accessibilityLabel="URL HTTPS de destino" autoCapitalize="none" keyboardType="url" onChangeText={setWebhookUrl} placeholder="https://tu-sistema.example/webhooks" value={webhookUrl} className="rounded-xl border border-slate-300 px-3.5 py-3" />
        {webhookEvents.map((event) => (
          <Pressable key={event} onPress={() => toggleEvent(event)} className="flex-row items-center gap-2">
            <View className={`h-5 w-5 items-center justify-center rounded border ${selectedEvents.includes(event) ? 'border-blue-700 bg-blue-700' : 'border-slate-300'}`}>
              {selectedEvents.includes(event) ? <Text className="text-xs font-bold text-white">✓</Text> : null}
            </View>
            <Text className="text-sm text-slate-700">{event}</Text>
          </Pressable>
        ))}
        <Pressable disabled={busy || selectedEvents.length === 0} onPress={() => void createWebhook()} className="self-start rounded-xl bg-blue-700 px-4 py-3 disabled:opacity-60">
          <Text className="font-semibold text-white">Guardar webhook</Text>
        </Pressable>
      </TenantPanel>
      <TenantPanel title="Webhooks configurados">
        {loading && webhooks.length === 0 ? <TenantLoading label="Cargando webhooks…" /> : null}
        {webhooks.map((item) => (
          <View key={item.id} className="gap-2 border-b border-slate-100 py-3">
            <Text className="text-sm font-semibold text-slate-900">{item.url}</Text>
            <Text className="text-xs text-slate-500">{item.subscribedEvents.join(', ')}</Text>
            <Text className="text-xs text-slate-500">
              {item.lastDeliveryStatus ?? 'Sin entregas'}{item.lastHttpStatusCode ? ` · HTTP ${item.lastHttpStatusCode}` : ''} · Creado {formatDate(item.createdAtUtc)}
            </Text>
            <Pressable disabled={busy || !item.isActive} onPress={() => void testWebhook(item)} className="self-start rounded-lg bg-slate-100 px-3 py-2 disabled:opacity-50">
              <Text className="text-xs font-semibold text-slate-700">Probar envío</Text>
            </Pressable>
          </View>
        ))}
        {!loading && webhooks.length === 0 ? <Text className="text-sm text-slate-500">No hay webhooks configurados.</Text> : null}
      </TenantPanel>
      <Modal visible={Boolean(secret)} transparent animationType="fade" onRequestClose={() => setSecret(null)}>
        <View className="flex-1 items-center justify-center bg-black/40 p-5">
          <View className="w-full max-w-lg gap-4 rounded-2xl bg-white p-5">
            <Text className="text-lg font-bold text-slate-900">{secret?.title}</Text>
            <Text className="text-sm text-slate-500">Cópialo ahora y guárdalo en un gestor seguro. No volverá a mostrarse.</Text>
            <Text selectable className="rounded-xl bg-slate-100 p-3 font-mono text-sm text-slate-800">{secret?.value}</Text>
            <Pressable onPress={() => setSecret(null)} className="self-end rounded-xl bg-blue-700 px-4 py-3">
              <Text className="font-semibold text-white">Ya lo guardé</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </TenantPage>
  );
}
