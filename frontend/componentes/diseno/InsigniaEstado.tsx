import React from 'react';
import { Text, View } from 'react-native';

export type VarianteEstado = 'exito' | 'alerta' | 'peligro' | 'info' | 'marca' | 'neutro';

interface InsigniaEstadoProps {
  texto: string;
  variante?: VarianteEstado;
}

const CLASES_VARIANTE: Record<VarianteEstado, { contenedor: string; punto: string; texto: string }> = {
  exito: {
    contenedor: 'bg-emerald-50 border border-emerald-200',
    punto: 'bg-emerald-500',
    texto: 'text-emerald-800',
  },
  alerta: {
    contenedor: 'bg-amber-50 border border-amber-200',
    punto: 'bg-amber-500',
    texto: 'text-amber-800',
  },
  peligro: {
    contenedor: 'bg-red-50 border border-red-200',
    punto: 'bg-red-500',
    texto: 'text-red-800',
  },
  info: {
    contenedor: 'bg-sky-50 border border-sky-200',
    punto: 'bg-sky-500',
    texto: 'text-sky-800',
  },
  marca: {
    contenedor: 'bg-blue-50 border border-blue-200',
    punto: 'bg-blue-600',
    texto: 'text-blue-800',
  },
  neutro: {
    contenedor: 'bg-slate-100 border border-slate-200',
    punto: 'bg-slate-500',
    texto: 'text-slate-700',
  },
};

/**
 * Mapea estados del dominio (presupuestos, comprobantes, caja y sincronización) a una variante visual semántica.
 */
export function obtenerVarianteEstado(estado?: string | null): VarianteEstado {
  const normalizado = (estado ?? '').toUpperCase().trim();
  if (
    [
      'ACEPTADO',
      'EMITIDO',
      'CONFIRMADO',
      'PAGADO',
      'ABIERTA',
      'SYNCED',
      'SINCRONIZADO',
      'ACTIVO',
      'ACEPTADO_SUNAT',
    ].includes(normalizado)
  ) {
    return 'exito';
  }
  if (['PENDIENTE', 'PENDING', 'BORRADOR', 'PARCIAL', 'POR_COBRAR', 'ENVIADO'].includes(normalizado)) {
    return 'alerta';
  }
  if (
    [
      'VENCIDO',
      'ANULADO',
      'EXTORNADO',
      'ANULADO_POR_NC',
      'RECHAZADO',
      'FAILED',
      'ERROR',
      'CERRADA',
    ].includes(normalizado)
  ) {
    return 'peligro';
  }
  if (['BOLETA', 'FACTURA', 'NOTA_VENTA', 'RECIBO_ADELANTO', 'NOTA_CREDITO'].includes(normalizado)) {
    return 'marca';
  }
  return 'neutro';
}

/**
 * Píldora compacta para indicar estado operativo, fiscal o de sincronización.
 */
export function InsigniaEstado({ texto, variante }: InsigniaEstadoProps) {
  const v = variante ?? obtenerVarianteEstado(texto);
  const estilo = CLASES_VARIANTE[v];

  return (
    <View className={`self-start flex-row items-center gap-1.5 rounded-full px-2.5 py-0.5 ${estilo.contenedor}`}>
      <View className={`w-1.5 h-1.5 rounded-full ${estilo.punto}`} />
      <Text className={`text-[11px] font-semibold ${estilo.texto}`} numberOfLines={1}>
        {texto}
      </Text>
    </View>
  );
}
