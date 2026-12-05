import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { TenantLoading, TenantMessage, TenantPage, TenantPanel, formatDate } from '@/components/tenant/TenantPage';
import { ResponsiveTable } from '@/components/tenant/ResponsiveTable';
import type { ResponsiveTableColumn } from '@/components/tenant/ResponsiveTable.types';
import { apiRequest } from '@/services/api/apiClient';
import type { SunatQueueRecord } from '@/services/api/contracts';
import { useAuthStore } from '@/store/useAuthStore';

export default function SunatQueueAdmin() {
  const router = useRouter();
  const isPlatformAdmin = useAuthStore((state) => state.user?.platformRole === 'PlatformAdmin');
  const [items, setItems] = useState<SunatQueueRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await apiRequest<SunatQueueRecord[]>('/admin/sunat-queue'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo cargar la cola SUNAT.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isPlatformAdmin) void load();
    else setLoading(false);
  }, [isPlatformAdmin, load]);

  if (!isPlatformAdmin) {
    return <TenantPage title="Acceso restringido"><TenantMessage tone="error">La administración de plataforma requiere el rol Administrador de plataforma.</TenantMessage></TenantPage>;
  }

  const columns: ResponsiveTableColumn<SunatQueueRecord>[] = [
    {
      key: 'company',
      title: 'Empresa',
      render: (item) => <Text className="text-sm font-semibold text-slate-900">{item.companyName}</Text>,
    },
    {
      key: 'action',
      title: 'Acción',
      render: (item) => <Text className="text-sm text-slate-700">{item.action}</Text>,
    },
    {
      key: 'status',
      title: 'Estado',
      render: (item) => <Text className="text-sm text-slate-700">{item.status}</Text>,
    },
    {
      key: 'attempts',
      title: 'Intentos',
      render: (item) => <Text className="text-sm text-slate-700">{item.attempts}/{item.maxAttempts}</Text>,
    },
    {
      key: 'next',
      title: 'Próximo intento',
      render: (item) => <Text className="text-sm text-slate-600">{item.nextAttemptAtUtc ? formatDate(item.nextAttemptAtUtc) : '—'}</Text>,
    },
    {
      key: 'error',
      title: 'Último error',
      render: (item) => <Text className="max-w-80 text-xs text-red-700">{item.lastErrorCode ?? ''} {item.lastErrorMessage ?? ''}</Text>,
    },
  ];

  return (
    <TenantPage eyebrow="Administración de plataforma" title="Cola SUNAT" description="Mensajes pendientes, reintentos y fallos de envío fiscal.">
      <Pressable onPress={() => router.push('/(console)/admin/empresas' as never)} className="self-start rounded-lg bg-slate-100 px-3 py-2">
        <Text className="text-xs font-semibold text-slate-700">Volver a empresas</Text>
      </Pressable>
      {error ? <TenantMessage tone="error">{error}</TenantMessage> : null}
      <TenantPanel title="Mensajes en cola">
        {loading && items.length === 0 ? <TenantLoading label="Cargando cola…" /> : null}
        {!loading || items.length > 0 ? (
          <ResponsiveTable
            rows={items}
            columns={columns}
            getRowKey={(item) => item.messageId}
            label="Mensajes en cola SUNAT"
            emptyMessage="No hay mensajes en la cola."
          />
        ) : null}
      </TenantPanel>
    </TenantPage>
  );
}
