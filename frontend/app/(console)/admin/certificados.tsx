import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { TenantLoading, TenantMessage, TenantPage, TenantPanel, formatDate } from '@/components/tenant/TenantPage';
import { ResponsiveTable } from '@/components/tenant/ResponsiveTable';
import type { ResponsiveTableColumn } from '@/components/tenant/ResponsiveTable.types';
import { apiRequest } from '@/services/api/apiClient';
import type { ExpiringCertificateRecord } from '@/services/api/contracts';
import { useAuthStore } from '@/store/useAuthStore';

export default function ExpiringCertificatesAdmin() {
  const router = useRouter();
  const isPlatformAdmin = useAuthStore((state) => state.user?.platformRole === 'PlatformAdmin');
  const [items, setItems] = useState<ExpiringCertificateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await apiRequest<ExpiringCertificateRecord[]>('/admin/certificates/expiring'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudieron cargar los certificados.');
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

  const columns: ResponsiveTableColumn<ExpiringCertificateRecord>[] = [
    { key: 'company', title: 'Empresa', render: (item) => <Text className="text-sm font-semibold text-slate-900">{item.companyName}</Text> },
    { key: 'ruc', title: 'RUC', render: (item) => <Text className="text-sm text-slate-700">{item.ruc}</Text> },
    { key: 'environment', title: 'Ambiente', render: (item) => <Text className="text-sm text-slate-700">{item.environment}</Text> },
    { key: 'expires', title: 'Vencimiento', render: (item) => <Text className="text-sm text-slate-700">{formatDate(item.expiresAtUtc)}</Text> },
    {
      key: 'remaining',
      title: 'Días restantes',
      render: (item) => <Text className={`text-sm font-medium ${item.daysRemaining <= 30 ? 'text-red-700' : 'text-slate-700'}`}>{item.daysRemaining}</Text>,
    },
  ];

  return (
    <TenantPage eyebrow="Administración de plataforma" title="Certificados próximos a vencer" description="Vigencia de certificados digitales de las empresas registradas.">
      <Pressable onPress={() => router.push('/(console)/admin/empresas' as never)} className="self-start rounded-lg bg-slate-100 px-3 py-2">
        <Text className="text-xs font-semibold text-slate-700">Volver a empresas</Text>
      </Pressable>
      {error ? <TenantMessage tone="error">{error}</TenantMessage> : null}
      <TenantPanel title="Certificados">
        {loading && items.length === 0 ? <TenantLoading label="Cargando certificados…" /> : null}
        {!loading || items.length > 0 ? (
          <ResponsiveTable rows={items} columns={columns} getRowKey={(item) => item.companyId} label="Certificados próximos a vencer" emptyMessage="No hay certificados próximos a vencer." />
        ) : null}
      </TenantPanel>
    </TenantPage>
  );
}
