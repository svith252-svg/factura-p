"use client";

import { useCallback, useState, type FormEvent } from "react";
import { apiRequest, apiRequestFile } from "@/core/api/httpClient";
import { useApiData } from "@/core/api/useApiData";
import type { BatchImportResult, PagedResult, ReceiptRecord } from "@/core/api/contracts";
import { DataTableSticky, type DataTableColumn } from "@/components/table/DataTableSticky";
import { Field, PageHeader, PanelMessage, PanelSection, formatDate, formatMinor } from "@/components/panel/PanelPrimitives";
import { SunatStatusBadge } from "@/components/panel/SunatStatusBadge";
import { highlightInline, useInlineTableFilter } from "@/core/search/useInlineTableFilter";

type ReceiptAction = { kind: "credit" | "void"; receipt: ReceiptRecord } | null;

export default function ReceiptsPage() {
  const load = useCallback(async () => {
    const result = await apiRequest<PagedResult<ReceiptRecord>>("receipts?page=1&pageSize=200");
    return result.items;
  }, []);
  const { data: receipts, error, isLoading, reload } = useApiData(load);
  const [action, setAction] = useState<ReceiptAction>(null);
  const [search, setSearch] = useState("");
  const [reasonCode, setReasonCode] = useState("");
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState<{ text: string; tone: "error" | "success" | "warning" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importResult, setImportResult] = useState<BatchImportResult | null>(null);
  const getSearchText = useCallback((receipt: ReceiptRecord) =>
    `${receipt.fullNumber ?? receipt.localReceiptCode} ${receipt.clientName} ${receipt.clientDocumentNumber ?? ""} ${receipt.documentType}`, []);
  const { filteredRows } = useInlineTableFilter(receipts ?? [], getSearchText);
  const visibleRows = search.trim()
    ? filteredRows.filter((receipt) => getSearchText(receipt).toLocaleLowerCase("es").includes(search.toLocaleLowerCase("es")))
    : filteredRows;

  async function download(receipt: ReceiptRecord, type: "xml" | "cdr") {
    setBusy(true);
    setNotice(null);
    try {
      const file = await apiRequestFile(`receipts/${receipt.id}/files/${type}`);
      const url = URL.createObjectURL(file.blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = file.fileName;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo descargar el archivo.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function openPrintable(receipt: ReceiptRecord) {
    setBusy(true);
    setNotice(null);
    try {
      const result = await apiRequest<{ shareUrl: string }>(`receipts/${receipt.id}/deliver`, {
        method: "POST",
        body: JSON.stringify({ channel: "WHATSAPP" }),
      });
      setShareUrl(result.shareUrl);
      window.open(result.shareUrl, "_blank", "noopener,noreferrer");
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo abrir la vista imprimible.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function retry(receipt: ReceiptRecord) {
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`receipts/${receipt.id}/retry-sunat`, { method: "POST" });
      setNotice({ text: "Reintento fiscal encolado.", tone: "success" });
      reload();
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo reintentar el envío.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function submitAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action) return;
    setBusy(true);
    setNotice(null);
    try {
      if (action.kind === "credit") {
        await apiRequest(`receipts/${action.receipt.id}/credit-note`, {
          method: "POST",
          headers: { "Idempotency-Key": crypto.randomUUID() },
          body: JSON.stringify({
            documentSeriesId: null,
            creditNoteReasonCode: reasonCode.trim(),
            creditNoteReasonDescription: reason.trim(),
            refundCashNow: false,
            refundAccountId: null,
            refundCashSessionId: null,
            partialAmountMinor: null,
          }),
        });
      } else {
        await apiRequest(`receipts/${action.receipt.id}/void`, {
          method: "POST",
          body: JSON.stringify({ voidReason: reason.trim() }),
        });
      }
      setNotice({ text: action.kind === "credit" ? "Nota de crédito emitida." : "Comprobante anulado.", tone: "success" });
      setAction(null);
      setReason("");
      setReasonCode("");
      reload();
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo completar la operación.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function submitImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!importFile) {
      setNotice({ text: "Selecciona un archivo CSV o XLSX.", tone: "error" });
      return;
    }

    setBusy(true);
    setNotice(null);
    try {
      const body = new FormData();
      body.append("file", importFile);
      const result = await apiRequest<BatchImportResult>("receipts/batch-import", { method: "POST", body });
      setImportResult(result);
      setNotice({
        text: `${result.enqueuedRows} fila(s) encolada(s) para SUNAT; ${result.failedRows} fila(s) requieren corrección.`,
        tone: result.failedRows > 0 ? "warning" : "success",
      });
      reload();
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo importar el archivo.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  const columns: DataTableColumn<ReceiptRecord>[] = [
    { key: "number", header: "Comprobante", cell: (receipt) => <><strong>{highlightInline(receipt.fullNumber ?? receipt.localReceiptCode, search)}</strong><small className="table-subtext">{receipt.documentType.replaceAll("_", " ")}</small></> },
    { key: "client", header: "Cliente", cell: (receipt) => highlightInline(receipt.clientName, search) },
    { key: "issued", header: "Emisión", cell: (receipt) => formatDate(receipt.issuedAtUtc) },
    { key: "total", header: "Total", cell: (receipt) => formatMinor(receipt.totalAmountMinor, receipt.currencyIso) },
    { key: "sunat", header: "SUNAT", cell: (receipt) => <SunatStatusBadge status={receipt.taxStatus} message={receipt.sunatHumanMessage} /> },
    {
      key: "actions",
      header: "Acciones",
      cell: (receipt) => (
        <div className="table-actions">
          <button className="button button-small button-secondary" disabled={busy} onClick={() => void openPrintable(receipt)} type="button">PDF / imprimir</button>
          {receipt.xmlUrl && <button className="button button-small button-secondary" disabled={busy} onClick={() => void download(receipt, "xml")} type="button">XML</button>}
          {receipt.cdrUrl && <button className="button button-small button-secondary" disabled={busy} onClick={() => void download(receipt, "cdr")} type="button">CDR</button>}
          {!["ACEPTADO_FISCAL", "ENVIANDO"].includes(receipt.taxStatus) && (
            <button className="button button-small button-secondary" disabled={busy} onClick={() => void retry(receipt)} type="button">Reintentar SUNAT</button>
          )}
          {receipt.status === "EMITIDO" && ["BOLETA", "FACTURA"].includes(receipt.documentType) && (
            <button className="button button-small button-secondary" disabled={busy} onClick={() => { setReason(""); setAction({ kind: "credit", receipt }); }} type="button">Nota de crédito</button>
          )}
          {receipt.status === "EMITIDO" && !["BOLETA", "FACTURA", "NOTA_CREDITO"].includes(receipt.documentType) && (
            <button className="button button-small button-secondary" disabled={busy} onClick={() => { setReason(""); setAction({ kind: "void", receipt }); }} type="button">Baja</button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="page-stack">
      <PageHeader eyebrow="Operación diaria" title="Comprobantes" description="Consulta estados fiscales, descarga archivos y gestiona acciones permitidas." />
      {error && <PanelMessage tone="error">{error.message}</PanelMessage>}
      {notice && <PanelMessage tone={notice.tone}>{notice.text}</PanelMessage>}
      {shareUrl && <PanelMessage tone="success">Vista imprimible: <a href={shareUrl} rel="noreferrer" target="_blank">abrir enlace temporal</a> y elegir “Imprimir o guardar como PDF”.</PanelMessage>}
      <PanelSection
        title="Registro de comprobantes"
        actions={<button className="button button-primary button-fit" onClick={() => { setImportFile(null); setImportResult(null); setImportOpen(true); }} type="button">Importar CSV / Excel</button>}
      >
        <label className="inline-search">
          <span>Buscar por número, tipo, cliente o documento</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        {isLoading && !receipts ? <p className="loading-inline">Cargando comprobantes…</p> : receipts && (
          <DataTableSticky rows={visibleRows} columns={columns} getRowKey={(receipt) => receipt.id} label="Comprobantes de la empresa" />
        )}
      </PanelSection>
      {action && (
        <div className="dialog-backdrop">
          <section aria-labelledby="receipt-action-title" aria-modal="true" className="dialog-card" role="dialog">
            <h2 id="receipt-action-title">{action.kind === "credit" ? "Emitir nota de crédito" : "Dar de baja comprobante"}</h2>
            <p className="muted-text">{action.receipt.fullNumber ?? action.receipt.localReceiptCode}</p>
            <form className="panel-form" onSubmit={(event) => void submitAction(event)}>
              {action.kind === "credit" && (
                <Field label="Código de motivo SUNAT">
                  <input required value={reasonCode} onChange={(event) => setReasonCode(event.target.value)} maxLength={20} />
                </Field>
              )}
              <Field label={action.kind === "credit" ? "Descripción del motivo" : "Motivo de baja"}>
                <textarea required minLength={5} value={reason} onChange={(event) => setReason(event.target.value)} rows={3} maxLength={500} />
              </Field>
              <div className="form-actions">
                <button className="button button-primary button-fit" disabled={busy} type="submit">{busy ? "Procesando…" : "Confirmar"}</button>
                <button className="button button-secondary" disabled={busy} onClick={() => setAction(null)} type="button">Cancelar</button>
              </div>
            </form>
          </section>
        </div>
      )}
      {importOpen && (
        <div className="dialog-backdrop">
          <section aria-labelledby="receipt-import-title" aria-modal="true" className="dialog-card" role="dialog">
            <h2 id="receipt-import-title">Importación masiva</h2>
            <p className="muted-text">Cada fila se valida por separado. Las filas válidas crean comprobantes y los dejan en la cola SUNAT.</p>
            <form className="panel-form" onSubmit={(event) => void submitImport(event)}>
              <Field label="Archivo CSV o XLSX" hint="Máximo 10 MB y 500 filas de datos. Se procesa la primera hoja del XLSX.">
                <input accept=".csv,.xlsx" onChange={(event) => setImportFile(event.target.files?.[0] ?? null)} required type="file" />
              </Field>
              <p className="muted-text">
                Encabezados requeridos: <code>documentType, client.documentType, client.documentNumber, client.name, item.description, item.unitCode, item.quantity, item.unitPrice, item.taxAffectation, payment.condition</code>.
                También se aceptan <code>series</code>, <code>currency</code>, <code>payment.method</code>, <code>payment.paidAmount</code> y <code>payment.dueDateUtc</code>.
              </p>
              <div className="form-actions">
                <button className="button button-primary button-fit" disabled={busy || !importFile} type="submit">{busy ? "Importando…" : "Validar e importar"}</button>
                <button className="button button-secondary" disabled={busy} onClick={() => setImportOpen(false)} type="button">Cerrar</button>
              </div>
            </form>
            {importResult && (
              <div className="page-stack">
                <p className="muted-text">Filas: {importResult.totalRows} · Encoladas: {importResult.enqueuedRows} · Rechazadas: {importResult.failedRows}</p>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead><tr><th>Fila</th><th>Estado</th><th>Comprobante</th><th>Detalle</th></tr></thead>
                    <tbody>
                      {importResult.rows.map((row) => (
                        <tr key={`${row.rowNumber}-${row.receiptId ?? row.status}`}>
                          <td>{row.rowNumber}</td>
                          <td>{row.status === "QUEUED" ? "Encolada" : "Rechazada"}</td>
                          <td>{row.receiptNumber ?? "—"}</td>
                          <td>{row.error ?? "Envío fiscal asíncrono pendiente."}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
