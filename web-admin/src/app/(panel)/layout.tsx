"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CompanySwitcher } from "@/components/shell/CompanySwitcher";
import { Sidebar } from "@/components/shell/Sidebar";
import { ApiError } from "@/core/api/httpClient";
import { useTenantBootstrap } from "@/core/bootstrap/useTenantBootstrap";

export default function PanelLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { data, user, error, isLoading, reload } = useTenantBootstrap();

  useEffect(() => {
    if (error instanceof ApiError && error.status === 401) {
      router.replace("/login");
    }
  }, [error, router]);

  if (isLoading || !data || !user) {
    if (error) {
      return (
        <main className="panel-error">
          <div className="error-mark" aria-hidden="true">
            !
          </div>
          <p className="eyebrow">No se pudo abrir el panel</p>
          <h1>La información de tu empresa no está disponible.</h1>
          <p>{error.message}</p>
          <button className="button button-secondary" onClick={reload} type="button">
            Reintentar
          </button>
          <Link className="text-link" href="/login">
            Volver al inicio de sesión
          </Link>
        </main>
      );
    }
    return (
      <main className="loading-screen" aria-live="polite">
        <span className="loading-indicator" aria-hidden="true" />
        <p>Cargando el espacio de trabajo…</p>
      </main>
    );
  }

  return (
    <div className="panel-shell">
      <Sidebar enabledModules={data.enabledModules} isSuperAdmin={user.isSuperAdmin} />
      <div className="panel-main">
        <header className="panel-header">
          <div className="workspace-label">
            <span className="eyebrow">Espacio de trabajo</span>
            <strong>{data.company.name}</strong>
          </div>
          <div className="panel-header-actions">
            <CompanySwitcher onCompanySwitched={reload} user={user} />
            <div className="user-summary">
              <span className="user-avatar" aria-hidden="true">
                {user.fullName.trim().charAt(0).toLocaleUpperCase("es")}
              </span>
              <span>
                <strong>{user.fullName}</strong>
                <small>{user.role}</small>
              </span>
            </div>
          </div>
        </header>
        <main className="panel-content">{children}</main>
      </div>
    </div>
  );
}
