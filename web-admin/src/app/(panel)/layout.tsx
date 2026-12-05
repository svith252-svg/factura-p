"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CompanySwitcher } from "@/components/shell/CompanySwitcher";
import { Sidebar } from "@/components/shell/Sidebar";
import { ApiError, logout, switchCompany } from "@/core/api/httpClient";
import { useTenantBootstrap } from "@/core/bootstrap/useTenantBootstrap";

export default function PanelLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { data, user, error, isLoading, reload } = useTenantBootstrap();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const routingCompanyId = useRef<string | null>(null);
  const routeMatch = pathname.match(/^\/e\/([^/]+)(\/.*)?$/);
  const routeSlug = routeMatch?.[1] ?? null;
  const routeSuffix = routeMatch?.[2] || "/inicio";
  const activeCompany = user?.companies.find((company) => company.companyId === user.companyId);
  const routeCompany = routeSlug
    ? user?.companies.find((company) => company.slug === routeSlug)
    : undefined;

  async function onLogout() {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await logout();
    } catch {
      // The proxy clears the local cookie even when the backend is unavailable.
    } finally {
      router.replace("/login");
    }
  }

  useEffect(() => {
    if (error instanceof ApiError && error.status === 401) {
      router.replace("/login");
    }
  }, [error, router]);

  useEffect(() => {
    if (isLoading || !user) return;

    if (!routeSlug) {
      if (activeCompany) {
        const destination = pathname === "/" ? "/inicio" : pathname;
        router.replace(`/e/${encodeURIComponent(activeCompany.slug)}${destination}`);
      } else {
        router.replace("/login");
      }
      return;
    }

    if (!routeCompany) {
      if (activeCompany) {
        router.replace(
          `/e/${encodeURIComponent(activeCompany.slug)}${routeSuffix}`,
        );
      } else {
        router.replace("/login");
      }
      return;
    }

    if (routeCompany.companyId !== user.companyId) {
      if (routingCompanyId.current === routeCompany.companyId) return;
      routingCompanyId.current = routeCompany.companyId;
      void switchCompany(routeCompany.companyId)
        .then(() => {
          reload();
          routingCompanyId.current = null;
        })
        .catch(() => {
          routingCompanyId.current = null;
          router.replace(
            activeCompany
              ? `/e/${encodeURIComponent(activeCompany.slug)}${routeSuffix}`
              : "/login",
          );
        });
    }
  }, [
    activeCompany,
    isLoading,
    pathname,
    reload,
    routeCompany,
    routeSlug,
    routeSuffix,
    router,
    user,
  ]);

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

  if (
    (routeSlug && (!routeCompany || routeCompany.companyId !== user.companyId)) ||
    (!routeSlug && activeCompany)
  ) {
    return (
      <main className="loading-screen" aria-live="polite">
        <span className="loading-indicator" aria-hidden="true" />
        <p>Abriendo el espacio de trabajo…</p>
      </main>
    );
  }

  return (
    <div className="panel-shell">
      <Sidebar companySlug={data.company.slug} enabledModules={data.enabledModules} labels={data.labels} />
      <div className="panel-main">
        <header className="panel-header">
          <div
            className="workspace-label"
            style={{
              borderLeft: `3px solid ${data.company.brandPrimaryHex}`,
              paddingLeft: "0.65rem",
            }}
          >
            <span className="eyebrow">Espacio de trabajo</span>
            <strong>{data.company.name}</strong>
            <small>
              RUC {data.company.ruc} · {data.company.industryCode}
            </small>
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
            <button
              className="button button-secondary"
              disabled={isLoggingOut}
              onClick={() => void onLogout()}
              type="button"
            >
              {isLoggingOut ? "Cerrando sesión…" : "Cerrar sesión"}
            </button>
          </div>
        </header>
        <main className="panel-content">{children}</main>
      </div>
    </div>
  );
}
