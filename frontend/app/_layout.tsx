import '../global.css';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text as NativeText, View } from 'react-native';
import { PaperProvider, Text } from 'react-native-paper';
import 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/AppIcon';
import { runDatabaseMigrations } from '@/database/client';
import { attachSyncListeners } from '@/services/sync/syncEngine';
import { useAuthStore } from '@/store/useAuthStore';
import { useSyncStore } from '@/store/useSyncStore';
import { PALETA, TEMA_PAPER } from '@/tema/paleta';

export { ErrorBoundary } from 'expo-router';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [initAttempt, setInitAttempt] = useState(0);

  const hydrate = useAuthStore((s) => s.hydrate);
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);
  const setOnline = useSyncStore((s) => s.setOnline);
  const refreshCounts = useSyncStore((s) => s.refreshCounts);
  const syncNow = useSyncStore((s) => s.syncNow);

  const segments = useSegments();
  const router = useRouter();

  const retryInit = useCallback(() => {
    setDbError(null);
    setDbReady(false);
    setInitAttempt((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await runDatabaseMigrations();
        await hydrate();
        await refreshCounts();
        if (active) setDbReady(true);
      } catch (err) {
        console.error('[Error BD local]', err);
        if (active) {
          const message =
            err instanceof Error && err.message
              ? err.message
              : typeof err === 'string' && err
                ? err
                : 'No se pudo inicializar la base de datos local.';
          setDbError(message);
        }
      } finally {
        await SplashScreen.hideAsync();
      }
    })();

    return () => {
      active = false;
    };
  }, [hydrate, refreshCounts, initAttempt]);

  useEffect(() => {
    if (!dbReady) return;
    return attachSyncListeners({
      onConnectivityChange: (online) => setOnline(online),
      onForeground: () => {
        if (useAuthStore.getState().isAuthenticated) {
          void syncNow();
        }
      },
    });
  }, [dbReady, setOnline, syncNow]);

  useEffect(() => {
    if (!dbReady || !isHydrated) return;
    const inAuthGroup = segments[0] === '(auth)';
    const publicRoute = String(segments[0] ?? '') === 'pago';
    const authRoute = String(segments[1] ?? '');

    if (!isAuthenticated && !inAuthGroup && !publicRoute) {
      router.replace('/(auth)/login');
    } else if (isAuthenticated && inAuthGroup && authRoute !== 'empresas') {
      const company =
        user?.companies?.find((membership) => membership.isDefault) ?? user?.companies?.[0];
      if (user?.platformRole === 'PlatformAdmin' && (user?.companies?.length ?? 0) === 0) {
        router.replace('/(console)/admin/empresas' as never);
      } else if ((user?.companies?.length ?? 0) > 1) {
        router.replace('/(auth)/empresas' as never);
      } else if (company?.slug) {
        router.replace(`/(console)/e/${encodeURIComponent(company.slug)}/inicio` as never);
        void syncNow();
      } else {
        router.replace('/(tabs)');
        void syncNow();
      }
    }
  }, [dbReady, isHydrated, isAuthenticated, segments, router, syncNow, user]);

  if (dbError) {
    return (
      <SafeAreaProvider key="db-error">
        <View className="flex-1 bg-slate-100 items-center justify-center p-6">
          <View className="w-full max-w-md bg-white rounded-2xl border border-red-200 p-7 shadow-sm items-center gap-3">
            <View className="w-12 h-12 rounded-2xl bg-red-50 border border-red-100 items-center justify-center">
              <AppIcon name="alert-circle" size={24} color={PALETA.peligro} />
            </View>
            <NativeText className="text-lg font-bold text-slate-900 text-center">
              Error al iniciar la base de datos local
            </NativeText>
            <NativeText className="text-sm text-slate-600 text-center">{dbError}</NativeText>
            <Pressable
              onPress={retryInit}
              accessibilityRole="button"
              className="mt-2 rounded-xl bg-blue-700 px-5 py-2.5 active:bg-blue-800">
              <NativeText className="text-sm font-semibold text-white">Reintentar</NativeText>
            </Pressable>
          </View>
        </View>
      </SafeAreaProvider>
    );
  }

  if (!dbReady || !isHydrated) {
    return (
      <SafeAreaProvider key="db-loading">
        <View className="flex-1 bg-slate-100 items-center justify-center p-6">
          <View className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 p-7 shadow-sm items-center gap-3">
            <View className="w-12 h-12 rounded-2xl bg-[#0B1F3A] items-center justify-center mb-1">
              <AppIcon name="building" size={24} color="#FFFFFF" />
            </View>
            <ActivityIndicator size="large" color={PALETA.primario} />
            <Text variant="titleSmall" className="font-bold text-slate-900">
              Factura-P
            </Text>
            <Text variant="bodySmall" className="text-slate-500 text-center">
              Inicializando almacenamiento local...
            </Text>
          </View>
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <PaperProvider theme={TEMA_PAPER} settings={{ icon: (props) => <AppIcon {...props} /> }}>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="modal" options={{ presentation: 'modal', title: 'Información' }} />
        </Stack>
      </PaperProvider>
    </SafeAreaProvider>
  );
}
