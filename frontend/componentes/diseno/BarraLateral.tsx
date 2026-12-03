import { usePathname, useRouter } from 'expo-router';
import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { useAuthStore } from '@/store/useAuthStore';
import { useSyncStore } from '@/store/useSyncStore';

interface ElementoNavegacion {
  etiqueta: string;
  ruta: string;
  icono: string;
  coincidir: (rutaActual: string) => boolean;
  insignia?: number;
}

/**
 * Barra lateral ejecutiva para pantallas de escritorio (>=1024px).
 * Distribución compacta sin scroll y jerarquía visual clara.
 */
export function BarraLateral() {
  const router = useRouter();
  const rutaActual = usePathname() || '/';
  const usuario = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const pendingCount = useSyncStore((s) => s.pendingCount);
  const failedCount = useSyncStore((s) => s.failedCount);

  const totalCola = pendingCount + failedCount;

  const operaciones: ElementoNavegacion[] = [
    {
      etiqueta: 'Inicio',
      ruta: '/(tabs)',
      icono: 'home',
      coincidir: (p) => p === '/' || p === '/(tabs)' || p === '/index',
    },
    {
      etiqueta: 'Presupuestos',
      ruta: '/(tabs)/quotes',
      icono: 'file-document',
      coincidir: (p) => p.includes('/quotes'),
    },
    {
      etiqueta: 'Caja y Tesorería',
      ruta: '/(tabs)/cashflow',
      icono: 'wallet',
      coincidir: (p) => p.includes('/cashflow'),
    },
    {
      etiqueta: 'Boletas y Facturas',
      ruta: '/(tabs)/billing',
      icono: 'receipt',
      coincidir: (p) => p.includes('/billing'),
    },
  ];

  const gestion: ElementoNavegacion[] = [
    {
      etiqueta: 'Clientes',
      ruta: '/(tabs)/more/clients',
      icono: 'users',
      coincidir: (p) => p.includes('/more/clients'),
    },
    {
      etiqueta: 'Catálogo',
      ruta: '/(tabs)/more/catalog',
      icono: 'package-variant',
      coincidir: (p) => p.includes('/more/catalog'),
    },
    {
      etiqueta: 'Plantillas de obra',
      ruta: '/(tabs)/more/templates',
      icono: 'layers',
      coincidir: (p) => p.includes('/more/templates'),
    },
    {
      etiqueta: 'Reportes y analítica',
      ruta: '/(tabs)/more/reports',
      icono: 'chart-bar',
      coincidir: (p) => p.includes('/more/reports'),
    },
    {
      etiqueta: 'Configuración',
      ruta: '/(tabs)/more/settings',
      icono: 'cog',
      coincidir: (p) => p.includes('/more/settings'),
    },
    {
      etiqueta: 'Sync y respaldos',
      ruta: '/(tabs)/more/backups',
      icono: 'database',
      coincidir: (p) => p.includes('/more/backups'),
      insignia: totalCola > 0 ? totalCola : undefined,
    },
  ];

  const iniciales = (usuario?.fullName ?? 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0]?.toUpperCase() ?? '')
    .join('');

  const renderGrupo = (tituloGrupo: string, elementos: ElementoNavegacion[]) => (
    <View className="mb-4">
      <Text className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400/90">
        {tituloGrupo}
      </Text>
      <View className="gap-0.5">
        {elementos.map((item) => {
          const activo = item.coincidir(rutaActual);
          return (
            <Pressable
              key={item.ruta}
              onPress={() => router.push(item.ruta as never)}
              accessibilityRole="button"
              accessibilityState={{ selected: activo }}
              className={`flex-row items-center justify-between px-3 py-2 rounded-xl ${
                activo ? 'bg-blue-600' : 'active:bg-white/10'
              }`}>
              <View className="flex-row items-center gap-2.5 flex-1">
                <View
                  className={`w-1 h-4 rounded-full ${activo ? 'bg-white' : 'bg-transparent'}`}
                />
                <AppIcon name={item.icono} size={17} color={activo ? '#FFFFFF' : '#94A3B8'} />
                <Text
                  className={`text-[13px] flex-1 ${
                    activo ? 'text-white font-semibold' : 'text-slate-300 font-medium'
                  }`}
                  numberOfLines={1}>
                  {item.etiqueta}
                </Text>
              </View>
              {item.insignia !== undefined ? (
                <View className="rounded-full bg-amber-500/20 border border-amber-400/40 px-2 py-0.5">
                  <Text className="text-[10px] font-bold text-amber-300">{item.insignia}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  return (
    <View className="w-[248px] xl:w-[264px] h-full bg-[#0B1F3A] border-r border-slate-800 justify-between">
      {/* Cabecera de marca */}
      <View className="flex-1">
        <View className="px-4 py-4 border-b border-white/10 flex-row items-center gap-3">
          <View className="w-9 h-9 rounded-xl bg-blue-600 items-center justify-center">
            <AppIcon name="building" size={18} color="#FFFFFF" />
          </View>
          <View className="flex-1">
            <Text className="text-[15px] font-bold text-white tracking-tight" numberOfLines={1}>
              Facturalo Obras
            </Text>
            <Text className="text-[11px] text-slate-400" numberOfLines={1}>
              {usuario?.companyName ?? 'Gestión ERP'}
            </Text>
          </View>
        </View>

        {/* Navegación principal sin scroll */}
        <View className="flex-1 px-3 py-3.5 justify-start">
          {renderGrupo('Operaciones', operaciones)}
          <View className="h-[1px] bg-white/10 mx-2 mb-4" />
          {renderGrupo('Gestión y Control', gestion)}
        </View>
      </View>

      {/* Pie de perfil y cierre de sesión */}
      <View className="p-3 border-t border-white/10 bg-[#08172C]">
        <View className="flex-row items-center gap-2.5 px-1.5 py-1.5">
          <View className="w-8 h-8 rounded-full bg-blue-500/20 border border-blue-400/30 items-center justify-center">
            <Text className="text-[11px] font-bold text-blue-200">{iniciales || 'US'}</Text>
          </View>
          <View className="flex-1">
            <Text className="text-xs font-semibold text-white" numberOfLines={1}>
              {usuario?.fullName ?? 'Usuario'}
            </Text>
            <Text className="text-[11px] text-slate-400" numberOfLines={1}>
              Rol {usuario?.role ?? 'Usuario'}
            </Text>
          </View>
        </View>
        <Pressable
          onPress={() => void logout()}
          accessibilityRole="button"
          accessibilityLabel="Cerrar sesión"
          className="mt-2 flex-row items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 active:bg-white/10">
          <AppIcon name="logout" size={15} color="#FCA5A5" />
          <Text className="text-xs font-semibold text-red-300">Cerrar sesión</Text>
        </Pressable>
      </View>
    </View>
  );
}