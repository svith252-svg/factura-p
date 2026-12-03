import { Stack } from 'expo-router';
import React from 'react';

import { usarDisenoResponsivo } from '@/componentes/diseno/usarDisenoResponsivo';
import { PALETA } from '@/tema/paleta';

export default function MoreLayout() {
  const { esEscritorio } = usarDisenoResponsivo();

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: PALETA.superficie },
        headerTintColor: PALETA.textoPrincipal,
        headerShadowVisible: false,
        headerTitleStyle: { fontWeight: '700', fontSize: 17 },
      }}>
      <Stack.Screen name="index" options={{ title: 'Más opciones', headerShown: !esEscritorio }} />
      <Stack.Screen name="clients/index" options={{ title: 'Clientes', headerShown: !esEscritorio }} />
      <Stack.Screen name="catalog/index" options={{ title: 'Catálogo', headerShown: !esEscritorio }} />
      <Stack.Screen name="templates/index" options={{ title: 'Plantillas de obra', headerShown: !esEscritorio }} />
      <Stack.Screen name="reports/index" options={{ title: 'Reportes y analítica', headerShown: !esEscritorio }} />
      <Stack.Screen name="settings/index" options={{ title: 'Configuración del negocio', headerShown: !esEscritorio }} />
      <Stack.Screen name="backups" options={{ title: 'Sincronización y respaldos', headerShown: !esEscritorio }} />
    </Stack>
  );
}
