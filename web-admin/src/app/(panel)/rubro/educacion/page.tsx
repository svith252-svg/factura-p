"use client";

import Link from "next/link";
import { useCallback } from "react";
import { apiRequest } from "@/core/api/httpClient";
import { useApiData } from "@/core/api/useApiData";
import type { ClientRecord, PagedResult, TenantBootstrap } from "@/core/api/contracts";
import { DataTableSticky, type DataTableColumn } from "@/components/table/DataTableSticky";
import { PageHeader, PanelMessage, PanelSection } from "@/components/panel/PanelPrimitives";

interface EducationData {
  bootstrap: TenantBootstrap;
  students: ClientRecord[];
}

function studentDetails(customFieldsJson: string | null): string {
  if (!customFieldsJson) return "Sin campos académicos";
  try {
    const fields: unknown = JSON.parse(customFieldsJson);
    if (typeof fields !== "object" || fields === null || Array.isArray(fields)) {
      return "Campos académicos no válidos";
    }
    const values = fields as Record<string, unknown>;
    return ["codigoAlumno", "grado", "seccion"]
      .map((key) => values[key])
      .filter((value): value is string | number => typeof value === "string" || typeof value === "number")
      .join(" · ") || "Sin campos académicos";
  } catch {
    return "Campos académicos no válidos";
  }
}

export default function EducationToolsPage() {
  const load = useCallback(async () => {
    const bootstrap = await apiRequest<TenantBootstrap>("tenant/bootstrap");
    if (!bootstrap.enabledModules.includes("EDUCATION_STUDENTS")) {
      return { bootstrap, students: [] } satisfies EducationData;
    }
    const students = await apiRequest<PagedResult<ClientRecord>>("clients?page=1&pageSize=200");
    return { bootstrap, students: students.items } satisfies EducationData;
  }, []);
  const { data, error, isLoading } = useApiData(load);

  const columns: DataTableColumn<ClientRecord>[] = [
    { key: "student", header: "Alumno", cell: (student) => student.name },
    { key: "document", header: "Documento", cell: (student) => `${student.documentType.replaceAll("_", " ")} ${student.documentNumber ?? "—"}` },
    { key: "academic", header: "Datos académicos", cell: (student) => studentDetails(student.customFieldsJson) },
  ];

  if (isLoading && !data) return <p className="loading-inline" aria-live="polite">Cargando alumnos…</p>;
  if (error && !data) return <PanelMessage tone="error">{error.message}</PanelMessage>;
  if (!data) return null;
  if (!data.bootstrap.enabledModules.includes("EDUCATION_STUDENTS")) {
    return <PanelMessage tone="warning">La herramienta Educación no está habilitada para esta empresa.</PanelMessage>;
  }
  const bulkBillingEnabled = data.bootstrap.enabledModules.includes("EDUCATION_BULK_BILLING");

  return (
    <div className="page-stack">
      <PageHeader eyebrow="Educación" title="Alumnos y pensiones" description="Consulta los alumnos del directorio y prepara la facturación de pensiones." />
      {error && <PanelMessage tone="error">{error.message}</PanelMessage>}
      {data.bootstrap.defaults.defaultTaxAffectation !== "INAFECTO" && (
        <PanelMessage tone="warning">La afectación predeterminada actual es {data.bootstrap.defaults.defaultTaxAffectation}; verifica el tratamiento tributario de cada pensión antes de emitir.</PanelMessage>
      )}
      <PanelSection title="Directorio de alumnos" actions={<Link className="button button-secondary button-fit" href="/clientes">Gestionar alumnos</Link>}>
        <DataTableSticky rows={data.students} columns={columns} getRowKey={(student) => student.id} label="Alumnos" />
      </PanelSection>
      {bulkBillingEnabled && (
        <PanelSection title="Pensiones y emisión masiva" description="En el archivo CSV/XLSX, establece item.taxAffectation como INAFECTO para las pensiones que correspondan. Cada fila se valida antes de encolarse para SUNAT.">
          <PanelMessage>Tratamiento predeterminado del rubro: {data.bootstrap.defaults.defaultTaxAffectation}.</PanelMessage>
          <Link className="button button-primary button-fit" href="/comprobantes">Abrir importación por lote</Link>
        </PanelSection>
      )}
    </div>
  );
}
