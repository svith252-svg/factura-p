"use client";

import { useCallback, useState, type FormEvent } from "react";
import { apiRequest } from "@/core/api/httpClient";
import { useApiData } from "@/core/api/useApiData";
import type { DocumentSeriesRecord, PagedResult } from "@/core/api/contracts";
import { DataTableSticky, type DataTableColumn } from "@/components/table/DataTableSticky";
import { Field, PageHeader, PanelMessage, PanelSection } from "@/components/panel/PanelPrimitives";

export default function SeriesSettingsPage() {
  const load = useCallback(async () => {
    const result = await apiRequest<PagedResult<DocumentSeriesRecord>>("settings/document-series?page=1&pageSize=200");
    return result.items;
  }, []);
  const { data: series, error, isLoading, reload } = useApiData(load);
  const [documentType, setDocumentType] = useState("BOLETA");
  const [seriesCode, setSeriesCode] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [isElectronic, setIsElectronic] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "error" | "success" } | null>(null);

  async function createSeries(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest("settings/document-series", {
        method: "POST",
        body: JSON.stringify({ documentType, seriesCode: seriesCode.toUpperCase(), isDefault, isElectronic, isActive }),
      });
      setSeriesCode("");
      setNotice({ text: "Serie creada.", tone: "success" });
      reload();
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo crear la serie.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function toggleSeries(item: DocumentSeriesRecord) {
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`settings/document-series/${item.id}?expectedVersion=${item.version}`, {
        method: "PUT",
        body: JSON.stringify({
          documentType: item.documentType,
          seriesCode: item.seriesCode,
          isDefault: item.isDefault,
          isElectronic: item.isElectronic,
          isActive: !item.isActive,
        }),
      });
      setNotice({ text: item.isActive ? "Serie desactivada." : "Serie activada.", tone: "success" });
      reload();
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo actualizar la serie.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  const columns: DataTableColumn<DocumentSeriesRecord>[] = [
    { key: "type", header: "Tipo", cell: (item) => item.documentType.replaceAll("_", " ") },
    { key: "code", header: "Serie", cell: (item) => <strong>{item.seriesCode}</strong> },
    { key: "last", header: "Último correlativo", cell: (item) => item.lastCorrelative },
    { key: "default", header: "Predeterminada", cell: (item) => item.isDefault ? "Sí" : "No" },
    { key: "electronic", header: "Electrónica", cell: (item) => item.isElectronic ? "Sí" : "No" },
    { key: "active", header: "Estado", cell: (item) => item.isActive ? "Activa" : "Inactiva" },
    { key: "actions", header: "Acciones", cell: (item) => <button className="button button-small button-secondary" disabled={busy} onClick={() => void toggleSeries(item)} type="button">{item.isActive ? "Desactivar" : "Activar"}</button> },
  ];

  return (
    <div className="page-stack">
      <PageHeader eyebrow="Configuración de empresa" title="Series de comprobantes" description="Consulta correlativos y administra series. Las series con comprobantes emitidos no se eliminan." />
      {error && <PanelMessage tone="error">{error.message}</PanelMessage>}
      {notice && <PanelMessage tone={notice.tone}>{notice.text}</PanelMessage>}
      <PanelSection title="Nueva serie">
        <form className="panel-form" onSubmit={(event) => void createSeries(event)}>
          <div className="form-grid">
            <Field label="Tipo de comprobante">
              <select value={documentType} onChange={(event) => setDocumentType(event.target.value)}>
                {["BOLETA", "FACTURA", "NOTA_VENTA", "RECIBO_ADELANTO", "NOTA_CREDITO", "NOTA_DEBITO", "GUIA_REMISION"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
              </select>
            </Field>
            <Field label="Código de serie" hint="4 caracteres en mayúsculas o números, por ejemplo B001.">
              <input required pattern="[A-Z0-9]{4}" value={seriesCode} onChange={(event) => setSeriesCode(event.target.value.toUpperCase())} maxLength={4} />
            </Field>
            <label className="checkbox-field"><input type="checkbox" checked={isDefault} onChange={(event) => setIsDefault(event.target.checked)} />Serie predeterminada</label>
            <label className="checkbox-field"><input type="checkbox" checked={isElectronic} onChange={(event) => setIsElectronic(event.target.checked)} />Serie electrónica</label>
            <label className="checkbox-field"><input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} />Serie activa</label>
          </div>
          <button className="button button-primary button-fit" disabled={busy} type="submit">Crear serie</button>
        </form>
      </PanelSection>
      <PanelSection title="Series configuradas">
        {isLoading && !series ? <p className="loading-inline">Cargando series…</p> : series && (
          <DataTableSticky rows={series} columns={columns} getRowKey={(item) => item.id} label="Series de comprobantes" />
        )}
      </PanelSection>
    </div>
  );
}
