import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { Platform, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';

export default function ModalScreen() {
  return (
    <View className="flex-1 items-center justify-center bg-slate-100 p-6">
      <View className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-7 shadow-sm items-center gap-3">
        <View className="w-12 h-12 rounded-2xl bg-[#0B1F3A] items-center justify-center">
          <AppIcon name="building" size={24} color="#FFFFFF" />
        </View>
        <Text className="text-xl font-bold text-slate-900 text-center">Facturalo Obras</Text>
        <Text className="text-sm text-slate-500 text-center leading-5">
          Sistema integral Offline-First para cotizaciones técnicas de obras, flujo de caja y emisión de comprobantes.
        </Text>
      </View>
      <StatusBar style={Platform.OS === 'ios' ? 'light' : 'auto'} />
    </View>
  );
}
