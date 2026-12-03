import React from 'react';
import { Text, View } from 'react-native';
import { Button } from 'react-native-paper';

import { AppIcon } from '@/components/ui/AppIcon';

interface EstadoVacioProps {
  icono?: string;
  titulo: string;
  descripcion: string;
  textoAccion?: string;
  alPresionarAccion?: () => void;
}

/**
 * Mensaje visual limpio cuando una lista o sección no tiene registros.
 */
export function EstadoVacio({
  icono = 'layers',
  titulo,
  descripcion,
  textoAccion,
  alPresionarAccion,
}: EstadoVacioProps) {
  return (
    <View className="bg-white rounded-2xl border border-dashed border-slate-300 px-6 py-10 items-center justify-center gap-2.5">
      <View className="w-12 h-12 rounded-2xl bg-slate-100 items-center justify-center">
        <AppIcon name={icono} size={24} color="#64748B" />
      </View>
      <Text className="text-base font-semibold text-slate-800 text-center">{titulo}</Text>
      <Text className="text-sm text-slate-500 text-center max-w-md">{descripcion}</Text>
      {textoAccion && alPresionarAccion ? (
        <Button mode="contained" onPress={alPresionarAccion} className="mt-2">
          {textoAccion}
        </Button>
      ) : null}
    </View>
  );
}
