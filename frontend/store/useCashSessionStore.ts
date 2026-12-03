import { create } from 'zustand';

import {
  getActiveCashSession,
  listAccountsWithBalance,
  type AccountWithBalance,
  type CashSessionRow,
} from '@/database/repositories/cashflowRepository';

interface CashSessionStoreState {
  accounts: AccountWithBalance[];
  activeSessionsByAccount: Record<string, CashSessionRow | null>;
  isLoading: boolean;
  refreshCashState: (companyId: string) => Promise<void>;
}

export const useCashSessionStore = create<CashSessionStoreState>((set) => ({
  accounts: [],
  activeSessionsByAccount: {},
  isLoading: false,

  refreshCashState: async (companyId: string) => {
    set({ isLoading: true });
    try {
      const accounts = await listAccountsWithBalance(companyId);
      const entries = await Promise.all(
        accounts.map(async (acc) => [acc.id, await getActiveCashSession(companyId, acc.id)] as const)
      );
      set({
        accounts,
        activeSessionsByAccount: Object.fromEntries(entries),
      });
    } finally {
      set({ isLoading: false });
    }
  },
}));
