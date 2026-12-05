"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const navigation = [
  { href: "/inicio", label: "Inicio", mark: "IN" },
  { href: "/emitir", label: "Emitir", mark: "EM" },
  { href: "/comprobantes", label: "Comprobantes", mark: "CO" },
  { href: "/clientes", label: "Clientes", mark: "CL" },
  { href: "/caja", label: "Caja", mark: "CA" },
  { href: "/rubro", label: "Rubro", mark: "RU" },
];

export function Sidebar({
  isSuperAdmin = false,
  enabledModules = [],
}: {
  isSuperAdmin?: boolean;
  enabledModules?: string[];
}) {
  const pathname = usePathname();
  const hasIndustryTools = enabledModules.some((module) =>
    ["CONSTRUCTION_QUOTES", "HEALTH_PATIENTS", "EDUCATION_STUDENTS", "EDUCATION_BULK_BILLING"].includes(module),
  );
  const visibleNavigation = navigation.filter((item) => item.href !== "/rubro" || hasIndustryTools);

  return (
    <aside className="sidebar">
      <Link className="brand-lockup" href="/" aria-label="Factura-P, inicio">
        <span className="brand-mark" aria-hidden="true">
          F
        </span>
        <span>
          <strong>Factura-P</strong>
          <small>Administración</small>
        </span>
      </Link>

      <nav className="sidebar-nav" aria-label="Navegación principal">
        {visibleNavigation.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              aria-current={active ? "page" : undefined}
              className={`sidebar-link${active ? " is-active" : ""}`}
              href={item.href}
              key={item.href}
            >
              <span className="nav-mark" aria-hidden="true">
                {item.mark}
              </span>
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="sidebar-subnav">
        <p className="eyebrow">Configuración</p>
        <Link aria-current={pathname.startsWith("/configuracion/sunat") ? "page" : undefined} className="sidebar-subnav-link" href="/configuracion/sunat">SUNAT y certificado</Link>
        <Link aria-current={pathname.startsWith("/configuracion/series") ? "page" : undefined} className="sidebar-subnav-link" href="/configuracion/series">Series</Link>
        <Link aria-current={pathname.startsWith("/configuracion/usuarios") ? "page" : undefined} className="sidebar-subnav-link" href="/configuracion/usuarios">Usuarios</Link>
        <Link aria-current={pathname.startsWith("/configuracion/integraciones") ? "page" : undefined} className="sidebar-subnav-link" href="/configuracion/integraciones">Integraciones</Link>
      </div>
      {isSuperAdmin && (
        <div className="sidebar-subnav sidebar-admin-nav">
          <p className="eyebrow">Plataforma</p>
          <Link aria-current={pathname.startsWith("/admin/empresas") ? "page" : undefined} className="sidebar-subnav-link" href="/admin/empresas">Empresas</Link>
          <Link aria-current={pathname.startsWith("/admin/cola-sunat") ? "page" : undefined} className="sidebar-subnav-link" href="/admin/cola-sunat">Cola SUNAT</Link>
          <Link aria-current={pathname.startsWith("/admin/certificados") ? "page" : undefined} className="sidebar-subnav-link" href="/admin/certificados">Certificados</Link>
        </div>
      )}
    </aside>
  );
}
