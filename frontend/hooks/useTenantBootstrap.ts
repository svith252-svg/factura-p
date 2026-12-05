import { useCallback, useEffect, useState } from 'react';

import type { TenantBootstrap } from '@/services/api/contracts';
import { apiRequest } from '@/services/api/apiClient';

export interface TenantBootstrapState {
  data: TenantBootstrap | null;
  error: string | null;
  isLoading: boolean;
  reload: () => Promise<void>;
}

export function useTenantBootstrap(enabled: boolean): TenantBootstrapState {
  const [data, setData] = useState<TenantBootstrap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(enabled);

  const reload = useCallback(async () => {
    if (!enabled) return;
    setIsLoading(true);
    setError(null);
    try {
      setData(await apiRequest<TenantBootstrap>('/tenant/bootstrap'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo cargar la empresa.');
    } finally {
      setIsLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, isLoading, reload };
}
