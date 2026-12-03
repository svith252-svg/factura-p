import { Stack } from 'expo-router';
import React from 'react';

import { usarDisenoResponsivo } from '@/componentes/diseno/usarDisenoResponsivo';
import { PALETA } from '@/tema/paleta';

export default function CashFlowLayout() {
  const { esEscritorio } = usarDisenoResponsivo();

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: PALETA.superficie },
        headerTintColor: PALETA.textoPrincipal,
        headerShadowVisible: false,
        headerTitleStyle: { fontWeight: '700', fontSize: 17 },
      }}>
      <Stack.Screen name="index" options={{ title: 'Caja y tesorería', headerShown: !esEscritorio }} />
      <Stack.Screen name="session" options={{ title: 'Turno de caja' }} />
      <Stack.Screen name="movement-new" options={{ title: 'Nuevo movimiento' }} />
      <Stack.Screen name="receivables" options={{ title: 'Cuentas por cobrar' }} />
      <Stack.Screen name="accounts" options={{ title: 'Cuentas y categorías' }} />
    </Stack>
  );
}
