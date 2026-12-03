import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';

export type VarianteTarjetaKpi = 'marca' | 'exito' | 'alerta' | 'peligro' | 'info';

interface TarjetaKpiProps {
  etiqueta: string;
  valor: string | number;
  icono: string;
  variante?: VarianteTarjetaKpi;
  detalle?: string;
  onPress?: () => void;
}

const ESTILOS_VARIANTE: Record<
  VarianteTarjetaKpi,
  { fondoIcono: string; colorIcono: string; colorValor: string; bordeAcento: string }
> = {
  marca: {
    fondoIcono: 'bg-blue-50 border border-blue-100',
    colorIcono: '#1D4ED8',
    colorValor: 'text-slate-900',
    bordeAcento: 'border-t-2 border-t-blue-600',
  },
  exito: {
    fondoIcono: 'bg-emerald-50 border border-emerald-100',
    colorIcono: '#059669',
    colorValor: 'text-emerald-700',
    bordeAcento: 'border-t-2 border-t-emerald-600',
  },
  alerta: {
    fondoIcono: 'bg-amber-50 border border-amber-100',
    colorIcono: '#D97706',
    colorValor: 'text-amber-700',
    bordeAcento: 'border-t-2 border-t-amber-500',
  },
  peligro: {
    fondoIcono: 'bg-red-50 border border-red-100',
    colorIcono: '#DC2626',
    colorValor: 'text-red-700',
    bordeAcento: 'border-t-2 border-t-red-600',
  },
  info: {
    fondoIcono: 'bg-sky-50 border border-sky-100',
    colorIcono: '#0284C7',
    colorValor: 'text-slate-900',
    bordeAcento: 'border-t-2 border-t-sky-600',
  },
};

/**
 * Tarjeta KPI gerencial con ícono tintado, etiqueta compacta y valor destacado.
 */
export function TarjetaKpi({
  etiqueta,
  valor,
  icono,
  variante = 'marca',
  detalle,
  onPress,
}: TarjetaKpiProps) {
  const estilo = ESTILOS_VARIANTE[variante];

  const contenido = (
    <View
      className={`bg-white rounded-2xl border border-slate-200 ${estilo.bordeAcento} p-4 md:p-5 shadow-sm justify-between flex-1`}>
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1">
          <Text className="text-[11px] font-semibold uppercase tracking-wider text-slate-500" numberOfLines={1}>
            {etiqueta}
          </Text>
          <Text className={`mt-2 text-2xl lg:text-3xl font-bold tracking-tight ${estilo.colorValor}`} numberOfLines={1}>
            {valor}
          </Text>
        </View>
        <View className={`w-10 h-10 rounded-xl items-center justify-center ${estilo.fondoIcono}`}>
          <AppIcon name={icono} size={20} color={estilo.colorIcono} />
        </View>
      </View>
      {detalle ? (
        <Text className="mt-2.5 text-xs text-slate-500" numberOfLines={1}>
          {detalle}
        </Text>
      ) : null}
    </View>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        className="flex-1 min-w-[46%] lg:min-w-[22%] active:opacity-85"
        accessibilityRole="button"
        accessibilityLabel={`${etiqueta}: ${valor}`}>
        {contenido}
      </Pressable>
    );
  }

  return <View className="flex-1 min-w-[46%] lg:min-w-[22%]">{contenido}</View>;
}
