import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError } from '@/services/api/apiClient';
import { useAuthStore } from '@/store/useAuthStore';

export default function CompaniesScreen() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const switchCompany = useAuthStore((state) => state.switchCompany);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const chooseCompany = async (company: NonNullable<typeof user>['companies'] extends (infer T)[] | undefined ? T : never) => {
    if (selectedId) return;
    setSelectedId(company.companyId);
    setError(null);
    try {
      if (user?.companyId !== company.companyId) await switchCompany(company.companyId);
      router.replace(`/(console)/e/${encodeURIComponent(company.slug)}/inicio` as never);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'No se pudo abrir la empresa seleccionada.');
      setSelectedId(null);
    }
  };

  if (!user) {
    return (
      <View className="flex-1 items-center justify-center bg-slate-50">
        <ActivityIndicator size="large" color="#1D4ED8" />
      </View>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-slate-50">
      <ScrollView contentContainerClassName="flex-grow items-center justify-center p-5">
        <View className="w-full max-w-2xl gap-5">
          <View className="gap-1">
            <Text className="text-xs font-bold uppercase tracking-widest text-blue-700">Factura-P</Text>
            <Text className="text-2xl font-bold text-slate-900">Selecciona una empresa</Text>
            <Text className="text-sm text-slate-500">Elige el espacio de trabajo que deseas abrir.</Text>
          </View>
          <View className="gap-3">
            {(user.companies ?? []).map((company) => (
              <Pressable
                key={company.companyId}
                accessibilityRole="button"
                disabled={selectedId !== null}
                onPress={() => void chooseCompany(company)}
                className="gap-2 rounded-2xl border border-slate-200 bg-white p-5 active:border-blue-400">
                <View className="flex-row items-center justify-between gap-3">
                  <Text className="flex-1 text-base font-semibold text-slate-900">{company.companyName}</Text>
                  {company.isDefault ? (
                    <Text className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
                      Predeterminada
                    </Text>
                  ) : null}
                </View>
                <Text className="text-sm text-slate-500">RUC: {company.ruc ?? 'No configurado'}</Text>
                <Text className="text-sm text-slate-500">Rubro: {company.industryCode} · Rol: {company.role}</Text>
                {selectedId === company.companyId ? (
                  <Text className="text-sm font-medium text-blue-700">Abriendo empresa…</Text>
                ) : null}
              </Pressable>
            ))}
          </View>
          {error ? (
            <Text accessibilityRole="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
              {error}
            </Text>
          ) : null}
          <Pressable onPress={() => router.replace('/(tabs)')} className="self-start px-1 py-2">
            <Text className="text-sm font-medium text-slate-600">Continuar con la app móvil</Text>
          </Pressable>
          {user.platformRole === 'PlatformAdmin' ? (
            <Pressable onPress={() => router.push('/(console)/admin/empresas' as never)} className="self-start px-1 py-2">
              <Text className="text-sm font-medium text-blue-700">Administración de plataforma</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
