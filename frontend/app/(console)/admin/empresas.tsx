import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { TenantLoading, TenantMessage, TenantPage, TenantPanel } from '@/components/tenant/TenantPage';
import { ResponsiveTable } from '@/components/tenant/ResponsiveTable';
import type { ResponsiveTableColumn } from '@/components/tenant/ResponsiveTable.types';
import { apiRequest } from '@/services/api/apiClient';
import type { PlatformCompanyPage, PlatformCompanyRecord } from '@/services/api/contracts';
import { useAuthStore } from '@/store/useAuthStore';

const industries = ['CONSTRUCCION', 'SALUD', 'EDUCACION', 'COMERCIO', 'SERVICIOS'];

export default function PlatformCompanies() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const [data, setData] = useState<PlatformCompanyPage | null>(null);
  const [name, setName] = useState('');
  const [industryCode, setIndustryCode] = useState(industries[0] ?? 'COMERCIO');
  const [planCode, setPlanCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await apiRequest<PlatformCompanyPage>('/admin/companies?page=1&pageSize=100'));
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudieron cargar las empresas.', tone: 'error' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.platformRole === 'PlatformAdmin') void load();
    else setLoading(false);
  }, [load, user?.platformRole]);

  const create = async () => {
    if (!name.trim() || !planCode.trim()) {
      setNotice({ message: 'Completa el nombre y el código de plan.', tone: 'error' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest('/admin/companies', { method: 'POST', body: { name: name.trim(), industryCode, planCode: planCode.trim() } });
      setName('');
      setNotice({ message: 'Empresa registrada. Completa su configuración de onboarding antes de operar.', tone: 'success' });
      await load();
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo crear la empresa.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (company: PlatformCompanyRecord) => {
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`/admin/companies/${encodeURIComponent(company.id)}`, {
        method: 'PATCH',
        body: { isActive: company.status === 'SUSPENDIDA', industryCode: null, planCode: null },
      });
      setNotice({ message: company.status === 'SUSPENDIDA' ? 'Empresa reactivada.' : 'Empresa suspendida.', tone: 'success' });
      await load();
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo actualizar la empresa.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  if (user?.platformRole !== 'PlatformAdmin') {
    return (
      <TenantPage title="Acceso restringido">
        <TenantMessage tone="error">La administración de plataforma requiere el rol Administrador de plataforma.</TenantMessage>
        <Pressable onPress={() => router.back()} className="self-start rounded-lg bg-slate-100 px-4 py-2.5">
          <Text className="font-semibold text-slate-700">Volver</Text>
        </Pressable>
      </TenantPage>
    );
  }

  const columns: ResponsiveTableColumn<PlatformCompanyRecord>[] = [
    { key: 'company', title: 'Empresa', render: (company) => <Text className="text-sm font-semibold text-slate-900">{company.name}</Text> },
    { key: 'industry', title: 'Rubro', render: (company) => <Text className="text-sm text-slate-700">{company.industryCode}</Text> },
    { key: 'plan', title: 'Plan', render: (company) => <Text className="text-sm text-slate-700">{company.planCode || '—'}</Text> },
    { key: 'status', title: 'Estado', render: (company) => <Text className="text-sm text-slate-700">{company.status}</Text> },
    {
      key: 'actions',
      title: 'Acciones',
      render: (company) => (
        <Pressable disabled={busy} onPress={() => void toggle(company)} className="rounded-lg bg-slate-100 px-3 py-2 disabled:opacity-50">
          <Text className="text-xs font-semibold text-slate-700">{company.status === 'SUSPENDIDA' ? 'Reactivar' : 'Suspender'}</Text>
        </Pressable>
      ),
    },
  ];

  return (
    <TenantPage eyebrow="Administración de plataforma" title="Empresas" description="Vista global protegida por el rol Administrador de plataforma.">
      {notice ? <TenantMessage tone={notice.tone}>{notice.message}</TenantMessage> : null}
      <View className="flex-row flex-wrap gap-2">
        <AdminLink title="Cola SUNAT" onPress={() => router.push('/(console)/admin/cola-sunat' as never)} />
        <AdminLink title="Certificados próximos a vencer" onPress={() => router.push('/(console)/admin/certificados' as never)} />
      </View>
      <TenantPanel title="Registrar empresa">
        <TextInput accessibilityLabel="Nombre" maxLength={200} onChangeText={setName} placeholder="Nombre de la empresa" value={name} className="rounded-xl border border-slate-300 px-3.5 py-3" />
        <Text className="text-sm font-medium text-slate-700">Rubro</Text>
        <View className="flex-row flex-wrap gap-2">
          {industries.map((item) => (
            <Pressable key={item} onPress={() => setIndustryCode(item)} className={`rounded-full px-3 py-2 ${industryCode === item ? 'bg-blue-700' : 'bg-slate-100'}`}>
              <Text className={`text-xs font-semibold ${industryCode === item ? 'text-white' : 'text-slate-600'}`}>{item}</Text>
            </Pressable>
          ))}
        </View>
        <TextInput accessibilityLabel="Código de plan" maxLength={50} onChangeText={setPlanCode} placeholder="Código de plan" value={planCode} className="rounded-xl border border-slate-300 px-3.5 py-3" />
        <Pressable disabled={busy} onPress={() => void create()} className="self-start rounded-xl bg-blue-700 px-4 py-3 disabled:opacity-60">
          <Text className="font-semibold text-white">Crear empresa</Text>
        </Pressable>
      </TenantPanel>
      <TenantPanel title={`Empresas registradas${data ? ` · ${data.totalCount}` : ''}`}>
        {loading && !data ? <TenantLoading label="Cargando empresas…" /> : null}
        {data ? (
          <ResponsiveTable
            rows={data.items}
            columns={columns}
            getRowKey={(company) => company.id}
            label="Empresas registradas"
            emptyMessage="No hay empresas registradas."
          />
        ) : null}
      </TenantPanel>
    </TenantPage>
  );
}

function AdminLink({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} className="rounded-lg bg-slate-100 px-3 py-2.5">
      <Text className="text-xs font-semibold text-slate-700">{title}</Text>
    </Pressable>
  );
}
