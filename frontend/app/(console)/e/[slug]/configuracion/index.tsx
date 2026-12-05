import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { TenantPage, TenantPanel } from '@/components/tenant/TenantPage';
import { useTenant } from '@/components/tenant/TenantContext';

const sections = [
  { title: 'SUNAT y certificado', detail: 'Entorno, credenciales SOL y certificado digital.', path: 'sunat' },
  { title: 'Series de comprobantes', detail: 'Series electrónicas y correlativos.', path: 'series' },
  { title: 'Usuarios y permisos', detail: 'Cuentas y roles de la empresa.', path: 'usuarios' },
  { title: 'Integraciones', detail: 'API keys y destinos de webhooks.', path: 'integraciones' },
] as const;

export default function CompanySettings() {
  const tenant = useTenant();
  const router = useRouter();

  return (
    <TenantPage eyebrow="Administración" title="Configuración" description={`Ajustes de ${tenant.company.name}.`}>
      <TenantPanel title="Empresa">
        <View className="gap-1">
          <Text className="text-sm font-semibold text-slate-900">{tenant.company.name}</Text>
          <Text className="text-sm text-slate-600">RUC {tenant.company.ruc} · {tenant.company.industryCode}</Text>
          <Text className="text-xs text-slate-500">Ambiente fiscal {tenant.company.sunatEnvironment}</Text>
        </View>
      </TenantPanel>
      <View className="gap-3">
        {sections.map((section) => (
          <Pressable
            key={section.path}
            onPress={() => router.push(`/(console)/e/${encodeURIComponent(tenant.company.slug)}/configuracion/${section.path}` as never)}
            className="flex-row items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 active:border-blue-400">
            <View className="flex-1 gap-1">
              <Text className="text-sm font-semibold text-slate-900">{section.title}</Text>
              <Text className="text-xs text-slate-500">{section.detail}</Text>
            </View>
            <Text className="text-lg text-slate-400">›</Text>
          </Pressable>
        ))}
      </View>
    </TenantPage>
  );
}
