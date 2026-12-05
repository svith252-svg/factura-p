import { create } from 'zustand';

import { clearLocalBusinessData } from '@/database/repositories/syncRepository';
import {
  apiRequest,
  clearStoredSession,
  getOrCreateDeviceId,
  loadStoredSession,
  saveStoredSession,
  setOnSessionExpired,
  type AuthResponseDto,
  type StoredUserProfile,
} from '@/services/api/apiClient';
import { useSyncStore } from '@/store/useSyncStore';

interface AuthState {
  isHydrated: boolean;
  isAuthenticated: boolean;
  user: StoredUserProfile | null;
  hydrate: () => Promise<void>;
  login: (email: string, password: string, companyId?: string) => Promise<void>;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  isHydrated: false,
  isAuthenticated: false,
  user: null,

  hydrate: async () => {
    setOnSessionExpired(() => {
      set({ isAuthenticated: false, user: null });
    });

    const session = await loadStoredSession();
    set({
      isHydrated: true,
      isAuthenticated: Boolean(session.accessToken && session.user),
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
      set({ isAuthenticated: false, user: null });
      await useSyncStore.getState().stopSync();
      await clearLocalBusinessData();
    }

    await saveStoredSession(auth);
    set({ isAuthenticated: true, user: auth.user });
  },

  logout: async () => {
    set({ isAuthenticated: false, user: null });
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
            body: { refreshToken: session.refreshToken },
          });
        } catch (error) {
          console.warn('[Auth] No se pudo revocar la sesion en el servidor; se cerrara localmente.', error);
        }
      }
    } finally {
      try {
        await clearStoredSession();
      } finally {
        await clearLocalBusinessData();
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
