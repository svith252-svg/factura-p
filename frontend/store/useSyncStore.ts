import { create } from 'zustand';

import { getSyncCounts } from '@/database/repositories/syncRepository';
import { runSyncCycle, stopActiveSyncCycle } from '@/services/sync/syncEngine';
import { getSyncAuthContext } from '@/store/syncAuthContext';

interface SyncStoreState {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  failedCount: number;
  lastSyncAtUtc: string | null;
  lastError: string | null;
  dataRevision: number;
  lastReconciledReceiptNotice: { receiptId: string; fullNumber: string } | null;
  setOnline: (online: boolean) => void;
  setReconciledReceiptNotice: (notice: { receiptId: string; fullNumber: string } | null) => void;
  clearReconciledReceiptNotice: () => void;
  refreshCounts: () => Promise<void>;
  syncNow: () => Promise<void>;
  stopSync: () => Promise<void>;
}

let inFlightSync: Promise<void> | null = null;

export const useSyncStore = create<SyncStoreState>((set, get) => ({
  isOnline: true,
  isSyncing: false,
  pendingCount: 0,
  failedCount: 0,
  lastSyncAtUtc: null,
  lastError: null,
  dataRevision: 0,
  lastReconciledReceiptNotice: null,

  setOnline: (online) => set({ isOnline: online }),
  setReconciledReceiptNotice: (notice) => set({ lastReconciledReceiptNotice: notice }),
  clearReconciledReceiptNotice: () => set({ lastReconciledReceiptNotice: null }),

  refreshCounts: async () => {
    const counts = await getSyncCounts();
    set({
      pendingCount: counts.pendingOutbox + counts.pendingMedia,
      failedCount: counts.failedOutbox + counts.conflictOutbox + counts.failedMedia,
    });
  },

  stopSync: async () => {
    try {
      await stopActiveSyncCycle();
    } finally {
      if (inFlightSync) await inFlightSync;
    }
  },

  syncNow: async () => {
    const auth = getSyncAuthContext();
    const companyId = auth.companyId;
    if (!auth.isAuthenticated || !companyId) return;
    if (!get().isOnline) {
      set({ lastError: 'Sin conexión a internet. Los cambios están guardados localmente.' });
      return;
    }

    if (inFlightSync) return inFlightSync;

    inFlightSync = (async () => {
      set({ isSyncing: true, lastError: null });
      try {
        const result = await runSyncCycle({ companyId });
        const currentAuth = getSyncAuthContext();
        if (!currentAuth.isAuthenticated || currentAuth.companyId !== companyId) return;
        await get().refreshCounts();
        const latestNotice = result.reconciledReceipts[result.reconciledReceipts.length - 1] ?? null;
        set((state) => ({
          lastSyncAtUtc: result.errorMessage ? state.lastSyncAtUtc : new Date().toISOString(),
          lastError: result.errorMessage,
          dataRevision: state.dataRevision + 1,
          lastReconciledReceiptNotice: latestNotice ?? state.lastReconciledReceiptNotice,
        }));
      } finally {
        set({ isSyncing: false });
        inFlightSync = null;
      }
    })();

    return inFlightSync;
  },
}));
