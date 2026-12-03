import { Stack } from 'expo-router';
import React from 'react';

import { usarDisenoResponsivo } from '@/componentes/diseno/usarDisenoResponsivo';
import { PALETA } from '@/tema/paleta';

export default function QuotesLayout() {
  const { esEscritorio } = usarDisenoResponsivo();

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: PALETA.superficie },
        headerTintColor: PALETA.textoPrincipal,
        headerShadowVisible: false,
        headerTitleStyle: { fontWeight: '700', fontSize: 17 },
      }}>
      <Stack.Screen name="index" options={{ title: 'Presupuestos', headerShown: !esEscritorio }} />
      <Stack.Screen name="editor" options={{ title: 'Editor de presupuesto' }} />
      <Stack.Screen name="[id]" options={{ title: 'Detalle de presupuesto' }} />
    </Stack>
  );
}
