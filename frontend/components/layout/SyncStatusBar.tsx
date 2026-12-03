import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { ActivityIndicator } from 'react-native-paper';

import { AppIcon } from '@/components/ui/AppIcon';
import { useSyncStore } from '@/store/useSyncStore';

interface SyncStatusBarProps {
  compacto?: boolean;
}

/**
 * Barra o píldora de estado de red y cola de sincronización Offline-First.
 */
export function SyncStatusBar({ compacto = false }: SyncStatusBarProps) {
  const isOnline = useSyncStore((s) => s.isOnline);
  const isSyncing = useSyncStore((s) => s.isSyncing);
  const pendingCount = useSyncStore((s) => s.pendingCount);
  const failedCount = useSyncStore((s) => s.failedCount);
  const lastError = useSyncStore((s) => s.lastError);
  const syncNow = useSyncStore((s) => s.syncNow);

  const estadoVisual = !isOnline
    ? {
        punto: 'bg-amber-500',
        fondo: 'bg-amber-50 border-amber-200',
        texto: 'text-amber-800',
        colorHex: '#B45309',
      }
    : failedCount > 0
      ? {
          punto: 'bg-red-500',
          fondo: 'bg-red-50 border-red-200',
          texto: 'text-red-800',
          colorHex: '#B91C1C',
        }
      : pendingCount > 0
        ? {
            punto: 'bg-blue-600',
            fondo: 'bg-blue-50 border-blue-200',
            texto: 'text-blue-800',
            colorHex: '#1D4ED8',
          }
        : {
            punto: 'bg-emerald-500',
            fondo: 'bg-emerald-50 border-emerald-200',
            texto: 'text-emerald-800',
            colorHex: '#047857',
          };

  let etiqueta = isOnline ? 'En línea' : 'Sin conexión (local)';
  if (pendingCount > 0) {
    etiqueta += ` · ${pendingCount} pendiente${pendingCount === 1 ? '' : 's'}`;
  }
  if (failedCount > 0) {
    etiqueta += ` · ${failedCount} con observación`;
  }

  if (compacto) {
    return (
      <View className="flex-row items-center gap-2">
        <View className={`flex-row items-center gap-2 rounded-full border px-3 py-1.5 ${estadoVisual.fondo}`}>
          <View className={`w-2 h-2 rounded-full ${estadoVisual.punto}`} />
          <Text className={`text-xs font-semibold ${estadoVisual.texto}`} numberOfLines={1}>
            {etiqueta}
          </Text>
        </View>
        <Pressable
          onPress={() => void syncNow()}
          disabled={!isOnline || isSyncing}
          accessibilityRole="button"
          accessibilityLabel="Sincronizar ahora"
          className={`flex-row items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 ${
            !isOnline || isSyncing ? 'opacity-50' : 'active:bg-slate-50'
          }`}>
          {isSyncing ? (
            <ActivityIndicator size="small" color={estadoVisual.colorHex} />
          ) : (
            <AppIcon name="sync" size={15} color="#334155" />
          )}
          <Text className="text-xs font-semibold text-slate-700">Sincronizar</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View className={`px-4 py-2 border-b ${estadoVisual.fondo}`}>
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-row items-center gap-2 flex-1">
          <View className={`w-2 h-2 rounded-full ${estadoVisual.punto}`} />
          <Text className={`text-xs font-semibold flex-1 ${estadoVisual.texto}`} numberOfLines={1}>
            {etiqueta}
          </Text>
        </View>
        {isSyncing ? (
          <ActivityIndicator size="small" color={estadoVisual.colorHex} />
        ) : (
          <Pressable
            onPress={() => void syncNow()}
            disabled={!isOnline}
            accessibilityRole="button"
            accessibilityLabel="Sincronizar ahora"
            className={`flex-row items-center gap-1 rounded-lg px-2.5 py-1 bg-white/80 border border-slate-200/80 ${
              !isOnline ? 'opacity-50' : ''
            }`}>
            <AppIcon name="sync" size={14} color={estadoVisual.colorHex} />
            <Text className={`text-xs font-semibold ${estadoVisual.texto}`}>Sincronizar</Text>
          </Pressable>
        )}
      </View>
      {lastError ? (
        <Text className="text-xs text-red-700 mt-1" numberOfLines={2}>
          {lastError}
        </Text>
      ) : null}
    </View>
  );
}
