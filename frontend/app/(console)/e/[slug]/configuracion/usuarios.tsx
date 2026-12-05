import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { TenantLoading, TenantMessage, TenantPage, TenantPanel, formatDate } from '@/components/tenant/TenantPage';
import { ResponsiveTable } from '@/components/tenant/ResponsiveTable';
import type { ResponsiveTableColumn } from '@/components/tenant/ResponsiveTable.types';
import { apiRequest } from '@/services/api/apiClient';
import type { CompanyUserRecord } from '@/services/api/contracts';
import { canEditSettings, useAuthStore } from '@/store/useAuthStore';

const roles: CompanyUserRecord['role'][] = ['Admin', 'Cotizador', 'Cajero', 'Lectura'];

export default function CompanyUsersSettings() {
  const currentUser = useAuthStore((state) => state.user);
  const [users, setUsers] = useState<CompanyUserRecord[]>([]);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<CompanyUserRecord['role']>('Cotizador');
  const [editing, setEditing] = useState<CompanyUserRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setUsers(await apiRequest<CompanyUserRecord[]>('/company-users'));
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudieron cargar los usuarios.', tone: 'error' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async () => {
    if (!fullName.trim() || !email.trim() || password.length < 12) {
      setNotice({ message: 'Completa el nombre, correo y una contraseña de al menos 12 caracteres.', tone: 'error' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest('/company-users', { method: 'POST', body: { email: email.trim(), fullName: fullName.trim(), password, role } });
      setEmail('');
      setFullName('');
      setPassword('');
      setRole('Cotizador');
      setNotice({ message: 'Usuario agregado a la empresa.', tone: 'success' });
      await load();
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo crear el usuario.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const saveMembership = async () => {
    if (!editing) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`/company-users/${encodeURIComponent(editing.userId)}`, {
        method: 'PUT',
        body: { role: editing.role, isActive: editing.isActive },
      });
      setNotice({ message: 'Membresía actualizada.', tone: 'success' });
      setEditing(null);
      await load();
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo actualizar la membresía.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const canEdit = canEditSettings(currentUser);
  const columns: ResponsiveTableColumn<CompanyUserRecord>[] = [
    {
      key: 'user',
      title: 'Usuario',
      render: (user) => (
        <View className="gap-0.5">
          <Text className="text-sm font-semibold text-slate-900">{user.fullName}</Text>
          <Text className="text-xs text-slate-500">{user.email}</Text>
        </View>
      ),
    },
    { key: 'role', title: 'Rol', render: (user) => <Text className="text-sm text-slate-700">{user.role}</Text> },
    {
      key: 'status',
      title: 'Estado',
      render: (user) => <Text className="text-sm text-slate-700">{user.isActive ? 'Activo' : 'Inactivo'}</Text>,
    },
    {
      key: 'created',
      title: 'Agregado',
      render: (user) => <Text className="text-sm text-slate-600">{formatDate(user.createdAtUtc)}</Text>,
    },
    ...(canEdit ? [{
      key: 'actions',
      title: 'Acciones',
      render: (user: CompanyUserRecord) => (
        <Pressable onPress={() => setEditing(user)} className="rounded-lg bg-slate-100 px-3 py-2">
          <Text className="text-xs font-semibold text-slate-700">Editar</Text>
        </Pressable>
      ),
    }] : []),
  ];

  return (
    <TenantPage eyebrow="Configuración de empresa" title="Usuarios y permisos" description="Administra el acceso y los roles en esta empresa.">
      {notice ? <TenantMessage tone={notice.tone}>{notice.message}</TenantMessage> : null}
      {canEdit ? (
        <TenantPanel title="Agregar usuario">
          <View className="gap-3">
            <TextInput accessibilityLabel="Nombre completo" onChangeText={setFullName} placeholder="Nombre completo" value={fullName} className="rounded-xl border border-slate-300 px-3.5 py-3" />
            <TextInput accessibilityLabel="Correo" autoCapitalize="none" keyboardType="email-address" onChangeText={setEmail} placeholder="Correo electrónico" value={email} className="rounded-xl border border-slate-300 px-3.5 py-3" />
            <TextInput accessibilityLabel="Contraseña temporal" autoCapitalize="none" onChangeText={setPassword} placeholder="Contraseña temporal (mínimo 12 caracteres)" secureTextEntry value={password} className="rounded-xl border border-slate-300 px-3.5 py-3" />
            <View className="flex-row flex-wrap gap-2">
              {roles.map((item) => (
                <Pressable key={item} onPress={() => setRole(item)} className={`rounded-full px-3 py-2 ${role === item ? 'bg-blue-700' : 'bg-slate-100'}`}>
                  <Text className={`text-xs font-semibold ${role === item ? 'text-white' : 'text-slate-600'}`}>{item}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable disabled={busy} onPress={() => void create()} className="self-start rounded-xl bg-blue-700 px-4 py-3 disabled:opacity-60">
              <Text className="font-semibold text-white">{busy ? 'Creando…' : 'Crear usuario'}</Text>
            </Pressable>
          </View>
        </TenantPanel>
      ) : null}
      {editing && canEdit ? (
        <TenantPanel title={`Membresía de ${editing.fullName}`}>
          <View className="gap-3">
            <View className="flex-row flex-wrap gap-2">
              {roles.map((item) => (
                <Pressable key={item} onPress={() => setEditing({ ...editing, role: item })} className={`rounded-full px-3 py-2 ${editing.role === item ? 'bg-blue-700' : 'bg-slate-100'}`}>
                  <Text className={`text-xs font-semibold ${editing.role === item ? 'text-white' : 'text-slate-600'}`}>{item}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable onPress={() => setEditing({ ...editing, isActive: !editing.isActive })} className="self-start rounded-lg bg-slate-100 px-3 py-2">
              <Text className="text-sm font-medium text-slate-700">{editing.isActive ? 'Desactivar usuario' : 'Activar usuario'}</Text>
            </Pressable>
            <View className="flex-row gap-2">
              <Pressable disabled={busy} onPress={() => void saveMembership()} className="rounded-xl bg-blue-700 px-4 py-3">
                <Text className="font-semibold text-white">Guardar cambios</Text>
              </Pressable>
              <Pressable onPress={() => setEditing(null)} className="rounded-xl bg-slate-100 px-4 py-3">
                <Text className="font-semibold text-slate-700">Cancelar</Text>
              </Pressable>
            </View>
          </View>
        </TenantPanel>
      ) : null}
      <TenantPanel title="Usuarios de la empresa">
        {loading && users.length === 0 ? <TenantLoading label="Cargando usuarios…" /> : null}
        {!loading || users.length > 0 ? (
          <ResponsiveTable
            rows={users}
            columns={columns}
            getRowKey={(user) => user.userId}
            label="Usuarios de la empresa"
            emptyMessage="No hay usuarios registrados."
          />
        ) : null}
      </TenantPanel>
    </TenantPage>
  );
}
