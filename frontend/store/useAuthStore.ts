import { create } from 'zustand';

import { clearLocalBusinessData } from '@/database/repositories/syncRepository';
import {
  apiRequest,
  clearStoredSession,
  getOrCreateDeviceId,
  loadStoredSession,
  restoreStoredSession,
  saveStoredSession,
  setOnSessionExpired,
  switchCompany as switchCompanyRequest,
  type AuthResponseDto,
  type StoredUserProfile,
} from '@/services/api/apiClient';
import { updateSyncAuthContext } from '@/store/syncAuthContext';
import { useSyncStore } from '@/store/useSyncStore';

interface AuthState {
  isHydrated: boolean;
  isAuthenticated: boolean;
  user: StoredUserProfile | null;
  hydrate: () => Promise<void>;
  login: (email: string, password: string, companyId?: string) => Promise<void>;
  switchCompany: (companyId: string) => Promise<void>;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  isHydrated: false,
  isAuthenticated: false,
  user: null,

  hydrate: async () => {
    setOnSessionExpired(() => {
      updateSyncAuthContext(false, null);
      set({ isAuthenticated: false, user: null });
    });

    const session = await restoreStoredSession();
    const isAuthenticated = Boolean(session.accessToken && session.user);
    updateSyncAuthContext(isAuthenticated, isAuthenticated ? session.user?.companyId ?? null : null);
    set({
      isHydrated: true,
      isAuthenticated,
      user: session.user,
    });
  },

  login: async (email: string, password: string, companyId?: string) => {
    const previousCompanyId = get().user?.companyId;
    const deviceId = await getOrCreateDeviceId();
    const auth = await apiRequest<AuthResponseDto>('/auth/login', {
      method: 'POST',
      body: { email: email.trim(), password, companyId, deviceId },
      skipAuth: true,
    });

    if (previousCompanyId && previousCompanyId !== auth.user.companyId) {
      updateSyncAuthContext(false, null);
      set({ isAuthenticated: false, user: null });
      await useSyncStore.getState().stopSync();
      await clearLocalBusinessData();
    }

    await saveStoredSession(auth);
    updateSyncAuthContext(true, auth.user.companyId);
    set({ isAuthenticated: true, user: auth.user });
  },

  switchCompany: async (companyId: string) => {
    const auth = await switchCompanyRequest(companyId);
    await useSyncStore.getState().stopSync();
    await saveStoredSession(auth);
    updateSyncAuthContext(true, auth.user.companyId);
    set({ isAuthenticated: true, user: auth.user });
  },

  logout: async () => {
    updateSyncAuthContext(false, null);
    let syncError: unknown;
    try {
      await useSyncStore.getState().stopSync();
    } catch (error) {
      syncError = error;
    }

    try {
      const session = await loadStoredSession();
      if (session.refreshToken) {
        try {
          await apiRequest<void>('/auth/logout', {
            method: 'POST',
            body: { refreshToken: session.refreshToken ?? '' },
          });
        } catch (error) {
          console.warn('[Auth] No se pudo revocar la sesion en el servidor; se cerrara localmente.', error);
        }
      }
    } finally {
      try {
        await clearStoredSession();
      } finally {
        try {
          await clearLocalBusinessData();
        } finally {
          set({ isAuthenticated: false, user: null });
        }
      }
    }

    if (syncError) throw syncError;
  },
}));

export function canEditSettings(user: StoredUserProfile | null): boolean {
  return user?.role === 'Admin';
}

export function canEditCatalog(user: StoredUserProfile | null): boolean {
  return user?.role === 'Admin';
}

export function canEditClients(user: StoredUserProfile | null): boolean {
  return user?.role === 'Admin' || user?.role === 'Cotizador';
}

export function canManageCash(user: StoredUserProfile | null): boolean {
  return user?.role === 'Admin' || user?.role === 'Cajero';
}

export function canRecordCashMovement(user: StoredUserProfile | null): boolean {
  return user?.role === 'Admin' || user?.role === 'Cotizador' || user?.role === 'Cajero';
}
