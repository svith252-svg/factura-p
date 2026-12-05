import { Redirect, Slot, usePathname, useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/AppIcon';
import { useAuthStore } from '@/store/useAuthStore';

const navigation = [
  { path: 'empresas', label: 'Empresas', icon: 'domain' },
  { path: 'cola-sunat', label: 'Cola SUNAT', icon: 'cloud-sync' },
  { path: 'certificados', label: 'Certificados .pfx', icon: 'certificate' },
] as const;

export default function PlatformAdminLayout() {
  const pathname = usePathname();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const desktop = width >= 1024;
  const isHydrated = useAuthStore((state) => state.isHydrated);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);

  if (!isHydrated) {
    return (
      <View className="flex-1 items-center justify-center bg-slate-50">
        <Text className="text-sm text-slate-500">Verificando el acceso a la plataforma…</Text>
      </View>
    );
  }
  if (!isAuthenticated) return <Redirect href="/(auth)/login" />;
  if (user?.platformRole !== 'PlatformAdmin') {
    const company = user?.companies?.find((item) => item.companyId === user.companyId);
    return company?.slug
      ? <Redirect href={`/(console)/e/${encodeURIComponent(company.slug)}/inicio` as never} />
      : <Redirect href="/(auth)/login" />;
  }

  const goTo = (path: string) => router.push(`/(console)/admin/${path}` as never);
  const brand = (
    <View className="flex-row items-center gap-3 px-5 py-5">
      <View className="h-10 w-10 items-center justify-center rounded-xl bg-blue-700">
        <AppIcon name="shield-account" size={21} color="#FFFFFF" />
      </View>
      <View className="flex-1">
        <Text className="text-base font-bold text-slate-900">Factura-P</Text>
        <Text className="text-xs text-slate-500">Administración de plataforma</Text>
      </View>
    </View>
  );
  const navItem = (item: (typeof navigation)[number], compact = false) => {
    const active = pathname.includes(`/${item.path}`);
    return (
      <Pressable
        key={item.path}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        onPress={() => goTo(item.path)}
        className={`flex-row items-center gap-3 rounded-xl px-3 py-2.5 ${active ? 'bg-blue-700' : 'active:bg-slate-100'} ${compact ? 'flex-1 justify-center' : ''}`}>
        <AppIcon name={item.icon} size={19} color={active ? '#FFFFFF' : '#64748B'} />
        {!compact ? (
          <Text className={`text-sm ${active ? 'font-semibold text-white' : 'text-slate-600'}`}>
            {item.label}
          </Text>
        ) : null}
      </Pressable>
    );
  };
  const sidebar = (
    <View className="w-64 border-r border-slate-200 bg-white">
      {brand}
      <ScrollView className="flex-1 px-3">
        <Text className="mb-2 mt-4 px-3 text-[10px] font-bold uppercase tracking-widest text-slate-400">
          Plataforma
        </Text>
        <View className="gap-1">{navigation.map((item) => navItem(item))}</View>
        {user.companies.length ? (
          <Pressable
            onPress={() => router.push('/(auth)/empresas' as never)}
            className="mt-4 rounded-xl px-3 py-2.5 active:bg-slate-100">
            <Text className="text-sm text-slate-600">Ir a mis empresas</Text>
          </Pressable>
        ) : null}
      </ScrollView>
      <View className="border-t border-slate-200 p-4">
        <Text className="text-sm font-semibold text-slate-800" numberOfLines={1}>{user.fullName}</Text>
        <Text className="text-xs text-slate-500">Administrador de plataforma</Text>
        <Pressable
          onPress={() => void logout().finally(() => router.replace('/(auth)/login'))}
          className="mt-3 rounded-lg px-2 py-2 active:bg-red-50">
          <Text className="text-sm font-medium text-red-700">Cerrar sesión</Text>
        </Pressable>
      </View>
    </View>
  );

  if (desktop) {
    return (
      <SafeAreaView className="flex-1 flex-row bg-slate-50" edges={['top', 'bottom']}>
        {sidebar}
        <View className="flex-1">
          <View className="border-b border-slate-200 bg-white px-8 py-4">
            <Text className="text-sm font-semibold text-slate-800">Administración de plataforma</Text>
          </View>
          <Slot />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-slate-50" edges={['top', 'bottom']}>
      <View className="flex-row items-center justify-between border-b border-slate-200 bg-white pr-4">
        {brand}
        <Pressable
          accessibilityRole="button"
          onPress={() => void logout().finally(() => router.replace('/(auth)/login'))}
          className="rounded-lg px-2 py-2">
          <Text className="text-xs font-medium text-red-700">Salir</Text>
        </Pressable>
      </View>
      <View className="flex-1"><Slot /></View>
      <View className="flex-row border-t border-slate-200 bg-white px-2 py-2">
        {navigation.map((item) => navItem(item, true))}
      </View>
    </SafeAreaView>
  );
}
