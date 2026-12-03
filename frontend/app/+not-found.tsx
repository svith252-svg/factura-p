import { Link, Stack } from 'expo-router';
import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';

export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Página no encontrada' }} />
      <View className="flex-1 items-center justify-center bg-slate-100 p-6">
        <View className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-8 shadow-sm items-center gap-3">
          <View className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 items-center justify-center">
            <AppIcon name="alert-circle" size={24} color="#D97706" />
          </View>
          <Text className="text-xl font-bold text-slate-900 text-center">Esta pantalla no existe</Text>
          <Text className="text-sm text-slate-500 text-center">
            La ruta solicitada no se encuentra disponible en la aplicación.
          </Text>
          <Link href="/" asChild>
            <Pressable className="mt-2 rounded-xl bg-blue-700 px-5 py-2.5 active:bg-blue-800">
              <Text className="text-sm font-semibold text-white">Volver al inicio</Text>
            </Pressable>
          </Link>
        </View>
      </View>
    </>
  );
}
