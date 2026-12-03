import React from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';

interface ContenedorPaginaProps {
  children: React.ReactNode;
  desplazable?: boolean;
  refrescando?: boolean;
  alRefrescar?: () => void;
  sinPaddingInferior?: boolean;
  classNameContenido?: string;
}

/**
 * Contenedor estándar con ancho máximo centrado para escritorio y márgenes cómodos en móvil.
 */
export function ContenedorPagina({
  children,
  desplazable = true,
  refrescando = false,
  alRefrescar,
  sinPaddingInferior = false,
  classNameContenido = '',
}: ContenedorPaginaProps) {
  const rellenoInferior = sinPaddingInferior ? 'pb-4' : 'pb-24 lg:pb-10';
  const clasesInternas = `w-full max-w-7xl mx-auto px-4 md:px-6 lg:px-8 py-5 ${rellenoInferior} ${classNameContenido}`.trim();

  if (!desplazable) {
    return (
      <View className="flex-1 bg-slate-100">
        <View className={`flex-1 ${clasesInternas}`}>{children}</View>
      </View>
    );
  }

  return (
    <ScrollView
      className="flex-1 bg-slate-100"
      keyboardShouldPersistTaps="handled"
      refreshControl={
        alRefrescar ? <RefreshControl refreshing={refrescando} onRefresh={alRefrescar} /> : undefined
      }>
      <View className={clasesInternas}>{children}</View>
    </ScrollView>
  );
}
