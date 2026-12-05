import { Slot, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { TenantContext } from '@/components/tenant/TenantContext';
import { TenantNavigation } from '@/components/tenant/TenantNavigation';
import { AppIcon } from '@/components/ui/AppIcon';
import { useTenantBootstrap } from '@/hooks/useTenantBootstrap';
import { useAuthStore } from '@/store/useAuthStore';

export default function TenantLayout() {
  const { slug: rawSlug } = useLocalSearchParams<{ slug: string }>();
  const slug = Array.isArray(rawSlug) ? rawSlug[0] : rawSlug;
  const user = useAuthStore((state) => state.user);
  const switchCompany = useAuthStore((state) => state.switchCompany);
  const router = useRouter();
  const membership = useMemo(
    () => user?.companies?.find((company) => company.slug === slug),
    [slug, user],
  );
  const [switchError, setSwitchError] = useState<string | null>(null);
  const isActiveCompany = Boolean(membership && membership.companyId === user?.companyId);
  const bootstrap = useTenantBootstrap(isActiveCompany);

  useEffect(() => {
    if (!slug || !user) return;
    if (!membership) {
      setSwitchError('No tienes acceso a esta empresa.');
      return;
    }
    if (membership.companyId !== user.companyId) {
      let active = true;
      setSwitchError(null);
      switchCompany(membership.companyId).catch((cause: unknown) => {
        if (active) {
          setSwitchError(cause instanceof Error ? cause.message : 'No se pudo cambiar de empresa.');
        }
      });
      return () => {
        active = false;
      };
    }
  }, [membership, slug, switchCompany, user]);

  if (switchError || bootstrap.error) {
    return (
      <View className="flex-1 items-center justify-center bg-slate-50 p-6">
        <View className="w-full max-w-md items-center gap-3 rounded-2xl border border-slate-200 bg-white p-7">
          <AppIcon name="alert-circle" size={28} color="#DC2626" />
          <Text className="text-center text-base font-semibold text-slate-900">
            {switchError ?? bootstrap.error}
          </Text>
          <Pressable
            onPress={() => router.replace('/(auth)/empresas' as never)}
            className="rounded-xl bg-blue-700 px-5 py-3">
            <Text className="font-semibold text-white">Volver a mis empresas</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (!membership || !bootstrap.data || bootstrap.isLoading) {
    return (
      <View className="flex-1 items-center justify-center gap-3 bg-slate-50">
        <ActivityIndicator size="large" color="#1D4ED8" />
        <Text className="text-sm text-slate-500">Cargando espacio de trabajo…</Text>
      </View>
    );
  }

  return (
    <TenantNavigation slug={slug}>
      <TenantContext.Provider value={bootstrap.data}>
        <Slot />
      </TenantContext.Provider>
    </TenantNavigation>
  );
}
