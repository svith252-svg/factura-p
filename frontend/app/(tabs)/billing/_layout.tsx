import { Stack } from 'expo-router';
import React from 'react';

import { usarDisenoResponsivo } from '@/componentes/diseno/usarDisenoResponsivo';
import { PALETA } from '@/tema/paleta';

export default function BillingLayout() {
  const { esEscritorio } = usarDisenoResponsivo();

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: PALETA.superficie },
        headerTintColor: PALETA.textoPrincipal,
        headerShadowVisible: false,
        headerTitleStyle: { fontWeight: '700', fontSize: 17 },
      }}>
      <Stack.Screen name="index" options={{ title: 'Comprobantes', headerShown: !esEscritorio }} />
      <Stack.Screen name="emit" options={{ title: 'Emitir comprobante' }} />
      <Stack.Screen name="[id]" options={{ title: 'Detalle de comprobante' }} />
      <Stack.Screen name="credit-note" options={{ title: 'Emitir nota de crédito' }} />
    </Stack>
  );
}
