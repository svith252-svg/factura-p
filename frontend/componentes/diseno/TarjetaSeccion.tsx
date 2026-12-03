import React from 'react';
import { Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { PALETA } from '@/tema/paleta';

interface TarjetaSeccionProps {
  titulo?: string;
  subtitulo?: string;
  icono?: string;
  accionDerecha?: React.ReactNode;
  children: React.ReactNode;
  sinPadding?: boolean;
  className?: string;
}

/**
 * Tarjeta elevada con borde sutil y cabecera opcional para agrupar bloques de información o formularios.
 */
export function TarjetaSeccion({
  titulo,
  subtitulo,
  icono,
  accionDerecha,
  children,
  sinPadding = false,
  className = '',
}: TarjetaSeccionProps) {
  return (
    <View className={`bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden ${className}`.trim()}>
      {titulo ? (
        <View className="px-5 py-3.5 border-b border-slate-100 flex-row items-center justify-between gap-3">
          <View className="flex-row items-center gap-2.5 flex-1">
            {icono ? (
              <View className="w-8 h-8 rounded-lg bg-blue-50 items-center justify-center">
                <AppIcon name={icono} size={17} color={PALETA.primario} />
              </View>
            ) : null}
            <View className="flex-1">
              <Text className="text-base font-semibold text-slate-900" numberOfLines={1}>
                {titulo}
              </Text>
              {subtitulo ? (
                <Text className="text-xs text-slate-500 mt-0.5" numberOfLines={2}>
                  {subtitulo}
                </Text>
              ) : null}
            </View>
          </View>
          {accionDerecha ? <View className="flex-row items-center gap-2">{accionDerecha}</View> : null}
        </View>
      ) : null}
      <View className={sinPadding ? '' : 'p-5'}>{children}</View>
    </View>
  );
}
