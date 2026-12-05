import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { TenantPage, TenantPanel } from '@/components/tenant/TenantPage';
import { useTenant } from '@/components/tenant/TenantContext';
import { useAuthStore } from '@/store/useAuthStore';

const sections = [
  { label: 'Caja y cobros', path: 'caja' },
  { label: 'Configuración', path: 'configuracion' },
  { label: 'Primeros pasos', path: 'primeros-pasos' },
  { label: 'Herramientas del rubro', path: 'rubro' },
];

export default function TenantMore() {
  const tenant = useTenant();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const goTo = (path: string) => router.push(`/(console)/e/${encodeURIComponent(tenant.company.slug)}/${path}` as never);

  return (
    <TenantPage title="Más opciones" description="Accesos a herramientas y administración de tu empresa.">
      <TenantPanel title="Operación y administración">
        <View className="gap-2">
          {sections.map(({ label, path }) => (
            <Pressable key={path} onPress={() => goTo(path)} className="flex-row items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
              <Text className="text-sm font-medium text-slate-800">{label}</Text>
              <Text className="text-slate-400">›</Text>
            </Pressable>
          ))}
          <Pressable onPress={() => router.push('/(tabs)' as never)} className="flex-row items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
            <View className="flex-1 gap-0.5">
              <Text className="text-sm font-medium text-slate-800">Operación móvil offline</Text>
              <Text className="text-xs text-slate-500">Presupuestos, catálogo y sincronización local</Text>
            </View>
            <Text className="text-slate-400">›</Text>
          </Pressable>
          {(user?.companies?.length ?? 0) > 1 ? (
            <Pressable onPress={() => router.push('/(auth)/empresas' as never)} className="rounded-xl bg-slate-50 px-4 py-3">
              <Text className="text-sm font-medium text-slate-800">Cambiar empresa</Text>
            </Pressable>
          ) : null}
          {user?.platformRole === 'PlatformAdmin' ? (
            <Pressable onPress={() => router.push('/(console)/admin/empresas' as never)} className="rounded-xl bg-slate-50 px-4 py-3">
              <Text className="text-sm font-medium text-slate-800">Administración de plataforma</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={() => void logout()} className="rounded-xl bg-red-50 px-4 py-3">
            <Text className="text-sm font-semibold text-red-700">Cerrar sesión</Text>
          </Pressable>
        </View>
      </TenantPanel>
    </TenantPage>
  );
}
