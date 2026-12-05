import { createContext, useContext } from 'react';

import type { TenantBootstrap } from '@/services/api/contracts';

export const TenantContext = createContext<TenantBootstrap | null>(null);

export function useTenant(): TenantBootstrap {
  const tenant = useContext(TenantContext);
  if (!tenant) {
    throw new Error('useTenant debe usarse dentro del layout de una empresa.');
  }
  return tenant;
}
