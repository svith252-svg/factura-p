import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Button, Dialog, Portal, SegmentedButtons } from 'react-native-paper';

import { ContenedorPagina } from '@/componentes/diseno/ContenedorPagina';
import { EncabezadoPagina } from '@/componentes/diseno/EncabezadoPagina';
import { InsigniaEstado } from '@/componentes/diseno/InsigniaEstado';
import { TarjetaSeccion } from '@/componentes/diseno/TarjetaSeccion';
import {
  listMediaEntries,
  listOutboxEntries,
  retryMediaEntry,
  retryOutboxEntry,
  type SyncMediaRow,
  type SyncOutboxRow,
} from '@/database/repositories/syncRepository';
import { clearDemoData, seedDemoData } from '@/services/demo/demoSeeder';
import {
  exportBackupToFileAndShare,
  importBackupFromPickedFile,
  type BackupConflictPolicy,
} from '@/services/export/backupService';
import { useAuthStore } from '@/store/useAuthStore';
import { useSyncStore } from '@/store/useSyncStore';
import { PALETA } from '@/tema/paleta';

export default function SyncAndBackupsScreen() {
  const user = useAuthStore((s) => s.user);
  const isOnline = useSyncStore((s) => s.isOnline);
  const isSyncing = useSyncStore((s) => s.isSyncing);
  const lastSyncAtUtc = useSyncStore((s) => s.lastSyncAtUtc);
  const dataRevision = useSyncStore((s) => s.dataRevision);
  const syncNow = useSyncStore((s) => s.syncNow);
  const refreshCounts = useSyncStore((s) => s.refreshCounts);

  const [outbox, setOutbox] = useState<SyncOutboxRow[]>([]);
  const [media, setMedia] = useState<SyncMediaRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [conflictPolicy, setConflictPolicy] = useState<BackupConflictPolicy>('omitir');
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [confirmClearDemo, setConfirmClearDemo] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [o, m] = await Promise.all([listOutboxEntries(), listMediaEntries()]);
      setOutbox(o);
      setMedia(m);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData, dataRevision]);

  const handleExportBackup = async () => {
    if (!user) return;
    setBackupMessage(null);
    setBackupError(null);
    setBusyAction(true);
    try {
      const uri = await exportBackupToFileAndShare(user.companyId);
      setBackupMessage(`Respaldo JSON v1.0.0 generado en: ${uri}`);
    } catch (e) {
      setBackupError(e instanceof Error ? e.message : 'No se pudo exportar el respaldo.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleImportBackup = async () => {
    if (!user) return;
    setBackupMessage(null);
    setBackupError(null);
    setBusyAction(true);
    try {
      const summary = await importBackupFromPickedFile(user.companyId, conflictPolicy);
      if (summary) {
        await refreshCounts();
        setBackupMessage(
          `Importación completada: ${summary.importedCount} nuevos, ${summary.updatedMastersCount} maestros actualizados, ${summary.skippedCount} omitidos y ${summary.protectedRecordsCount} registros financieros protegidos.`
        );
      }
    } catch (e) {
      setBackupError(e instanceof Error ? e.message : 'No se pudo importar el respaldo.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSeedDemo = async () => {
    if (!user) return;
    setBackupMessage(null);
    setBackupError(null);
    setBusyAction(true);
    try {
      await seedDemoData(user.companyId, user.id);
      await refreshCounts();
      setBackupMessage(
        'Datos demo cargados (techo termoacústico y drywall S/ 13,407.00 real vs S/ 13,207.00 referencia).'
      );
    } catch (e) {
      setBackupError(e instanceof Error ? e.message : 'Error al cargar datos demo.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleClearDemo = async () => {
    if (!user) return;
    setConfirmClearDemo(false);
    setBackupMessage(null);
    setBackupError(null);
    setBusyAction(true);
    try {
      await clearDemoData(user.companyId);
      await refreshCounts();
      setBackupMessage('Se eliminaron todos los registros de demostración sin afectar datos reales.');
    } catch (e) {
      setBackupError(e instanceof Error ? e.message : 'Error al eliminar datos demo.');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <ContenedorPagina>
      <EncabezadoPagina
        etiqueta="Sincronización y Respaldo"
        titulo="Cola Outbox y respaldos JSON"
        subtitulo="Control de cola local Offline-First, exportación/restauración v1.0.0 y datos de demostración"
      />

      <View className="gap-5">
        <View className="flex-col lg:flex-row gap-5">
          <View className="flex-1">
            <TarjetaSeccion titulo="Estado de sincronización Outbox" icono="sync">
              <View className="gap-3">
                <Text className="text-sm text-slate-600">
                  Última sincronización:{' '}
                  <Text className="font-semibold text-slate-900">
                    {lastSyncAtUtc ? new Date(lastSyncAtUtc).toLocaleString('es-PE') : 'Aún pendiente'}
                  </Text>
                </Text>
                <Button
                  mode="contained"
                  icon="sync"
                  onPress={() => void syncNow()}
                  loading={isSyncing}
                  disabled={!isOnline || isSyncing}
                  style={{ borderRadius: 10 }}>
                  Sincronizar ahora
                </Button>
              </View>
            </TarjetaSeccion>
          </View>

          <View className="flex-1">
            <TarjetaSeccion titulo="Datos de demostración (isDemo)" icono="layers">
              <View className="gap-3">
                <Text className="text-xs text-slate-500 leading-5">
                  Carga el caso de obra real de techo termoacústico con cielo raso de drywall (7.00 m x 6.70 m x 2.50 m),
                  cuentas y adelanto demo marcados de forma aislada.
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  <Button
                    mode="contained-tonal"
                    disabled={busyAction}
                    onPress={() => void handleSeedDemo()}
                    style={{ borderRadius: 10 }}>
                    Cargar datos demo
                  </Button>
                  <Button
                    mode="outlined"
                    textColor="#B91C1C"
                    disabled={busyAction}
                    onPress={() => setConfirmClearDemo(true)}
                    style={{ borderRadius: 10 }}>
                    Eliminar datos demo
                  </Button>
                </View>
              </View>
            </TarjetaSeccion>
          </View>
        </View>

        <TarjetaSeccion titulo="Respaldos JSON versionados (v1.0.0)" icono="database">
          <View className="gap-4">
            <Text className="text-xs text-slate-500 leading-5">
              Exporta todos los datos locales en JSON validable o restaura un respaldo. Los movimientos de caja
              confirmados y comprobantes emitidos nunca se sobrescriben.
            </Text>
            <SegmentedButtons
              value={conflictPolicy}
              onValueChange={(v) => setConflictPolicy(v as BackupConflictPolicy)}
              buttons={[
                { value: 'omitir', label: 'Omitir existentes' },
                { value: 'actualizar', label: 'Actualizar maestros' },
              ]}
            />
            <View className="flex-row flex-wrap gap-2">
              <Button
                mode="contained"
                icon="download"
                disabled={busyAction}
                loading={busyAction}
                onPress={() => void handleExportBackup()}
                style={{ borderRadius: 10 }}>
                Exportar JSON
              </Button>
              <Button
                mode="outlined"
                icon="upload"
                disabled={busyAction}
                onPress={() => void handleImportBackup()}
                style={{ borderRadius: 10 }}>
                Importar JSON
              </Button>
            </View>
            {backupMessage ? (
              <View className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                <Text className="text-xs font-semibold text-emerald-800">{backupMessage}</Text>
              </View>
            ) : null}
            {backupError ? (
              <View className="rounded-xl bg-red-50 border border-red-200 p-3">
                <Text className="text-xs font-semibold text-red-700">{backupError}</Text>
              </View>
            ) : null}
          </View>
        </TarjetaSeccion>

        <View className="flex-col lg:flex-row gap-5">
          <View className="flex-1">
            <TarjetaSeccion titulo={`Cola de archivos (${media.length})`} icono="upload">
              {loading ? (
                <ActivityIndicator color={PALETA.primario} />
              ) : media.length === 0 ? (
                <Text className="text-xs text-slate-500">No hay archivos pendientes ni subidos recientemente.</Text>
              ) : (
                <View className="gap-2">
                  {media.map((m) => (
                    <View key={m.id} className="py-2 border-b border-slate-100 gap-1">
                      <View className="flex-row items-center justify-between gap-2">
                        <Text className="text-sm font-semibold text-slate-900">
                          {m.folder} · {m.entityType}
                        </Text>
                        <InsigniaEstado texto={m.status} />
                      </View>
                      {m.errorMessage ? <Text className="text-xs text-red-700">{m.errorMessage}</Text> : null}
                      {m.status === 'FAILED' ? (
                        <Button
                          mode="text"
                          compact
                          onPress={async () => {
                            await retryMediaEntry(m.id, new Date().toISOString());
                            await refreshCounts();
                            await loadData();
                            if (isOnline) void syncNow();
                          }}>
                          Reintentar subida
                        </Button>
                      ) : null}
                    </View>
                  ))}
                </View>
              )}
            </TarjetaSeccion>
          </View>

          <View className="flex-1">
            <TarjetaSeccion titulo={`Operaciones Outbox (${outbox.length})`} icono="clock">
              {loading ? (
                <ActivityIndicator color={PALETA.primario} />
              ) : outbox.length === 0 ? (
                <Text className="text-xs text-slate-500">La cola de salida está limpia.</Text>
              ) : (
                <View className="gap-2">
                  {outbox.slice(0, 40).map((op) => (
                    <View key={op.idempotencyKey} className="py-2 border-b border-slate-100 gap-1">
                      <View className="flex-row items-center justify-between gap-2">
                        <Text className="text-sm font-semibold text-slate-900">
                          {op.entityType} · {op.operation}
                        </Text>
                        <InsigniaEstado texto={op.status} />
                      </View>
                      <Text className="text-xs text-slate-500">
                        Reintentos: {op.retryCount} · {new Date(op.createdAtUtc).toLocaleString('es-PE')}
                      </Text>
                      {op.errorMessage ? (
                        <Text className="text-xs text-red-700">
                          [{op.errorCode}] {op.errorMessage}
                        </Text>
                      ) : null}
                      {op.status === 'FAILED' || op.status === 'CONFLICT' ? (
                        <Button
                          mode="text"
                          compact
                          onPress={async () => {
                            await retryOutboxEntry(op.idempotencyKey, new Date().toISOString());
                            await refreshCounts();
                            await loadData();
                            if (isOnline) void syncNow();
                          }}>
                          Reintentar envío
                        </Button>
                      ) : null}
                    </View>
                  ))}
                </View>
              )}
            </TarjetaSeccion>
          </View>
        </View>
      </View>

      <Portal>
        <Dialog visible={confirmClearDemo} onDismiss={() => setConfirmClearDemo(false)}>
          <Dialog.Title>Eliminar datos demo</Dialog.Title>
          <Dialog.Content>
            <Text className="text-sm text-slate-600">
              ¿Deseas eliminar únicamente los registros marcados como demostración? Tus clientes, obras, movimientos y
              comprobantes reales permanecerán intactos.
            </Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setConfirmClearDemo(false)}>Cancelar</Button>
            <Button textColor="#B91C1C" onPress={() => void handleClearDemo()}>
              Eliminar demo
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </ContenedorPagina>
  );
}
