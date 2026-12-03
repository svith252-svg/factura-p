import { Tabs } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BarraLateral } from '@/componentes/diseno/BarraLateral';
import { BarraSuperior } from '@/componentes/diseno/BarraSuperior';
import { usarDisenoResponsivo } from '@/componentes/diseno/usarDisenoResponsivo';
import { SyncStatusBar } from '@/components/layout/SyncStatusBar';
import { AppIcon } from '@/components/ui/AppIcon';
import { PALETA } from '@/tema/paleta';

export default function TabsLayout() {
  const { esEscritorio } = usarDisenoResponsivo();

  const contenidoTabs = (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: PALETA.primario,
        tabBarInactiveTintColor: PALETA.textoTenue,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          marginBottom: 4,
        },
        tabBarStyle: esEscritorio
          ? { display: 'none' }
          : {
              height: 64,
              paddingTop: 6,
              backgroundColor: PALETA.superficie,
              borderTopColor: PALETA.borde,
              borderTopWidth: 1,
            },
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Inicio',
          tabBarIcon: ({ color, size }) => (
            <AppIcon name="home" color={typeof color === 'string' ? color : undefined} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="quotes"
        options={{
          title: 'Presupuestos',
          tabBarIcon: ({ color, size }) => (
            <AppIcon name="file-document" color={typeof color === 'string' ? color : undefined} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="cashflow"
        options={{
          title: 'Caja',
          tabBarIcon: ({ color, size }) => (
            <AppIcon name="cash" color={typeof color === 'string' ? color : undefined} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="billing"
        options={{
          title: 'Boletas',
          tabBarIcon: ({ color, size }) => (
            <AppIcon name="receipt" color={typeof color === 'string' ? color : undefined} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'Más',
          tabBarIcon: ({ color, size }) => (
            <AppIcon name="menu" color={typeof color === 'string' ? color : undefined} size={size} />
          ),
        }}
      />
    </Tabs>
  );

  if (esEscritorio) {
    return (
      <View className="flex-1 flex-row bg-slate-100">
        <BarraLateral />
        <View className="flex-1 flex-col bg-slate-100">
          <BarraSuperior />
          <View className="flex-1">{contenidoTabs}</View>
        </View>
      </View>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-white" edges={['top']}>
      <SyncStatusBar />
      <View className="flex-1 bg-slate-100">{contenidoTabs}</View>
    </SafeAreaView>
  );
}
