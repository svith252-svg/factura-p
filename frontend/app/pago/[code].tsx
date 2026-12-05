import { useLocalSearchParams } from 'expo-router';
import * as Linking from 'expo-linking';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { TenantMessage, formatDate, formatMinor } from '@/components/tenant/TenantPage';
import { apiRequest } from '@/services/api/apiClient';
import type { PublicPaymentLinkRecord } from '@/services/api/contracts';

export default function PublicPayment() {
  const { code: rawCode } = useLocalSearchParams<{ code: string }>();
  const code = Array.isArray(rawCode) ? rawCode[0] : rawCode;
  const [data, setData] = useState<PublicPaymentLinkRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    if (!code) {
      setError('No se encontró el link de pago.');
      setLoading(false);
      return;
    }
    apiRequest<PublicPaymentLinkRecord>(`/public/pay/${encodeURIComponent(code)}`, { skipAuth: true })
      .then((result) => {
        if (active) setData(result);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'No se pudo consultar el link de pago.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code]);

  const openCheckout = async () => {
    if (!data?.checkoutUrl) return;
    try {
      await Linking.openURL(data.checkoutUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo abrir la pasarela de pago.');
    }
  };

  return (
    <SafeAreaView className="flex-1 items-center justify-center bg-slate-50 p-5">
      <View className="w-full max-w-lg gap-4 rounded-2xl border border-slate-200 bg-white p-5 md:p-8">
        <Text className="text-xs font-bold uppercase tracking-widest text-blue-700">Factura-P · Pago</Text>
        {loading ? (
          <View className="items-center gap-3 py-8">
            <ActivityIndicator size="large" color="#1D4ED8" />
            <Text className="text-sm text-slate-500">Cargando información del pago…</Text>
          </View>
        ) : null}
        {error ? (
          <>
            <Text className="text-2xl font-bold text-slate-900">Este link no está disponible.</Text>
            <TenantMessage tone="error">{error}</TenantMessage>
          </>
        ) : null}
        {data ? (
          <>
            <Text className="text-sm font-semibold text-slate-700">{data.companyName}</Text>
            <Text className="text-2xl font-bold text-slate-900">Pago de {formatMinor(data.amountMinor, data.currencyIso)}</Text>
            <Text className="text-sm text-slate-500">{data.documentType.replaceAll('_', ' ')} · vence {formatDate(data.expiresAtUtc)}</Text>
            {data.status !== 'PENDIENTE' ? (
              <TenantMessage tone={data.status === 'PAGADO' ? 'success' : 'warning'}>
                Estado del link: {data.status.replaceAll('_', ' ')}.
              </TenantMessage>
            ) : null}
            {data.status === 'PENDIENTE' && data.provider === 'MANUAL_YAPE' ? (
              <View className="gap-2">
                <TenantMessage>
                  Realiza la transferencia por Yape o Plin y espera la confirmación de la empresa. Este sitio no procesa pagos ni solicita claves bancarias.
                </TenantMessage>
                <Text className="text-sm text-slate-700">Cuenta: {data.accountName ?? '—'}</Text>
                <Text className="text-sm text-slate-700">Proveedor: {data.accountProvider ?? 'Yape / Plin'}</Text>
                <Text className="text-sm text-slate-700">Alias o número: {data.accountAlias ?? 'Consulta con la empresa'}</Text>
              </View>
            ) : null}
            {data.status === 'PENDIENTE' && data.checkoutUrl ? (
              <Pressable onPress={() => void openCheckout()} className="items-center rounded-xl bg-blue-700 px-5 py-3.5">
                <Text className="font-semibold text-white">Continuar al checkout de {data.provider}</Text>
              </Pressable>
            ) : null}
          </>
        ) : null}
      </View>
    </SafeAreaView>
  );
}
