import React from 'react';
import { Text, View } from 'react-native';

interface EncabezadoPaginaProps {
  titulo: string;
  subtitulo?: string;
  etiqueta?: string;
  acciones?: React.ReactNode;
}

/**
 * Cabecera ejecutiva de pantalla con título, subtítulo opcional y acciones adaptativas.
 */
export function EncabezadoPagina({ titulo, subtitulo, etiqueta, acciones }: EncabezadoPaginaProps) {
  return (
    <View className="mb-5 flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <View className="flex-1 gap-1">
        {etiqueta ? (
          <View className="self-start rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 mb-0.5">
            <Text className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">{etiqueta}</Text>
          </View>
        ) : null}
        <Text className="text-2xl font-bold tracking-tight text-slate-900">{titulo}</Text>
        {subtitulo ? <Text className="text-sm text-slate-500">{subtitulo}</Text> : null}
      </View>
      {acciones ? <View className="flex-row flex-wrap items-center gap-2">{acciones}</View> : null}
    </View>
  );
}
