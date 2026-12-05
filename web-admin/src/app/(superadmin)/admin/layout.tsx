"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { getCurrentSession, logout } from "@/core/api/httpClient";

const platformNavigation = [
  { href: "/admin/empresas", label: "Empresas" },
  { href: "/admin/cola-sunat", label: "Cola SUNAT" },
  { href: "/admin/certificados", label: "Certificados .pfx" },
];

export default function SuperAdminLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;
    getCurrentSession()
      .then((session) => {
        if (!active) return;
        if (!session) {
          router.replace("/login");
          return;
        }
        if (!session.user.isSuperAdmin) {
          const currentCompany = session.user.companies.find(
            (company) => company.companyId === session.user.companyId,
          );
          router.replace(
            currentCompany
              ? `/e/${encodeURIComponent(currentCompany.slug)}/inicio`
              : "/login",
          );
          return;
        }
        setIsAuthorized(true);
      })
      .catch(() => {
        if (active) router.replace("/login");
      });

    return () => {
      active = false;
    };
  }, [router]);

  async function onLogout() {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await logout();
    } catch {
      // The auth proxy clears the local cookie if the upstream is unavailable.
    } finally {
      router.replace("/login");
    }
  }

  if (!isAuthorized) {
    return (
      <main className="loading-screen" aria-live="polite">
        <span className="loading-indicator" aria-hidden="true" />
        <p>Verificando el acceso a la plataforma…</p>
      </main>
    );
  }

  return (
    <div className="platform-shell">
      <aside className="sidebar platform-sidebar">
        <Link className="brand-lockup" href="/admin/empresas">
          <span className="brand-mark" aria-hidden="true">F</span>
          <span>
            <strong>Factura-P</strong>
            <small>Administración de plataforma</small>
          </span>
        </Link>
        <nav className="sidebar-subnav" aria-label="Administración de plataforma">
          <p className="eyebrow">Plataforma</p>
          {platformNavigation.map((item) => (
            <Link
              aria-current={pathname === item.href ? "page" : undefined}
              className="sidebar-subnav-link"
              href={item.href}
              key={item.href}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="platform-sidebar-actions">
          <Link className="sidebar-subnav-link" href="/empresas">
            Ir a mis empresas
          </Link>
          <button
            className="button button-secondary"
            disabled={isLoggingOut}
            onClick={() => void onLogout()}
            type="button"
          >
            {isLoggingOut ? "Cerrando sesión…" : "Cerrar sesión"}
          </button>
        </div>
      </aside>
      <main className="platform-main">{children}</main>
    </div>
  );
}
