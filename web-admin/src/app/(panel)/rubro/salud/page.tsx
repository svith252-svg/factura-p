"use client";

import Link from "next/link";
import { useCallback } from "react";
import { apiRequest } from "@/core/api/httpClient";
import { useApiData } from "@/core/api/useApiData";
import type { ClientRecord, PagedResult, TenantBootstrap } from "@/core/api/contracts";
import { DataTableSticky, type DataTableColumn } from "@/components/table/DataTableSticky";
import { PageHeader, PanelMessage, PanelSection } from "@/components/panel/PanelPrimitives";

interface HealthData {
  bootstrap: TenantBootstrap;
  patients: ClientRecord[];
}

export default function HealthToolsPage() {
  const load = useCallback(async () => {
    const bootstrap = await apiRequest<TenantBootstrap>("tenant/bootstrap");
    if (!bootstrap.enabledModules.includes("HEALTH_PATIENTS")) {
      return { bootstrap, patients: [] } satisfies HealthData;
    }
    const patients = await apiRequest<PagedResult<ClientRecord>>("clients?page=1&pageSize=200");
    return { bootstrap, patients: patients.items } satisfies HealthData;
  }, []);
  const { data, error, isLoading } = useApiData(load);

  const columns: DataTableColumn<ClientRecord>[] = [
    { key: "patient", header: "Paciente", cell: (patient) => patient.name },
    { key: "document", header: "Documento", cell: (patient) => `${patient.documentType.replaceAll("_", " ")} ${patient.documentNumber ?? "—"}` },
    { key: "phone", header: "Celular", cell: (patient) => patient.phone ?? "—" },
    {
      key: "issue",
      header: "Atención rápida",
      cell: (patient) => (
        <div className="table-actions">
          <Link className="button button-small button-secondary" href={`/emitir?clientId=${encodeURIComponent(patient.id)}&receiptType=BOLETA`}>Boleta</Link>
          {patient.documentType === "RUC" && (
            <Link className="button button-small button-secondary" href={`/emitir?clientId=${encodeURIComponent(patient.id)}&receiptType=FACTURA`}>Factura</Link>
          )}
        </div>
      ),
    },
  ];

  if (isLoading && !data) return <p className="loading-inline" aria-live="polite">Cargando pacientes…</p>;
  if (error && !data) return <PanelMessage tone="error">{error.message}</PanelMessage>;
  if (!data) return null;
  if (!data.bootstrap.enabledModules.includes("HEALTH_PATIENTS")) {
    return <PanelMessage tone="warning">La herramienta Salud no está habilitada para esta empresa.</PanelMessage>;
  }

  return (
    <div className="page-stack">
      <PageHeader eyebrow="Salud" title="Pacientes y atenciones" description="Elige un paciente para preparar una boleta o factura en la pantalla de emisión." />
      {error && <PanelMessage tone="error">{error.message}</PanelMessage>}
      <PanelSection title="Directorio de pacientes" actions={<Link className="button button-secondary button-fit" href="/clientes">Gestionar pacientes</Link>}>
        <DataTableSticky rows={data.patients} columns={columns} getRowKey={(patient) => patient.id} label="Pacientes" />
      </PanelSection>
    </div>
  );
}
