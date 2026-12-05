import { usePathname, useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/AppIcon';
import { useAuthStore } from '@/store/useAuthStore';

const navigation = [
  { title: 'Inicio', path: 'inicio', icon: 'home' },
  { title: 'Emitir comprobante', path: 'emitir', icon: 'receipt' },
  { title: 'Comprobantes', path: 'comprobantes', icon: 'file-document' },
  { title: 'Clientes', path: 'clientes', icon: 'account-group' },
  { title: 'Caja', path: 'caja', icon: 'cash' },
  { title: 'Configuración', path: 'configuracion', icon: 'cog' },
] as const;

export function TenantNavigation({ slug, children }: { slug: string; children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const desktop = width >= 1024;
  const router = useRouter();
  const pathname = usePathname();
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);

  const goTo = (path: string) => {
    router.push(`/(console)/e/${encodeURIComponent(slug)}/${path}` as never);
  };

  const navItem = (item: (typeof navigation)[number], compact = false) => {
    const active = pathname.includes(`/${item.path}`);
    return (
      <Pressable
        key={item.path}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        onPress={() => goTo(item.path)}
        className={`flex-row items-center gap-3 rounded-xl px-3 py-2.5 ${
          active ? 'bg-blue-600' : 'active:bg-slate-100'
        } ${compact ? 'flex-1 justify-center' : ''}`}>
        <AppIcon name={item.icon} size={19} color={active ? '#FFFFFF' : '#64748B'} />
        {!compact ? (
          <Text className={`text-sm ${active ? 'font-semibold text-white' : 'text-slate-600'}`}>
            {item.title}
          </Text>
        ) : null}
      </Pressable>
    );
  };

  const brand = (
    <View className="flex-row items-center gap-3 px-5 py-5">
      <View className="h-10 w-10 items-center justify-center rounded-xl bg-blue-600">
        <AppIcon name="receipt" size={21} color="#FFFFFF" />
      </View>
      <View className="flex-1">
        <Text className="text-base font-bold tracking-tight text-slate-900">Factura-P</Text>
        <Text className="text-xs text-slate-500" numberOfLines={1}>
          {user?.companyName ?? 'Gestión empresarial'}
        </Text>
      </View>
    </View>
  );

  if (desktop) {
    return (
      <SafeAreaView className="flex-1 flex-row bg-slate-50" edges={['top', 'bottom']}>
        <View className="w-64 border-r border-slate-200 bg-white">
          {brand}
          <ScrollView className="flex-1 px-3">
            <Text className="mb-2 mt-4 px-3 text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Empresa
            </Text>
            <View className="gap-1">{navigation.map((item) => navItem(item))}</View>
            <Pressable
              onPress={() => router.push('/(auth)/empresas' as never)}
              className="mt-4 flex-row items-center gap-3 rounded-xl px-3 py-2.5 active:bg-slate-100">
              <AppIcon name="swap-horizontal" size={19} color="#64748B" />
              <Text className="text-sm text-slate-600">Cambiar empresa</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/(tabs)' as never)}
              className="mt-1 flex-row items-center gap-3 rounded-xl px-3 py-2.5 active:bg-slate-100">
              <AppIcon name="cellphone" size={19} color="#64748B" />
              <Text className="text-sm text-slate-600">Operación móvil offline</Text>
            </Pressable>
            {user?.platformRole === 'PlatformAdmin' ? (
              <Pressable
                onPress={() => router.push('/(console)/admin/empresas' as never)}
                className="mt-1 flex-row items-center gap-3 rounded-xl px-3 py-2.5 active:bg-slate-100">
                <AppIcon name="shield-account" size={19} color="#64748B" />
                <Text className="text-sm text-slate-600">Administración de plataforma</Text>
              </Pressable>
            ) : null}
          </ScrollView>
          <View className="border-t border-slate-200 p-4">
            <Text className="text-sm font-semibold text-slate-800" numberOfLines={1}>
              {user?.fullName ?? 'Usuario'}
            </Text>
            <Text className="text-xs text-slate-500">Rol de empresa: {user?.role ?? ''}</Text>
            {user?.platformRole === 'PlatformAdmin' ? (
              <Text className="text-xs font-medium text-blue-700">Rol de plataforma: Administrador</Text>
            ) : null}
            <Pressable
              onPress={() => void logout()}
              className="mt-3 flex-row items-center gap-2 rounded-lg px-2 py-2 active:bg-red-50">
              <AppIcon name="logout" size={17} color="#DC2626" />
              <Text className="text-sm font-medium text-red-700">Cerrar sesión</Text>
            </Pressable>
          </View>
        </View>
        <View className="flex-1">{children}</View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-slate-50" edges={['top', 'bottom']}>
      <View className="flex-1">
        <View className="border-b border-slate-200 bg-white">{brand}</View>
        <View className="flex-1">{children}</View>
        <View className="flex-row border-t border-slate-200 bg-white px-2 py-2">
          {navigation.slice(0, 4).map((item) => navItem(item, true))}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: pathname.includes('/mas') }}
            onPress={() => goTo('mas')}
            className={`flex-1 items-center justify-center rounded-xl px-3 py-2.5 ${pathname.includes('/mas') ? 'bg-blue-600' : ''}`}>
            <AppIcon name="dots-horizontal" size={19} color={pathname.includes('/mas') ? '#FFFFFF' : '#64748B'} />
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}
