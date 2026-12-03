import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button } from 'react-native-paper';

import { ContenedorPagina } from '@/componentes/diseno/ContenedorPagina';
import { EncabezadoPagina } from '@/componentes/diseno/EncabezadoPagina';
import { TarjetaSeccion } from '@/componentes/diseno/TarjetaSeccion';
import { AppIcon } from '@/components/ui/AppIcon';
import { useAuthStore } from '@/store/useAuthStore';
import { useSyncStore } from '@/store/useSyncStore';

export default function MoreMenuScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const pendingCount = useSyncStore((s) => s.pendingCount);
  const failedCount = useSyncStore((s) => s.failedCount);

  const opciones = [
    {
      titulo: 'Clientes',
      descripcion: 'Directorio de clientes y documentos (DNI/RUC)',
      icono: 'users',
      ruta: '/(tabs)/more/clients',
      fondo: 'bg-blue-50',
      color: '#1D4ED8',
    },
    {
      titulo: 'Catálogo',
      descripcion: 'Categorías, productos, precios y mermas',
      icono: 'package-variant',
      ruta: '/(tabs)/more/catalog',
      fondo: 'bg-emerald-50',
      color: '#059669',
    },
    {
      titulo: 'Plantillas de obra',
      descripcion: 'Variables, fórmulas AST y dependencias sin ciclos',
      icono: 'layers',
      ruta: '/(tabs)/more/templates',
      fondo: 'bg-sky-50',
      color: '#0284C7',
    },
    {
      titulo: 'Reportes y analítica',
      descripcion: 'Comercial, Flujo Real vs. Proyectado, Rentabilidad y Ventas',
      icono: 'chart-bar',
      ruta: '/(tabs)/more/reports',
      fondo: 'bg-amber-50',
      color: '#D97706',
    },
    {
      titulo: 'Configuración del negocio',
      descripcion: 'Perfil fiscal, moneda, impuestos, series y condiciones',
      icono: 'cog',
      ruta: '/(tabs)/more/settings',
      fondo: 'bg-slate-100',
      color: '#475569',
    },
    {
      titulo: 'Cola de sincronización y respaldos',
      descripcion: `Pendientes: ${pendingCount} · Con observación: ${failedCount}`,
      icono: 'database',
      ruta: '/(tabs)/more/backups',
      fondo: 'bg-indigo-50',
      color: '#4338CA',
    },
  ];

  const iniciales = (user?.fullName ?? 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <ContenedorPagina>
      <EncabezadoPagina
        etiqueta="Administración"
        titulo="Gestión y configuración"
        subtitulo="Catálogos maestros, reportes gerenciales, perfil fiscal y respaldos"
      />

      <View className="gap-6">
        <TarjetaSeccion>
          <View className="flex-col md:flex-row md:items-center justify-between gap-4">
            <View className="flex-row items-center gap-3.5">
              <View className="w-12 h-12 rounded-2xl bg-[#0B1F3A] items-center justify-center">
                <Text className="text-base font-bold text-white">{iniciales || 'US'}</Text>
              </View>
              <View className="gap-0.5">
                <Text className="text-base font-bold text-slate-900">{user?.fullName ?? 'Usuario'}</Text>
                <Text className="text-xs text-slate-500">
                  {user?.email} · Rol: {user?.role}
                </Text>
                <Text className="text-xs font-medium text-blue-700">Empresa: {user?.companyName}</Text>
              </View>
            </View>
            <Button mode="outlined" icon="logout" textColor="#B91C1C" onPress={() => void logout()} style={{ borderRadius: 10 }}>
              Cerrar sesión
            </Button>
          </View>
        </TarjetaSeccion>

        <View className="flex-row flex-wrap gap-4">
          {opciones.map((op) => (
            <Pressable
              key={op.ruta}
              onPress={() => router.push(op.ruta as never)}
              accessibilityRole="button"
              className="w-full md:w-[48.8%] bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex-row items-center justify-between gap-3 active:bg-slate-50">
              <View className="flex-row items-center gap-3.5 flex-1">
                <View className={`w-11 h-11 rounded-xl items-center justify-center ${op.fondo}`}>
                  <AppIcon name={op.icono} size={20} color={op.color} />
                </View>
                <View className="flex-1 gap-0.5">
                  <Text className="text-sm font-bold text-slate-900">{op.titulo}</Text>
                  <Text className="text-xs text-slate-500" numberOfLines={2}>
                    {op.descripcion}
                  </Text>
                </View>
              </View>
              <AppIcon name="chevron-right" size={18} color="#94A3B8" />
            </Pressable>
          ))}
        </View>
      </View>
    </ContenedorPagina>
  );
}
