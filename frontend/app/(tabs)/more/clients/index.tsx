import { zodResolver } from '@hookform/resolvers/zod';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { FlatList, Pressable, Text, View } from 'react-native';
import {
  ActivityIndicator,
  Button,
  Dialog,
  HelperText,
  IconButton,
  Portal,
  Searchbar,
  SegmentedButtons,
  TextInput,
} from 'react-native-paper';

import { EstadoVacio } from '@/componentes/diseno/EstadoVacio';
import { InsigniaEstado } from '@/componentes/diseno/InsigniaEstado';
import { AppIcon } from '@/components/ui/AppIcon';
import { FormModal } from '@/components/ui/FormModal';
import {
  deleteClientOffline,
  listClients,
  saveClientOffline,
  type ClientRow,
} from '@/database/repositories/clientsRepository';
import {
  CLIENT_DOCUMENT_TYPES,
  clientSchema,
  type ClientDocumentType,
  type ClientFormValues,
} from '@/domain/schemas/masters';
import { canEditClients, useAuthStore } from '@/store/useAuthStore';
import { useSyncStore } from '@/store/useSyncStore';
import { PALETA } from '@/tema/paleta';

const DOC_LABELS: Record<ClientDocumentType, string> = {
  SIN_DOCUMENTO: 'Sin doc.',
  DNI: 'DNI',
  RUC: 'RUC',
  CARNET_EXTRANJERIA: 'C.E.',
  PASAPORTE: 'Pasaporte',
};

type PestanaCliente = 'TODOS' | 'DNI' | 'RUC' | 'OTROS';

