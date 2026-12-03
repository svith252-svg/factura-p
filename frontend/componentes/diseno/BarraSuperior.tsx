import { usePathname, useRouter } from 'expo-router';
import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { SyncStatusBar } from '@/components/layout/SyncStatusBar';
import { AppIcon } from '@/components/ui/AppIcon';
import { canEditClients, useAuthStore } from '@/store/useAuthStore';

function obtenerTituloModulo(ruta: string): string {
  if (ruta.includes('/quotes/editor')) return 'Editor de presupuesto';
  if (ruta.includes('/quotes/')) return 'Detalle de presupuesto';
  if (ruta.includes('/quotes')) return 'Presupuestos de obra';
  if (ruta.includes('/cashflow/session')) return 'Turno y arqueo de caja';
  if (ruta.includes('/cashflow/movement-new')) return 'Registrar movimiento';
  if (ruta.includes('/cashflow/receivables')) return 'Cuentas por cobrar';
  if (ruta.includes('/cashflow/accounts')) return 'Cuentas y categorías';
  if (ruta.includes('/cashflow')) return 'Caja y tesorería';
  if (ruta.includes('/billing/emit')) return 'Emitir comprobante';
  if (ruta.includes('/billing/credit-note')) return 'Nota de crédito';
  if (ruta.includes('/billing/')) return 'Detalle de comprobante';
  if (ruta.includes('/billing')) return 'Boletas y comprobantes';
  if (ruta.includes('/more/clients')) return 'Directorio de clientes';
  if (ruta.includes('/more/catalog')) return 'Catálogo de materiales y servicios';
  if (ruta.includes('/more/templates')) return 'Plantillas de obra';
  if (ruta.includes('/more/reports')) return 'Reportes y analítica';
  if (ruta.includes('/more/settings')) return 'Configuración del negocio';
  if (ruta.includes('/more/backups')) return 'Sincronización y respaldos';
  if (ruta.includes('/more')) return 'Más opciones';
  return 'Tablero gerencial';
}

function obtenerFechaActualPeru(): string {
  return new Date().toLocaleDateString('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

/**
 * Barra superior contextual visible únicamente en vista de escritorio.
 */
export function BarraSuperior() {
  const ruta = usePathname() || '/';
  const router = useRouter();
  const usuario = useAuthStore((s) => s.user);
  const puedeCrear = canEditClients(usuario);

  return (
    <View className="h-16 bg-white border-b border-slate-200 px-6 flex-row items-center justify-between gap-4">
      <View className="flex-row items-center gap-3">
        <Text className="text-base font-bold text-slate-900">{obtenerTituloModulo(ruta)}</Text>
        <View className="h-4 w-px bg-slate-200" />
        <Text className="text-xs font-medium text-slate-500">{obtenerFechaActualPeru()}</Text>
      </View>

      <View className="flex-row items-center gap-3">
        <SyncStatusBar compacto />
        {puedeCrear ? (
          <Pressable
            onPress={() => router.push('/(tabs)/quotes/editor')}
            accessibilityRole="button"
            className="flex-row items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 active:bg-blue-800">
            <AppIcon name="plus" size={16} color="#FFFFFF" />
            <Text className="text-xs font-semibold text-white">Nueva cotización</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
