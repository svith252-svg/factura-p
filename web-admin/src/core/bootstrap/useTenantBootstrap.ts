"use client";

import { useCallback, useEffect, useState } from "react";
import { apiRequest, getCurrentSession } from "@/core/api/httpClient";
import type { AuthUser, TenantBootstrap } from "@/core/api/contracts";

export interface TenantBootstrapState {
  data: TenantBootstrap | null;
  user: AuthUser | null;
  error: Error | null;
  isLoading: boolean;
  reload: () => void;
}

export function useTenantBootstrap(): TenantBootstrapState {
  const [data, setData] = useState<TenantBootstrap | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [requestNumber, setRequestNumber] = useState(0);

  const reload = useCallback(() => {
    setIsLoading(true);
    setError(null);
    setRequestNumber((number) => number + 1);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<TenantBootstrap>("tenant/bootstrap"),
      getCurrentSession(),
    ])
      .then(([bootstrap, session]) => {
        if (!active) return;
        if (!session) throw new Error("La sesión ha expirado.");
        setData(bootstrap);
        setUser(session.user);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(
          cause instanceof Error
            ? cause
            : new Error("No se pudo cargar la información de la empresa."),
        );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [requestNumber]);

  return { data, user, error, isLoading, reload };
}
