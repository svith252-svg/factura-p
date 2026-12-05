import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { TenantLoading, TenantMessage, TenantPage, TenantPanel } from '@/components/tenant/TenantPage';
import { useTenant } from '@/components/tenant/TenantContext';
import { ResponsiveTable } from '@/components/tenant/ResponsiveTable';
import type { ResponsiveTableColumn } from '@/components/tenant/ResponsiveTable.types';
import { CLIENT_DOCUMENT_TYPES, clientSchema } from '@/domain/schemas/masters';
import { apiRequest } from '@/services/api/apiClient';
import type { ClientRecord, PagedResult } from '@/services/api/contracts';
import { canEditClients, useAuthStore } from '@/store/useAuthStore';

type ClientForm = {
  documentType: string;
  documentNumber: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  customFieldsJson: string;
};

const emptyForm: ClientForm = {
  documentType: 'SIN_DOCUMENTO',
  documentNumber: '',
  name: '',
  phone: '',
  email: '',
  address: '',
  notes: '',
  customFieldsJson: '{}',
};

export default function TenantClients() {
  const tenant = useTenant();
  const user = useAuthStore((state) => state.user);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);
  const [query, setQuery] = useState('');
  const [form, setForm] = useState<ClientForm>(emptyForm);
  const [editing, setEditing] = useState<ClientRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await apiRequest<PagedResult<ClientRecord>>('/clients?page=1&pageSize=200');
      setClients(page.items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo cargar el directorio de clientes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('es-PE');
    if (!needle) return clients;
    return clients.filter((client) =>
      `${client.name} ${client.documentNumber ?? ''} ${client.email ?? ''} ${client.phone ?? ''}`
        .toLocaleLowerCase('es-PE')
        .includes(needle),
    );
  }, [clients, query]);

  const update = (key: keyof ClientForm, value: string) => setForm((current) => ({ ...current, [key]: value }));

  const startEdit = (client: ClientRecord) => {
    setEditing(client);
    setForm({
      documentType: client.documentType,
      documentNumber: client.documentNumber ?? '',
      name: client.name,
      phone: client.phone ?? '',
      email: client.email ?? '',
      address: client.address ?? '',
      notes: client.notes ?? '',
      customFieldsJson: client.customFieldsJson ?? '{}',
    });
    setNotice(null);
  };

  const reset = () => {
    setEditing(null);
    setForm(emptyForm);
    setNotice(null);
  };

  const save = async () => {
    setNotice(null);
    let customFields: unknown;
    try {
      customFields = JSON.parse(form.customFieldsJson);
      if (typeof customFields !== 'object' || customFields === null || Array.isArray(customFields)) {
        throw new Error('Los campos del rubro deben ser un objeto JSON.');
      }
    } catch (cause) {
      setNotice({
        message: cause instanceof Error ? cause.message : 'Los campos del rubro deben ser JSON válido.',
        tone: 'error',
      });
      return;
    }
    const parsed = clientSchema.safeParse({
      documentType: form.documentType,
      documentNumber: form.documentNumber || null,
      name: form.name,
      phone: form.phone || null,
      email: form.email || null,
      address: form.address || null,
      notes: form.notes || null,
    });
    if (!parsed.success) {
      setNotice({ message: parsed.error.issues[0]?.message ?? 'Revisa los datos del cliente.', tone: 'error' });
      return;
    }

    setSaving(true);
    try {
      const request = {
        ...parsed.data,
        documentNumber: parsed.data.documentNumber || null,
        phone: parsed.data.phone || null,
        email: parsed.data.email || null,
        address: parsed.data.address || null,
        notes: parsed.data.notes || null,
        customFieldsJson: JSON.stringify(customFields),
      };
      if (editing) {
        await apiRequest(`/clients/${encodeURIComponent(editing.id)}?expectedVersion=${editing.version}`, {
          method: 'PUT',
          body: request,
        });
      } else {
        await apiRequest('/clients', { method: 'POST', body: request });
      }
      setNotice({ message: editing ? 'Cliente actualizado.' : 'Cliente creado.', tone: 'success' });
      setEditing(null);
      setForm(emptyForm);
      await load();
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo guardar el cliente.', tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const canEdit = canEditClients(user);
  const customFieldNames = Object.keys(tenant.customFieldsSchema ?? {});
  const columns: ResponsiveTableColumn<ClientRecord>[] = [
    {
      key: 'name',
      title: 'Cliente',
      render: (client) => (
        <View className="gap-0.5">
          <Text className="text-sm font-semibold text-slate-900">{client.name}</Text>
          <Text className="text-xs text-slate-500">{client.documentType.replaceAll('_', ' ')} {client.documentNumber ?? '—'}</Text>
        </View>
      ),
    },
    {
      key: 'contact',
      title: 'Contacto',
      render: (client) => (
        <View className="gap-0.5">
          <Text className="text-sm text-slate-700">{client.email ?? 'Sin correo'}</Text>
          <Text className="text-xs text-slate-500">{client.phone ?? 'Sin celular'}</Text>
        </View>
      ),
    },
    {
      key: 'address',
      title: 'Dirección',
      render: (client) => <Text className="text-sm text-slate-600">{client.address ?? '—'}</Text>,
    },
    ...(canEdit ? [{
      key: 'actions',
      title: 'Acciones',
      render: (client: ClientRecord) => (
        <Pressable onPress={() => startEdit(client)} className="rounded-lg bg-slate-100 px-3 py-2">
          <Text className="text-xs font-semibold text-slate-700">Editar</Text>
        </Pressable>
      ),
    }] : []),
  ];

  return (
    <TenantPage eyebrow={tenant.company.industryCode} title={tenant.labels.clientPlural || 'Clientes'} description="Contactos y datos complementarios de tu empresa.">
      {error ? <TenantMessage tone="error">{error}</TenantMessage> : null}
      {canEdit ? (
        <TenantPanel title={editing ? 'Editar cliente' : 'Nuevo cliente'}>
          <View className="gap-3">
            <Text className="text-sm font-medium text-slate-700">Tipo de documento</Text>
            <View className="flex-row flex-wrap gap-2">
              {CLIENT_DOCUMENT_TYPES.map((type) => (
                <Pressable
                  key={type}
                  onPress={() => update('documentType', type)}
                  className={`rounded-full border px-3 py-2 ${
                    form.documentType === type ? 'border-blue-700 bg-blue-50' : 'border-slate-200 bg-white'
                  }`}>
                  <Text className={`text-xs font-medium ${form.documentType === type ? 'text-blue-800' : 'text-slate-600'}`}>
                    {type.replaceAll('_', ' ')}
                  </Text>
                </Pressable>
              ))}
            </View>
            {([
              ['Número de documento', 'documentNumber'],
              ['Nombre completo', 'name'],
              ['Celular', 'phone'],
              ['Correo', 'email'],
              ['Dirección', 'address'],
              ['Notas', 'notes'],
            ] as const).map(([label, key]) => (
              <View key={key} className="gap-1">
                <Text className="text-sm font-medium text-slate-700">{label}</Text>
                <TextInput
                  accessibilityLabel={label}
                  autoCapitalize={key === 'email' ? 'none' : 'sentences'}
                  keyboardType={key === 'email' ? 'email-address' : key === 'phone' ? 'phone-pad' : 'default'}
                  maxLength={key === 'name' ? 200 : key === 'address' ? 300 : key === 'notes' ? 1000 : 150}
                  multiline={key === 'notes'}
                  onChangeText={(value) => update(key, value)}
                  value={form[key]}
                  className="rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-slate-900"
                />
              </View>
            ))}
            <View className="gap-1">
              <Text className="text-sm font-medium text-slate-700">
                Campos del rubro{customFieldNames.length ? ` (${customFieldNames.join(', ')})` : ''}
              </Text>
              <TextInput
                accessibilityLabel="Campos del rubro en formato JSON"
                multiline
                onChangeText={(value) => update('customFieldsJson', value)}
                value={form.customFieldsJson}
                className="min-h-24 rounded-xl border border-slate-300 bg-white px-3.5 py-3 font-mono text-slate-900"
              />
            </View>
            {notice ? <TenantMessage tone={notice.tone}>{notice.message}</TenantMessage> : null}
            <View className="flex-row gap-2">
              <Pressable disabled={saving} onPress={() => void save()} className="rounded-xl bg-blue-700 px-4 py-3 disabled:opacity-60">
                <Text className="font-semibold text-white">{saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear cliente'}</Text>
              </Pressable>
              {editing ? (
                <Pressable disabled={saving} onPress={reset} className="rounded-xl bg-slate-100 px-4 py-3">
                  <Text className="font-semibold text-slate-700">Cancelar</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </TenantPanel>
      ) : null}
      <TenantPanel title="Directorio de clientes">
        <TextInput
          accessibilityLabel="Buscar por nombre, documento, correo o celular"
          onChangeText={setQuery}
          placeholder="Buscar por nombre, documento, correo o celular"
          value={query}
          className="rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-slate-900"
        />
        {loading && clients.length === 0 ? <TenantLoading label="Cargando clientes…" /> : null}
        {!loading || clients.length > 0 ? (
          <ResponsiveTable
            rows={filtered}
            columns={columns}
            getRowKey={(client) => client.id}
            label="Directorio de clientes"
            emptyMessage={query ? 'No hay coincidencias.' : 'Aún no hay clientes registrados.'}
          />
        ) : null}
      </TenantPanel>
    </TenantPage>
  );
}
