"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { TenantLabels } from "@/core/api/contracts";

type NavigationIcon = "home" | "receipt" | "documents" | "clients" | "cash" | "industry";

const navigation: Array<{
  href: string;
  icon: NavigationIcon;
  label: string;
}> = [
  { href: "/inicio", label: "Inicio", icon: "home" },
  { href: "/emitir", label: "Emitir", icon: "receipt" },
  { href: "/comprobantes", label: "Comprobantes", icon: "documents" },
  { href: "/clientes", label: "", icon: "clients" },
  { href: "/caja", label: "Caja", icon: "cash" },
  { href: "/rubro", label: "", icon: "industry" },
];

const industryModules = [
  "CONSTRUCTION_QUOTES",
  "HEALTH_PATIENTS",
  "EDUCATION_STUDENTS",
  "EDUCATION_BULK_BILLING",
  "RETAIL_POS",
  "SERVICES_BILLING",
  "FOOD_ORDERS",
  "SPORTS_BOOKINGS",
  "SECURITY_CONTRACTS",
  "TRANSPORT_DISPATCH",
  "MANUFACTURING_ORDERS",
];

const iconPaths: Record<NavigationIcon, string[]> = {
  home: ["M3 10.5 12 3l9 7.5", "M5.5 9v11h13V9", "M9.5 20v-6h5v6"],
  receipt: ["M6 3.5h12v17l-3-2-3 2-3-2-3 2z", "M9 8h6", "M9 12h6"],
  documents: ["M6 3h8l4 4v14H6z", "M14 3v5h5", "M9 12h6", "M9 16h6"],
  clients: ["M16 20v-1.6a3.4 3.4 0 0 0-3.4-3.4H7.4A3.4 3.4 0 0 0 4 18.4V20", "M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7", "M16 4.2a3.5 3.5 0 0 1 0 6.6", "M18 15h.6a3.4 3.4 0 0 1 3.4 3.4V20"],
  cash: ["M4 6.5h15a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H5a2 2 0 0 1-2-2v-12a2 2 0 0 1 2-2h13", "M20.5 11h-5a2 2 0 0 0 0 4h5", "M16 13h.01"],
  industry: ["M4 20V8l5 3V8l5 3V5h6v15z", "M7 15h1", "M11 15h1", "M16 8h1", "M16 12h1", "M16 16h1"],
};

function NavigationGlyph({ icon }: { icon: NavigationIcon }) {
  return (
    <svg
      aria-hidden="true"
      className="nav-glyph"
      fill="none"
      focusable="false"
      viewBox="0 0 24 24"
    >
      {iconPaths[icon].map((path) => (
        <path
          d={path}
          key={path}
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.75"
        />
      ))}
    </svg>
  );
}

export function Sidebar({
  companySlug,
  enabledModules = [],
  labels,
}: {
  companySlug: string;
  enabledModules?: string[];
  labels: TenantLabels;
}) {
  const pathname = usePathname();
  const hasIndustryTools = enabledModules.some((module) => industryModules.includes(module));
  const visibleNavigation = navigation.filter((item) => item.href !== "/rubro" || hasIndustryTools);
  const tenantPath = (path: string) => `/e/${encodeURIComponent(companySlug)}${path}`;

  return (
    <aside className="sidebar">
      <Link className="brand-lockup" href={tenantPath("/inicio")} aria-label="Factura-P, inicio">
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
          const href = tenantPath(item.href);
          const active = pathname === href || pathname.startsWith(`${href}/`);
          const label =
            item.href === "/clientes"
              ? labels.clientPlural
              : item.href === "/rubro"
                ? labels.verticalMenuTitle
                : item.label;
          return (
            <Link
              aria-current={active ? "page" : undefined}
              className={`sidebar-link${active ? " is-active" : ""}`}
              href={href}
              key={item.href}
            >
              <span className="nav-mark">
                <NavigationGlyph icon={item.icon} />
              </span>
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="sidebar-subnav">
        <p className="eyebrow">Configuración</p>
        <Link aria-current={pathname.startsWith(tenantPath("/configuracion/sunat")) ? "page" : undefined} className="sidebar-subnav-link" href={tenantPath("/configuracion/sunat")}>SUNAT y certificado</Link>
        <Link aria-current={pathname.startsWith(tenantPath("/configuracion/series")) ? "page" : undefined} className="sidebar-subnav-link" href={tenantPath("/configuracion/series")}>Series</Link>
        <Link aria-current={pathname.startsWith(tenantPath("/configuracion/usuarios")) ? "page" : undefined} className="sidebar-subnav-link" href={tenantPath("/configuracion/usuarios")}>Usuarios</Link>
        <Link aria-current={pathname.startsWith(tenantPath("/configuracion/integraciones")) ? "page" : undefined} className="sidebar-subnav-link" href={tenantPath("/configuracion/integraciones")}>Integraciones</Link>
      </div>
    </aside>
  );
}
