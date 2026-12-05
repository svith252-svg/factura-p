"use client";

import { useCallback } from "react";
import { apiRequest } from "@/core/api/httpClient";
import { useApiData } from "@/core/api/useApiData";
import type { PagedResult, QuoteRecord, ServiceTemplateRecord, TenantBootstrap } from "@/core/api/contracts";
import { DataTableSticky, type DataTableColumn } from "@/components/table/DataTableSticky";
import { PageHeader, PanelMessage, PanelSection, formatDate, formatMinor } from "@/components/panel/PanelPrimitives";

interface ConstructionData {
  bootstrap: TenantBootstrap;
  quotes: QuoteRecord[];
  templates: ServiceTemplateRecord[];
}

export default function ConstructionToolsPage() {
  const load = useCallback(async () => {
    const bootstrap = await apiRequest<TenantBootstrap>("tenant/bootstrap");
    if (!bootstrap.enabledModules.includes("CONSTRUCTION_QUOTES")) {
      return { bootstrap, quotes: [], templates: [] } satisfies ConstructionData;
    }
    const [quotes, templates] = await Promise.all([
      apiRequest<PagedResult<QuoteRecord>>("quotes?page=1&pageSize=50"),
      apiRequest<PagedResult<ServiceTemplateRecord>>("templates?page=1&pageSize=50"),
    ]);
    return { bootstrap, quotes: quotes.items, templates: templates.items } satisfies ConstructionData;
  }, []);
  const { data, error, isLoading } = useApiData(load);

  const quoteColumns: DataTableColumn<QuoteRecord>[] = [
    { key: "code", header: "Presupuesto", cell: (quote) => quote.quoteNumber ?? quote.localCode },
    { key: "project", header: "Obra", cell: (quote) => quote.projectName },
    { key: "status", header: "Estado", cell: (quote) => quote.status.replaceAll("_", " ") },
    { key: "total", header: "Total", cell: (quote) => formatMinor(quote.totalFinalMinor, quote.currencyIso) },
    { key: "updated", header: "Actualizado", cell: (quote) => formatDate(quote.updatedAtUtc) },
  ];
  const templateColumns: DataTableColumn<ServiceTemplateRecord>[] = [
    { key: "name", header: "Plantilla", cell: (template) => template.name },
    { key: "category", header: "Categoría", cell: (template) => template.categoryName ?? "—" },
    { key: "description", header: "Descripción", cell: (template) => template.description ?? "—" },
    { key: "items", header: "Partidas", cell: (template) => template.items.length },
    { key: "status", header: "Estado", cell: (template) => template.isActive ? "Activa" : "Inactiva" },
  ];

  if (isLoading && !data) return <p className="loading-inline" aria-live="polite">Cargando datos de obras…</p>;
  if (error && !data) return <PanelMessage tone="error">{error.message}</PanelMessage>;
  if (!data) return null;
  if (!data.bootstrap.enabledModules.includes("CONSTRUCTION_QUOTES")) {
    return <PanelMessage tone="warning">La herramienta Obras no está habilitada para esta empresa.</PanelMessage>;
  }

  return (
    <div className="page-stack">
      <PageHeader eyebrow="Construcción" title="Obras y presupuestos" description="Presupuestos y plantillas cargados desde los servicios existentes de la empresa." />
      {error && <PanelMessage tone="error">{error.message}</PanelMessage>}
      <PanelSection title="Presupuestos recientes">
        <DataTableSticky rows={data.quotes} columns={quoteColumns} getRowKey={(quote) => quote.id} label="Presupuestos de obras" />
      </PanelSection>
      <PanelSection title="Plantillas de servicio">
        <DataTableSticky rows={data.templates} columns={templateColumns} getRowKey={(template) => template.id} label="Plantillas de obras" />
      </PanelSection>
    </div>
  );
}
