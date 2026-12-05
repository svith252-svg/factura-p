"use client";

import { useCallback } from "react";
import { apiRequest } from "@/core/api/httpClient";
import { useApiData } from "@/core/api/useApiData";
import type { ExpiringCertificateRecord } from "@/core/api/contracts";
import { DataTableSticky, type DataTableColumn } from "@/components/table/DataTableSticky";
import { PageHeader, PanelMessage, PanelSection, formatDate } from "@/components/panel/PanelPrimitives";

export default function ExpiringCertificatesPage() {
  const load = useCallback(() => apiRequest<ExpiringCertificateRecord[]>("admin/certificates/expiring"), []);
  const { data: certificates, error, isLoading } = useApiData(load);
  const columns: DataTableColumn<ExpiringCertificateRecord>[] = [
    { key: "company", header: "Empresa", cell: (item) => item.companyName },
    { key: "ruc", header: "RUC", cell: (item) => item.ruc },
    { key: "environment", header: "Entorno", cell: (item) => item.environment },
    { key: "expires", header: "Vence", cell: (item) => formatDate(item.expiresAtUtc) },
    { key: "days", header: "Días restantes", cell: (item) => item.daysRemaining < 0 ? `Vencido hace ${Math.abs(item.daysRemaining)} días` : item.daysRemaining },
  ];

  return (
    <div className="page-stack">
      <PageHeader eyebrow="Administración de plataforma" title="Certificados próximos a vencer" description="Certificados de empresas que vencen dentro de los próximos 30 días; el material criptográfico no se expone." />
      {error && <PanelMessage tone="error">{error.message}</PanelMessage>}
      <PanelSection title="Certificados">
        {isLoading && !certificates ? <p className="loading-inline">Consultando vencimientos…</p> : certificates && (
          certificates.length
            ? <DataTableSticky rows={certificates} columns={columns} getRowKey={(item) => item.companyId} label="Certificados próximos a vencer" />
            : <p className="empty-note">No hay certificados que venzan en los próximos 30 días.</p>
        )}
      </PanelSection>
    </div>
  );
}
