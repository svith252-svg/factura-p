import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { TenantLoading, TenantMessage, TenantPage, TenantPanel } from '@/components/tenant/TenantPage';
import { useTenant } from '@/components/tenant/TenantContext';
import { apiRequest } from '@/services/api/apiClient';
import type { DocumentSeriesRecord, FiscalConfigRecord, FinancialAccountRecord, PagedResult } from '@/services/api/contracts';

interface ReadinessData {
  fiscal: FiscalConfigRecord;
  series: DocumentSeriesRecord[];
  accounts: FinancialAccountRecord[];
}

export default function FirstSteps() {
  const tenant = useTenant();
  const router = useRouter();
  const [data, setData] = useState<ReadinessData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [fiscal, seriesPage, accounts] = await Promise.all([
        apiRequest<FiscalConfigRecord>('/fiscal/config'),
        apiRequest<PagedResult<DocumentSeriesRecord>>('/settings/document-series?page=1&pageSize=200'),
        apiRequest<FinancialAccountRecord[]>('/cashflow/accounts'),
      ]);
      setData({ fiscal, series: seriesPage.items, accounts });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo cargar el checklist.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const steps = [
    { title: 'Registra tu empresa', detail: 'RUC y rubro de la empresa activa.', done: Boolean(tenant.company.id), path: null },
    {
      title: 'Configura firma y conexión SUNAT',
      detail: 'Carga el certificado digital y configura las credenciales SOL.',
      done: Boolean(data?.fiscal.hasSolUser && data.fiscal.hasSolPassword && data.fiscal.hasCertificate),
      path: 'configuracion/sunat',
    },
    {
      title: 'Verifica tus series y cuentas de cobro',
      detail: 'Revisa series activas y al menos una cuenta receptora.',
      done: Boolean(data?.series.some((series) => series.isActive) && data.accounts.some((account) => account.isActive)),
      path: 'configuracion/series',
    },
    { title: 'Conecta tu sistema por API', detail: 'Opcional: crea API keys y configura webhooks.', done: true, path: 'configuracion/integraciones' },
  ];
  const completed = steps.filter((step) => step.done).length;
  const nextStep = steps.findIndex((step) => !step.done);

  return (
    <TenantPage eyebrow="Configuración guiada" title="Primeros pasos" description="Completa la configuración esencial de tu empresa. La conexión de API es opcional.">
      {error ? <TenantMessage tone="error">{error}</TenantMessage> : null}
      {loading && !data ? <TenantLoading label="Consultando configuración…" /> : null}
      <TenantPanel title={`Progreso · ${completed} de ${steps.length} pasos`}>
        <View className="gap-1">
          {steps.map((step, index) => {
            const isNext = index === nextStep;
            return (
              <View key={step.title} className="flex-row items-start gap-3 border-b border-slate-100 py-4">
                <View className={`h-7 w-7 items-center justify-center rounded-full ${step.done ? 'bg-emerald-100' : isNext ? 'bg-blue-100' : 'bg-slate-100'}`}>
                  <Text className={`text-xs font-bold ${step.done ? 'text-emerald-800' : isNext ? 'text-blue-800' : 'text-slate-500'}`}>{step.done ? '✓' : index + 1}</Text>
                </View>
                <View className="flex-1 gap-1">
                  <Text className="text-sm font-semibold text-slate-900">{step.title}</Text>
                  <Text className="text-xs text-slate-500">{step.detail}</Text>
                  {index === 0 ? <Text className="text-xs text-slate-500">{tenant.company.name} · RUC {tenant.company.ruc}</Text> : null}
                  {index === 1 && data ? <Text className="text-xs text-slate-500">SOL {data.fiscal.hasSolUser && data.fiscal.hasSolPassword ? 'configurado' : 'pendiente'} · Certificado {data.fiscal.hasCertificate ? 'cargado' : 'pendiente'}</Text> : null}
                  {index === 2 && data ? <Text className="text-xs text-slate-500">{data.series.filter((series) => series.isActive).length} series activas · {data.accounts.filter((account) => account.isActive).length} cuentas activas</Text> : null}
                </View>
                {step.path && !step.done ? (
                  <Pressable
                    onPress={() => router.push(`/(console)/e/${encodeURIComponent(tenant.company.slug)}/${step.path}` as never)}
                    className={`rounded-lg px-3 py-2 ${isNext ? 'bg-blue-700' : 'bg-slate-100'}`}>
                    <Text className={`text-xs font-semibold ${isNext ? 'text-white' : 'text-slate-700'}`}>Ir</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </View>
      </TenantPanel>
      {!loading && completed === steps.length ? <TenantMessage tone="success">Tu configuración esencial está lista.</TenantMessage> : null}
    </TenantPage>
  );
}
