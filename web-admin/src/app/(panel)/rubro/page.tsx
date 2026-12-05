"use client";

import Link from "next/link";
import { useCallback } from "react";
import { apiRequest } from "@/core/api/httpClient";
import { useApiData } from "@/core/api/useApiData";
import type { TenantBootstrap } from "@/core/api/contracts";
import { PageHeader, PanelMessage, PanelSection } from "@/components/panel/PanelPrimitives";

export default function IndustryToolsPage() {
  const load = useCallback(() => apiRequest<TenantBootstrap>("tenant/bootstrap"), []);
  const { data, error, isLoading } = useApiData(load);

  if (isLoading && !data) return <p className="loading-inline" aria-live="polite">Cargando herramientas…</p>;
  if (error && !data) return <PanelMessage tone="error">{error.message}</PanelMessage>;
  if (!data) return null;

  const availableTools = [
    { module: "CONSTRUCTION_QUOTES", href: "/rubro/obras", title: "Obras", description: "Consulta presupuestos y plantillas de servicios." },
    { module: "HEALTH_PATIENTS", href: "/rubro/salud", title: "Salud", description: "Busca pacientes y abre una emisión rápida." },
    { module: "EDUCATION_STUDENTS", href: "/rubro/educacion", title: "Educación", description: "Consulta alumnos, pensiones y carga por lote." },
  ].filter((tool) => data.enabledModules.includes(tool.module));

  return (
    <div className="page-stack">
      <PageHeader eyebrow={data.company.industryCode} title="Herramientas por rubro" description="Accesos disponibles según los módulos activos de tu empresa." />
      {error && <PanelMessage tone="error">{error.message}</PanelMessage>}
      {availableTools.length === 0 ? (
        <PanelMessage>Tu empresa no tiene módulos sectoriales activos.</PanelMessage>
      ) : (
        availableTools.map((tool) => (
          <PanelSection key={tool.module} title={tool.title} description={tool.description}>
            <Link className="button button-secondary button-fit" href={tool.href}>Abrir herramienta</Link>
          </PanelSection>
        ))
      )}
    </div>
  );
}
