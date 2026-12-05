export interface SyncAuthContext {
  isAuthenticated: boolean;
  companyId: string | null;
}

let syncAuthContext: SyncAuthContext = {
  isAuthenticated: false,
  companyId: null,
};

export function updateSyncAuthContext(isAuthenticated: boolean, companyId: string | null): void {
  syncAuthContext = { isAuthenticated, companyId };
}

export function getSyncAuthContext(): Readonly<SyncAuthContext> {
  return syncAuthContext;
}
