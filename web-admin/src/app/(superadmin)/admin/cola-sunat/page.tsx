"use client";

import { useCallback } from "react";
import { apiRequest } from "@/core/api/httpClient";
import { useApiData } from "@/core/api/useApiData";
import type { SunatQueueRecord } from "@/core/api/contracts";
import { DataTableSticky, type DataTableColumn } from "@/components/table/DataTableSticky";
import { PageHeader, PanelMessage, PanelSection, formatDate } from "@/components/panel/PanelPrimitives";

export default function SunatQueuePage() {
  const load = useCallback(() => apiRequest<SunatQueueRecord[]>("admin/sunat-queue"), []);
  const { data: queue, error, isLoading } = useApiData(load);
  const columns: DataTableColumn<SunatQueueRecord>[] = [
    { key: "company", header: "Empresa", cell: (item) => item.companyName },
    { key: "action", header: "Acción", cell: (item) => `${item.aggregateType} · ${item.action}` },
    { key: "aggregate", header: "Documento", cell: (item) => item.aggregateId },
    { key: "status", header: "Estado", cell: (item) => item.status },
    { key: "attempts", header: "Intentos", cell: (item) => `${item.attempts} / ${item.maxAttempts}` },
    { key: "next", header: "Próximo intento", cell: (item) => formatDate(item.nextAttemptAtUtc) },
    { key: "error", header: "Último error", cell: (item) => item.lastErrorMessage ?? item.lastErrorCode ?? "—" },
  ];

  return (
    <div className="page-stack">
      <PageHeader eyebrow="Administración de plataforma" title="Cola fiscal SUNAT" description="Mensajes recientes del outbox fiscal, con intentos y último error registrado." />
      {error && <PanelMessage tone="error">{error.message}</PanelMessage>}
      <PanelSection title="Mensajes recientes">
        {isLoading && !queue ? <p className="loading-inline">Cargando cola fiscal…</p> : queue && (
          <DataTableSticky rows={queue} columns={columns} getRowKey={(item) => item.messageId} label="Cola fiscal SUNAT" />
        )}
      </PanelSection>
    </div>
  );
}
