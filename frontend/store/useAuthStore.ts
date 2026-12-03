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

interface AuthState {
  isHydrated: boolean;
  isAuthenticated: boolean;
  user: StoredUserProfile | null;
  hydrate: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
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

  login: async (email: string, password: string) => {
    const previousCompanyId = get().user?.companyId;
    const deviceId = await getOrCreateDeviceId();
    const auth = await apiRequest<AuthResponseDto>('/auth/login', {
      method: 'POST',
      body: { email: email.trim(), password, deviceId },
      skipAuth: true,
    });

    if (previousCompanyId && previousCompanyId !== auth.user.companyId) {
      await clearLocalBusinessData();
    }

    await saveStoredSession(auth);
    set({ isAuthenticated: true, user: auth.user });
  },

  logout: async () => {
    const session = await loadStoredSession();
    if (session.refreshToken) {
      try {
        await apiRequest<void>('/auth/logout', {
          method: 'POST',
          body: { refreshToken: session.refreshToken },
        });
      } catch {
        // Si no hay red al cerrar sesion, se revoca localmente igualmente.
      }
    }

    await clearStoredSession();
    set({ isAuthenticated: false, user: null });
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