export default function ClientsScreen() {
  const user = useAuthStore((s) => s.user);
  const canEdit = canEditClients(user);
  const dataRevision = useSyncStore((s) => s.dataRevision);
  const isOnline = useSyncStore((s) => s.isOnline);
  const refreshCounts = useSyncStore((s) => s.refreshCounts);
  const syncNow = useSyncStore((s) => s.syncNow);

  const [search, setSearch] = useState('');
  const [pestanaDoc, setPestanaDoc] = useState<PestanaCliente>('TODOS');
  const [items, setItems] = useState<ClientRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState<ClientRow | undefined>(undefined);
  const [deletingTarget, setDeletingTarget] = useState<ClientRow | null>(null);
  const [saving, setSaving] = useState(false);

  const {
    control,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<ClientFormValues>({
    resolver: zodResolver(clientSchema),
    defaultValues: {
      documentType: 'SIN_DOCUMENTO',
      documentNumber: '',
      name: '',
      phone: '',
      email: '',
      address: '',
      notes: '',
    },
  });

  const selectedDocType = watch('documentType');

  const loadClients = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const rows = await listClients(user.companyId, search);
      setItems(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar los clientes.');
    } finally {
      setLoading(false);
    }
  }, [user, search]);

  useEffect(() => {
    void loadClients();
  }, [loadClients, dataRevision]);

  const conteos = useMemo(() => {
    let dni = 0;
    let ruc = 0;
    let otros = 0;
    for (const c of items) {
      if (c.documentType === 'DNI') dni += 1;
      else if (c.documentType === 'RUC') ruc += 1;
      else otros += 1;
    }
    return { todos: items.length, dni, ruc, otros };
  }, [items]);

  const filteredItems = useMemo(() => {
    if (pestanaDoc === 'TODOS') return items;
    if (pestanaDoc === 'DNI') return items.filter((c) => c.documentType === 'DNI');
    if (pestanaDoc === 'RUC') return items.filter((c) => c.documentType === 'RUC');
    return items.filter((c) => c.documentType !== 'DNI' && c.documentType !== 'RUC');
  }, [items, pestanaDoc]);

  const pestanas: { id: PestanaCliente; etiqueta: string; total: number }[] = [
    { id: 'TODOS', etiqueta: 'Todos', total: conteos.todos },
    { id: 'DNI', etiqueta: 'Personas (DNI)', total: conteos.dni },
    { id: 'RUC', etiqueta: 'Empresas (RUC)', total: conteos.ruc },
    { id: 'OTROS', etiqueta: 'Otros', total: conteos.otros },
  ];

  const openCreate = () => {
    setEditing(undefined);
    reset({
      documentType: 'DNI',
      documentNumber: '',
      name: '',
      phone: '',
      email: '',
      address: '',
      notes: '',
    });
    setModalVisible(true);
  };

  const openEdit = (item: ClientRow) => {
    setEditing(item);
    reset({
      documentType: item.documentType as ClientDocumentType,
      documentNumber: item.documentNumber ?? '',
      name: item.name,
      phone: item.phone ?? '',
      email: item.email ?? '',
      address: item.address ?? '',
      notes: item.notes ?? '',
    });
    setModalVisible(true);
  };

  const onSave = async (values: ClientFormValues) => {
    if (!user) return;
    setSaving(true);
    try {
      await saveClientOffline(user.companyId, values, editing);
      await refreshCounts();
      setModalVisible(false);
      await loadClients();
      if (isOnline) void syncNow();
    } finally {
      setSaving(false);
    }
  };

  const onConfirmDelete = async () => {
    if (!deletingTarget) return;
    await deleteClientOffline(deletingTarget);
    await refreshCounts();
    setDeletingTarget(null);
    await loadClients();
    if (isOnline) void syncNow();
  };

  const obtenerIniciales = (nombre: string) =>
    nombre
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'CL';

  return (
    <View className="flex-1 bg-slate-50 px-3 py-3 sm:px-5 sm:py-4 lg:px-7 lg:py-5 overflow-hidden">
      {/* NIVEL 1: Encabezado jerárquico */}
      <View className="flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pb-3 border-b border-slate-200/80">
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Text className="text-lg sm:text-xl font-bold text-[#0B1F3A] tracking-tight" numberOfLines={1}>
              Directorio de clientes
            </Text>
            <View className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5">
              <Text className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                Maestros
              </Text>
            </View>
          </View>
          <Text className="text-xs text-slate-500 mt-0.5" numberOfLines={1}>
            Gestión de personas naturales y empresas con validación de DNI y RUC
          </Text>
        </View>

        {canEdit ? (
          <Pressable
            onPress={openCreate}
            accessibilityRole="button"
            className="flex-row items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 active:bg-blue-700">
            <AppIcon name="plus" size={15} color="#FFFFFF" />
            <Text className="text-xs font-semibold text-white">Nuevo cliente</Text>
          </Pressable>
        ) : null}
      </View>

      {/* NIVEL 2: Buscador + Pestañas por tipo de cliente */}
      <View className="pt-3 gap-2.5">
        <View className="flex-row items-center gap-2.5">
          <View className="flex-1 rounded-xl bg-white border border-slate-200/90 overflow-hidden">
            <Searchbar
              placeholder="Buscar por nombre o documento"
              value={search}
              onChangeText={setSearch}
              inputStyle={{ fontSize: 13, minHeight: 0 }}
              style={{ backgroundColor: '#FFFFFF', height: 40, elevation: 0 }}
            />
          </View>
          <View className="rounded-xl bg-white border border-slate-200/90 px-3 py-2 flex-row items-center gap-2">
            <Text className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Coincidencias
            </Text>
            <Text className="text-sm font-bold text-[#0B1F3A]">{filteredItems.length}</Text>
          </View>
        </View>

        <View className="flex-row bg-slate-200/75 p-1 rounded-xl gap-1">
          {pestanas.map((tab) => {
            const activa = pestanaDoc === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => setPestanaDoc(tab.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: activa }}
                className={`flex-1 flex-row items-center justify-center gap-1.5 py-2 px-2 rounded-lg ${
                  activa ? 'bg-[#0B1F3A]' : 'active:bg-slate-300/60'
                }`}>
                <Text
                  className={`text-xs font-semibold ${activa ? 'text-white' : 'text-slate-600'}`}
                  numberOfLines={1}>
                  {tab.etiqueta}
                </Text>
                <View
                  className={`hidden sm:flex rounded-full px-1.5 py-0.5 ${
                    activa ? 'bg-blue-500/30' : 'bg-slate-300/80'
                  }`}>
                  <Text className={`text-[10px] font-bold ${activa ? 'text-blue-100' : 'text-slate-700'}`}>
                    {tab.total}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* NIVEL 3: Listado acotado sin scroll de página */}
      <View className="flex-1 min-h-0 mt-3 bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
        {loading ? (
          <View className="flex-1 items-center justify-center gap-3">
            <ActivityIndicator size="large" color={PALETA.primario} />
            <Text className="text-sm text-slate-500">Cargando clientes...</Text>
          </View>
        ) : error ? (
          <View className="flex-1 items-center justify-center gap-3 p-6">
            <Text className="text-sm font-semibold text-red-700 text-center">{error}</Text>
            <Button mode="outlined" onPress={() => void loadClients()}>
              Reintentar
            </Button>
          </View>
        ) : (
          <FlatList
            data={filteredItems}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={
              filteredItems.length === 0
                ? { flexGrow: 1, justifyContent: 'center', padding: 16 }
                : { paddingVertical: 4 }
            }
            ListEmptyComponent={
              <EstadoVacio
                icono="users"
                titulo="No hay clientes registrados"
                descripcion="Agrega un cliente con su DNI o RUC incluso sin conexión a internet."
                textoAccion={canEdit ? 'Nuevo cliente' : undefined}
                alPresionarAccion={canEdit ? openCreate : undefined}
              />
            }
            ItemSeparatorComponent={() => <View className="h-[1px] bg-slate-100 mx-4" />}
            renderItem={({ item }) => (
              <View className="px-4 py-3 flex-row items-center justify-between gap-3">
                <View className="flex-row items-center gap-3 flex-1">
                  <View className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200/70 items-center justify-center">
                    <Text className="text-xs font-bold text-blue-700">{obtenerIniciales(item.name)}</Text>
                  </View>

                  <View className="flex-1 gap-0.5">
                    <View className="flex-row items-center flex-wrap gap-2">
                      <Text className="text-sm font-bold text-[#0B1F3A]" numberOfLines={1}>
                        {item.name}
                      </Text>
                      <InsigniaEstado
                        texto={
                          item.syncStatus === 'synced'
                            ? 'Sincronizado'
                            : item.syncStatus === 'error'
                              ? 'Con error'
                              : 'Pendiente sync'
                        }
                        variante={
                          item.syncStatus === 'synced'
                            ? 'exito'
                            : item.syncStatus === 'error'
                              ? 'peligro'
                              : 'alerta'
                        }
                      />
                    </View>

                    <Text className="text-xs text-slate-600" numberOfLines={1}>
                      {DOC_LABELS[item.documentType as ClientDocumentType] ?? item.documentType}
                      {item.documentNumber ? `: ${item.documentNumber}` : ''}
                      {item.phone ? ` · Cel: ${item.phone}` : ''}
                    </Text>

                    {item.address ? (
                      <Text className="text-xs text-slate-400" numberOfLines={1}>
                        {item.address}
                      </Text>
                    ) : null}
                  </View>
                </View>

                {canEdit ? (
                  <View className="flex-row items-center">
                    <IconButton
                      icon="pencil"
                      size={18}
                      accessibilityLabel={`Editar cliente ${item.name}`}
                      onPress={() => openEdit(item)}
                    />
                    <IconButton
                      icon="delete"
                      size={18}
                      iconColor="#B91C1C"
                      accessibilityLabel={`Eliminar cliente ${item.name}`}
                      onPress={() => setDeletingTarget(item)}
                    />
                  </View>
                ) : null}
              </View>
            )}
          />
        )}
      </View>

      <FormModal
        visible={modalVisible}
        title={editing ? 'Editar cliente' : 'Nuevo cliente'}
        onDismiss={() => setModalVisible(false)}
        footer={
          <>
            <Button onPress={() => setModalVisible(false)}>Cancelar</Button>
            <Button mode="contained" onPress={() => void handleSubmit(onSave)()} loading={saving} disabled={saving}>
              Guardar
            </Button>
          </>
        }>
        <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">Tipo de documento</Text>
        <Controller
          control={control}
          name="documentType"
          render={({ field: { value, onChange } }) => (
            <SegmentedButtons
              value={value}
              onValueChange={onChange}
              buttons={CLIENT_DOCUMENT_TYPES.slice(0, 4).map((t) => ({
                value: t,
                label: DOC_LABELS[t],
              }))}
            />
          )}
        />

        {selectedDocType !== 'SIN_DOCUMENTO' ? (
          <Controller
            control={control}
            name="documentNumber"
            render={({ field: { value, onChange, onBlur } }) => (
              <View>
                <TextInput
                  label="Número de documento"
                  mode="outlined"
                  keyboardType={selectedDocType === 'DNI' || selectedDocType === 'RUC' ? 'numeric' : 'default'}
                  value={value ?? ''}
                  onBlur={onBlur}
                  onChangeText={onChange}
                  error={Boolean(errors.documentNumber)}
                />
                {errors.documentNumber ? (
                  <HelperText type="error">{errors.documentNumber.message}</HelperText>
                ) : null}
              </View>
            )}
          />
        ) : null}

        <Controller
          control={control}
          name="name"
          render={({ field: { value, onChange, onBlur } }) => (
            <View>
              <TextInput
                label="Nombre o razón social"
                mode="outlined"
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                error={Boolean(errors.name)}
              />
              {errors.name ? <HelperText type="error">{errors.name.message}</HelperText> : null}
            </View>
          )}
        />

        <Controller
          control={control}
          name="phone"
          render={({ field: { value, onChange, onBlur } }) => (
            <View>
              <TextInput
                label="Celular (9 dígitos)"
                mode="outlined"
                keyboardType="phone-pad"
                value={value ?? ''}
                onBlur={onBlur}
                onChangeText={onChange}
                error={Boolean(errors.phone)}
              />
              {errors.phone ? <HelperText type="error">{errors.phone.message}</HelperText> : null}
            </View>
          )}
        />

        <Controller
          control={control}
          name="email"
          render={({ field: { value, onChange, onBlur } }) => (
            <View>
              <TextInput
                label="Correo electrónico"
                mode="outlined"
                keyboardType="email-address"
                autoCapitalize="none"
                value={value ?? ''}
                onBlur={onBlur}
                onChangeText={onChange}
                error={Boolean(errors.email)}
              />
              {errors.email ? <HelperText type="error">{errors.email.message}</HelperText> : null}
            </View>
          )}
        />

        <Controller
          control={control}
          name="address"
          render={({ field: { value, onChange, onBlur } }) => (
            <TextInput
              label="Dirección fiscal o de obra"
              mode="outlined"
              value={value ?? ''}
              onBlur={onBlur}
              onChangeText={onChange}
            />
          )}
        />

        <Controller
          control={control}
          name="notes"
          render={({ field: { value, onChange, onBlur } }) => (
            <TextInput
              label="Notas"
              mode="outlined"
              multiline
              numberOfLines={2}
              value={value ?? ''}
              onBlur={onBlur}
              onChangeText={onChange}
            />
          )}
        />
      </FormModal>

      <Portal>
        <Dialog visible={Boolean(deletingTarget)} onDismiss={() => setDeletingTarget(null)}>
          <Dialog.Title>Eliminar cliente</Dialog.Title>
          <Dialog.Content>
            <Text className="text-sm text-slate-600">
              ¿Deseas eliminar a "{deletingTarget?.name}"? Sus presupuestos y comprobantes históricos permanecerán
              intactos.
            </Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDeletingTarget(null)}>Cancelar</Button>
            <Button textColor="#B91C1C" onPress={() => void onConfirmDelete()}>
              Eliminar
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </View>
  );
}