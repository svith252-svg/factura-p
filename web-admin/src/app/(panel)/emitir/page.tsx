"use client";

import { useCallback, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { ApiError, apiRequest, apiRequestFile, publicRequest } from "@/core/api/httpClient";
import { useApiData } from "@/core/api/useApiData";
import type {
  ClientRecord,
  FinancialAccountRecord,
  PagedResult,
  ReceiptRecord,
  TenantBootstrap,
} from "@/core/api/contracts";
import { Field, PageHeader, PanelMessage, PanelSection, formatMinor } from "@/components/panel/PanelPrimitives";

interface EmitData {
  clients: ClientRecord[];
  accounts: FinancialAccountRecord[];
  bootstrap: TenantBootstrap;
}

interface ReceiptLine {
  description: string;
  quantity: string;
  unitPrice: string;
  unit: string;
  taxAffectation: "GRAVADO" | "EXONERADO" | "INAFECTO";
}

const blankLine: ReceiptLine = {
  description: "",
  quantity: "1",
  unitPrice: "",
  unit: "NIU",
  taxAffectation: "GRAVADO",
};

interface ClientFormValues {
  documentType: string;
  documentNumber: string;
  name: string;
  phone: string;
  email: string;
  address: string;
}

function subscribeToLocation(callback: () => void) {
  window.addEventListener("popstate", callback);
  return () => window.removeEventListener("popstate", callback);
}

function getLocationSearch(): string {
  return window.location.search;
}

function getServerLocationSearch(): string {
  return "";
}

function toMinor(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
}

export default function EmitPage() {
  const search = useSyncExternalStore(subscribeToLocation, getLocationSearch, getServerLocationSearch);
  const routeParameters = useMemo(() => new URLSearchParams(search), [search]);
  const routeClientId = routeParameters.get("clientId");
  const load = useCallback(async () => {
    const [clients, accounts, bootstrap] = await Promise.all([
      apiRequest<PagedResult<ClientRecord>>("clients?page=1&pageSize=200"),
      apiRequest<FinancialAccountRecord[]>("cashflow/accounts"),
      apiRequest<TenantBootstrap>("tenant/bootstrap"),
    ]);
    return { clients: clients.items, accounts: accounts.filter((account) => account.isActive), bootstrap } satisfies EmitData;
  }, []);
  const { data, error, isLoading } = useApiData(load);

  const [clientId, setClientId] = useState("");
  const [createdClient, setCreatedClient] = useState<ClientRecord | null>(null);
  const [receiptType, setReceiptType] = useState<"BOLETA" | "FACTURA">("BOLETA");
  const [receiptTypeChanged, setReceiptTypeChanged] = useState(false);
  const [routeClientDismissed, setRouteClientDismissed] = useState(false);
  const [clientForm, setClientForm] = useState<Partial<ClientFormValues>>({});
  const [saveClient, setSaveClient] = useState(true);
  const [lines, setLines] = useState<ReceiptLine[]>([{ ...blankLine }]);
  const [paymentCondition, setPaymentCondition] = useState<"CONTADO" | "CREDITO">("CONTADO");
  const [accountId, setAccountId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("EFECTIVO");
  const [dueDate, setDueDate] = useState("");
  const [lookupMessage, setLookupMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: "error" | "success" | "warning" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptRecord | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);
  const idempotencyPayloadRef = useRef<string | null>(null);

  const selectedClient = useMemo(
    () => data?.clients.find((client) => client.id === clientId)
      ?? (createdClient?.id === clientId ? createdClient : null)
      ?? (!clientId && !routeClientDismissed && routeClientId
        ? data?.clients.find((client) => client.id === routeClientId) ?? null
        : null),
    [clientId, createdClient, data?.clients, routeClientDismissed, routeClientId],
  );
  const clientFields: ClientFormValues = {
    documentType: clientForm.documentType ?? selectedClient?.documentType ?? "DNI",
    documentNumber: clientForm.documentNumber ?? selectedClient?.documentNumber ?? "",
    name: clientForm.name ?? selectedClient?.name ?? "",
    phone: clientForm.phone ?? selectedClient?.phone ?? "",
    email: clientForm.email ?? selectedClient?.email ?? "",
    address: clientForm.address ?? selectedClient?.address ?? "",
  };
  const activeReceiptType = !receiptTypeChanged &&
      routeParameters.get("receiptType") === "FACTURA" &&
      clientFields.documentType === "RUC"
    ? "FACTURA"
    : receiptType;
  const selectedAccount = data?.accounts.find((account) => account.id === accountId);
  const currencyIso = data?.bootstrap.defaults.currencyIso ?? "PEN";
  const taxRateBps = data?.bootstrap.defaults.taxRateBps ?? 0;
  const taxMode = data?.bootstrap.defaults.taxMode ?? "IMPUESTO_ANADIDO";

  const totalMinor = useMemo(() => {
    const subtotal = lines.reduce(
      (sum, line) => sum + Math.round((Number(line.quantity) || 0) * toMinor(line.unitPrice)),
      0,
    );
    const taxable = lines.reduce(
      (sum, line) =>
        line.taxAffectation === "GRAVADO"
          ? sum + Math.round((Number(line.quantity) || 0) * toMinor(line.unitPrice))
          : sum,
      0,
    );
    if (taxMode === "SIN_IMPUESTO") return subtotal;
    if (taxMode === "IMPUESTO_INCLUIDO") return subtotal;
    return subtotal + Math.round((taxable * taxRateBps) / 10000);
  }, [lines, taxMode, taxRateBps]);

  function chooseClient(value: string) {
    setClientId(value);
    setRouteClientDismissed(true);
    setLookupMessage(null);
    const client = data?.clients.find((item) => item.id === value);
    setClientForm(client ? {
      documentType: client.documentType,
      documentNumber: client.documentNumber ?? "",
      name: client.name,
      phone: client.phone ?? "",
      email: client.email ?? "",
      address: client.address ?? "",
    } : {});
  }

  function updateClientField<K extends keyof ClientFormValues>(key: K, value: ClientFormValues[K]) {
    setClientForm((current) => ({ ...current, [key]: value }));
  }

  async function lookupDocument() {
    setLookupMessage(null);
    if (clientFields.documentType === "SIN_DOCUMENTO") {
      setLookupMessage("Ingresa el nombre manualmente cuando el cliente no tenga documento.");
      return;
    }
    if (clientFields.documentType === "DNI") {
      try {
        const result = await apiRequest<{ dni: string; name: string }>(
          `onboarding/lookup-dni/${encodeURIComponent(clientFields.documentNumber)}`,
          { method: "POST" },
        );
        updateClientField("name", result.name);
        setLookupMessage("Nombre consultado. Puedes corregirlo antes de emitir.");
      } catch (cause) {
        setLookupMessage(
          cause instanceof Error
            ? `${cause.message} El nombre se puede ingresar manualmente.`
            : "No se pudo consultar el DNI. Ingresa el nombre manualmente.",
        );
      }
      return;
    }
    if (clientFields.documentType === "RUC") {
      try {
        const result = await publicRequest<{ legalName: string; address: string | null }>(
          `onboarding/lookup-ruc/${encodeURIComponent(clientFields.documentNumber)}`,
          { method: "POST" },
        );
        updateClientField("name", result.legalName);
        updateClientField("address", result.address ?? "");
        setLookupMessage("Razón social consultada. Puedes corregirla antes de emitir.");
      } catch (cause) {
        setLookupMessage(
          cause instanceof Error
            ? `${cause.message} Los datos se pueden ingresar manualmente.`
            : "No se pudo consultar el RUC. Ingresa los datos manualmente.",
        );
      }
      return;
    }
    setLookupMessage("Este tipo de documento no tiene consulta automática. Ingresa el nombre manualmente.");
  }

  async function emitReceipt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data) return;
    setBusy(true);
    setNotice(null);
    setReceipt(null);
    setShareUrl(null);
    try {
      if (paymentCondition === "CONTADO" && !selectedAccount) {
        throw new Error("Selecciona una cuenta para registrar el cobro.");
      }
      if (paymentCondition === "CREDITO" && !dueDate) {
        throw new Error("Selecciona la fecha de vencimiento del crédito.");
      }
      if (activeReceiptType === "FACTURA" && clientFields.documentType !== "RUC") {
        throw new Error("Para emitir una factura, el cliente debe tener RUC.");
      }

      let savedClientId = selectedClient?.id ?? null;
      if (!savedClientId && saveClient && clientFields.documentType !== "SIN_DOCUMENTO" && clientFields.documentNumber && clientFields.name) {
        const saved = await apiRequest<ClientRecord>("clients", {
          method: "POST",
          body: JSON.stringify({
            documentType: clientFields.documentType,
            documentNumber: clientFields.documentNumber,
            name: clientFields.name,
            phone: clientFields.phone || null,
            email: clientFields.email || null,
            address: clientFields.address || null,
            notes: null,
            customFieldsJson: null,
          }),
        });
        savedClientId = saved.id;
        setCreatedClient(saved);
        setClientId(saved.id);
      }

      let cashSessionId: string | null = null;
      if (paymentCondition === "CONTADO" && selectedAccount?.requiresCashSession) {
        const activeSession = await apiRequest<{ id: string } | null>(
          `cashflow/sessions/active?financialAccountId=${encodeURIComponent(selectedAccount.id)}`,
        );
        if (!activeSession) {
          throw new Error("La cuenta requiere una sesión de caja abierta antes de registrar el cobro.");
        }
        cashSessionId = activeSession.id;
      }

      const request = {
        documentSeriesId: null,
        documentType: activeReceiptType,
        localReceiptCode: null,
        quoteId: null,
        clientId: savedClientId,
        clientDocumentType: clientFields.documentType,
        clientDocumentNumber: clientFields.documentNumber || null,
        clientName: clientFields.name.trim(),
        clientAddress: clientFields.address || null,
        issuedAtUtc: null,
        dueDateUtc: paymentCondition === "CREDITO" ? new Date(`${dueDate}T12:00:00Z`).toISOString() : null,
        currencyIso,
        taxMode,
        taxRateBps,
        paymentCondition,
        allowOverInvoicingWithReason: false,
        overInvoicingReason: null,
        isDemo: false,
        items: lines.map((line) => ({
          productId: null,
          quoteItemId: null,
          description: line.description.trim(),
          unit: line.unit.trim() || "NIU",
          quantity: Number(line.quantity),
          unitPriceMinor: toMinor(line.unitPrice),
          discountType: "NONE",
          discountBps: 0,
          discountFixedMinor: 0,
          taxAffectation: line.taxAffectation,
        })),
        payments:
          paymentCondition === "CONTADO"
            ? [{
                financialAccountId: selectedAccount!.id,
                cashSessionId,
                paymentMethod,
                amountMinor: totalMinor,
                tenderedAmountMinor: totalMinor,
                referenceNumber: null,
              }]
            : [],
      };
      const requestBody = JSON.stringify(request);
      if (idempotencyKeyRef.current && idempotencyPayloadRef.current !== requestBody) {
        throw new Error("La solicitud anterior puede haberse procesado. Reintenta sin cambiar los datos para confirmar su resultado.");
      }
      idempotencyKeyRef.current ??= crypto.randomUUID();
      idempotencyPayloadRef.current ??= requestBody;
      const created = await apiRequest<ReceiptRecord>("receipts/emit", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKeyRef.current },
        body: requestBody,
      });
      idempotencyKeyRef.current = null;
      idempotencyPayloadRef.current = null;
      setReceipt(created);
      setNotice({ text: `Comprobante ${created.fullNumber ?? created.localReceiptCode} emitido.`, tone: "success" });
    } catch (cause) {
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500) {
        idempotencyKeyRef.current = null;
        idempotencyPayloadRef.current = null;
      }
      setNotice({
        text: cause instanceof Error ? cause.message : "No se pudo emitir el comprobante.",
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function deliver(channel: "WHATSAPP" | "EMAIL") {
    if (!receipt) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await apiRequest<{ shareUrl: string; whatsappUrl: string | null }>(
        `receipts/${receipt.id}/deliver`,
        { method: "POST", body: JSON.stringify({ channel }) },
      );
      setShareUrl(result.shareUrl);
      if (result.whatsappUrl) window.open(result.whatsappUrl, "_blank", "noopener,noreferrer");
      setNotice({
        text: channel === "EMAIL" ? "Comprobante enviado por correo." : "Enlace de comprobante creado para WhatsApp.",
        tone: "success",
      });
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo entregar el comprobante.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function downloadFile(type: "xml" | "cdr") {
    if (!receipt) return;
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

  if (isLoading && !data) return <p className="loading-inline">Cargando datos para emisión…</p>;

  return (
    <div className="page-stack">
      <PageHeader eyebrow="Comprobantes" title="Emitir y cobrar" description="Completa cliente, detalle y forma de pago. La emisión registra el comprobante y, si corresponde, lo envía a la cola fiscal." />
      {error && <PanelMessage tone="error">{error.message}</PanelMessage>}
      {notice && <PanelMessage tone={notice.tone}>{notice.text}</PanelMessage>}
      {data && (
        <form className="page-stack" onSubmit={(event) => void emitReceipt(event)}>
          <PanelSection title="1. Cliente" description="Puedes consultar DNI/RUC si hay proveedor configurado; el ingreso manual siempre está disponible.">
            <div className="form-grid">
              <Field label="Cliente guardado">
                <select value={clientId || (!routeClientDismissed ? routeClientId ?? "" : "")} onChange={(event) => chooseClient(event.target.value)}>
                  <option value="">Ingresar datos manualmente</option>
                  {data.clients.map((client) => <option key={client.id} value={client.id}>{client.name} · {client.documentNumber ?? "sin documento"}</option>)}
                  {createdClient && !data.clients.some((client) => client.id === createdClient.id) && (
                    <option value={createdClient.id}>{createdClient.name} · {createdClient.documentNumber ?? "sin documento"}</option>
                  )}
                </select>
              </Field>
              <Field label="Tipo de documento">
                <select value={clientFields.documentType} onChange={(event) => { updateClientField("documentType", event.target.value); setClientId(""); setRouteClientDismissed(true); }}>
                  {["DNI", "RUC", "SIN_DOCUMENTO", "CARNET_EXTRANJERIA", "PASAPORTE"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
                </select>
              </Field>
              <Field label="Número de documento">
                <div className="inline-field">
                  <input value={clientFields.documentNumber} onChange={(event) => updateClientField("documentNumber", event.target.value)} maxLength={20} />
                  <button className="button button-secondary" disabled={!clientFields.documentNumber || busy} onClick={() => void lookupDocument()} type="button">Consultar</button>
                </div>
              </Field>
              <Field label="Nombre / razón social">
                <input required value={clientFields.name} onChange={(event) => updateClientField("name", event.target.value)} maxLength={200} />
              </Field>
              <Field label="Celular"><input inputMode="tel" value={clientFields.phone} onChange={(event) => updateClientField("phone", event.target.value)} maxLength={30} /></Field>
              <Field label="Correo"><input type="email" value={clientFields.email} onChange={(event) => updateClientField("email", event.target.value)} maxLength={150} /></Field>
              <Field label="Dirección"><input value={clientFields.address} onChange={(event) => updateClientField("address", event.target.value)} maxLength={300} /></Field>
            </div>
            {!selectedClient && clientFields.documentType !== "SIN_DOCUMENTO" && (
              <label className="checkbox-field">
                <input type="checkbox" checked={saveClient} onChange={(event) => setSaveClient(event.target.checked)} />
                Guardar cliente en el directorio para futuras ventas y entrega por correo/WhatsApp
              </label>
            )}
            {lookupMessage && <p className="field-hint" role="status">{lookupMessage}</p>}
          </PanelSection>

          <PanelSection
            title="2. Detalle"
            description="Importes en la moneda configurada para la empresa."
            actions={<button className="button button-secondary" onClick={() => setLines([...lines, { ...blankLine }])} type="button">Agregar línea</button>}
          >
            <div className="form-grid">
              <Field label="Tipo de comprobante">
                <select value={activeReceiptType} onChange={(event) => { setReceiptType(event.target.value as "BOLETA" | "FACTURA"); setReceiptTypeChanged(true); }}>
                  <option value="BOLETA">Boleta</option>
                  <option value="FACTURA">Factura</option>
                </select>
              </Field>
            </div>
            <div className="receipt-lines">
              {lines.map((line, index) => (
                <div className="receipt-line form-grid" key={index}>
                  <Field label="Descripción"><input required value={line.description} onChange={(event) => setLines(lines.map((item, row) => row === index ? { ...item, description: event.target.value } : item))} maxLength={300} /></Field>
                  <Field label="Unidad"><input required value={line.unit} onChange={(event) => setLines(lines.map((item, row) => row === index ? { ...item, unit: event.target.value } : item))} maxLength={20} /></Field>
                  <Field label="Cantidad"><input type="number" min="0.0001" step="0.0001" required value={line.quantity} onChange={(event) => setLines(lines.map((item, row) => row === index ? { ...item, quantity: event.target.value } : item))} /></Field>
                  <Field label="Precio unitario"><input type="number" min="0.01" step="0.01" required value={line.unitPrice} onChange={(event) => setLines(lines.map((item, row) => row === index ? { ...item, unitPrice: event.target.value } : item))} /></Field>
                  <Field label="Afectación">
                    <select value={line.taxAffectation} onChange={(event) => setLines(lines.map((item, row) => row === index ? { ...item, taxAffectation: event.target.value as ReceiptLine["taxAffectation"] } : item))}>
                      {["GRAVADO", "EXONERADO", "INAFECTO"].map((item) => <option key={item} value={item}>{item}</option>)}
                    </select>
                  </Field>
                  {lines.length > 1 && <button className="button button-small button-secondary" onClick={() => setLines(lines.filter((_, row) => row !== index))} type="button">Quitar</button>}
                </div>
              ))}
            </div>
            <p className="receipt-total-preview">Total estimado <strong>{formatMinor(totalMinor, currencyIso)}</strong></p>
          </PanelSection>

          <PanelSection title="3. Forma de pago">
            <div className="form-grid">
              <Field label="Condición">
                <select value={paymentCondition} onChange={(event) => setPaymentCondition(event.target.value as "CONTADO" | "CREDITO")}>
                  <option value="CONTADO">Contado</option><option value="CREDITO">Crédito</option>
                </select>
              </Field>
              {paymentCondition === "CONTADO" ? (
                <>
                  <Field label="Cuenta de ingreso">
                    <select required value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                      <option value="">Seleccionar cuenta</option>
                      {data.accounts.filter((account) => account.currencyIso === currencyIso).map((account) => <option key={account.id} value={account.id}>{account.name} · {account.currencyIso}</option>)}
                    </select>
                  </Field>
                  <Field label="Medio de pago">
                    <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
                      {["EFECTIVO", "TRANSFERENCIA", "YAPE_PLIN", "TARJETA", "DEPOSITO", "OTRO"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
                    </select>
                  </Field>
                </>
              ) : (
                <Field label="Fecha de vencimiento">
                  <input type="date" required min={new Date().toISOString().slice(0, 10)} value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
                </Field>
              )}
            </div>
          </PanelSection>

          <div className="form-actions">
            <button className="button button-primary button-fit" disabled={busy || !clientFields.name.trim() || totalMinor <= 0} type="submit">
              {busy ? "Procesando…" : `Emitir ${formatMinor(totalMinor, currencyIso)}`}
            </button>
          </div>
        </form>
      )}
      {receipt && (
        <PanelSection title="Entrega del comprobante" description="El enlace temporal permite imprimir o guardar una copia PDF desde el navegador.">
          <div className="form-actions">
            <button className="button button-secondary" disabled={busy} onClick={() => void deliver("WHATSAPP")} type="button">Preparar WhatsApp</button>
            <button className="button button-secondary" disabled={busy} onClick={() => void deliver("EMAIL")} type="button">Enviar correo</button>
            <button className="button button-secondary" disabled={busy} onClick={() => void downloadFile("xml")} type="button">Descargar XML</button>
          </div>
          {receipt.taxStatus !== "NO_APLICA" && (
            <button className="button button-secondary" disabled={busy} onClick={() => void downloadFile("cdr")} type="button">Descargar CDR</button>
          )}
          {shareUrl && <p><a className="text-link" href={shareUrl} rel="noreferrer" target="_blank">Abrir vista imprimible / guardar como PDF</a></p>}
        </PanelSection>
      )}
    </div>
  );
}
