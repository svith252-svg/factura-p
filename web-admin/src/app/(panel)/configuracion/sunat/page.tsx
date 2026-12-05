"use client";

import { useCallback, useState, type FormEvent } from "react";
import { apiRequest } from "@/core/api/httpClient";
import { useApiData } from "@/core/api/useApiData";
import type { FiscalConfigRecord } from "@/core/api/contracts";
import { Field, PageHeader, PanelMessage, PanelSection, formatDate } from "@/components/panel/PanelPrimitives";

export default function SunatSettingsPage() {
  const load = useCallback(() => apiRequest<FiscalConfigRecord>("fiscal/config"), []);
  const { data: config, error, isLoading, reload } = useApiData(load);
  const [solUser, setSolUser] = useState("");
  const [solPassword, setSolPassword] = useState("");
  const [environment, setEnvironment] = useState<"BETA" | "PRODUCCION">("BETA");
  const [providerType, setProviderType] = useState("SUNAT_DIRECT");
  const [ubigeo, setUbigeo] = useState("");
  const [certificatePassword, setCertificatePassword] = useState("");
  const [certificate, setCertificate] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "error" | "success" | "warning" } | null>(null);

  async function saveConfig(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const updated = await apiRequest<FiscalConfigRecord>("fiscal/config", {
        method: "PUT",
        body: JSON.stringify({ solUser, solPassword, environment, providerType, ubigeo: ubigeo || null }),
      });
      setSolPassword("");
      setEnvironment(updated.environment);
      setProviderType(updated.providerType);
      setUbigeo(updated.ubigeo ?? "");
      setNotice({ text: "Configuración fiscal guardada; las credenciales se mantienen protegidas.", tone: "success" });
      reload();
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo guardar la configuración fiscal.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function uploadCertificate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!certificate) return;
    setBusy(true);
    setNotice(null);
    try {
      const form = new FormData();
      form.append("file", certificate);
      form.append("password", certificatePassword);
      await apiRequest("fiscal/certificate", { method: "POST", body: form });
      setCertificate(null);
      setCertificatePassword("");
      setNotice({ text: "Certificado validado y almacenado de forma protegida.", tone: "success" });
      reload();
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo cargar el certificado.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function testConnection() {
    setBusy(true);
    setNotice(null);
    try {
      const result = await apiRequest<{ isSuccess: boolean; humanMessage: string; testedAtUtc: string }>(
        "fiscal/test-connection",
        { method: "POST" },
      );
      setNotice({
        text: `${result.humanMessage} (${formatDate(result.testedAtUtc)})`,
        tone: result.isSuccess ? "success" : "warning",
      });
      reload();
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo probar la conexión.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-stack">
      <PageHeader eyebrow="Configuración de empresa" title="SUNAT y certificado" description="Configura el entorno fiscal, las credenciales SOL y el certificado de la empresa activa." />
      {error && <PanelMessage tone="error">{error.message}</PanelMessage>}
      {notice && <PanelMessage tone={notice.tone}>{notice.text}</PanelMessage>}
      {isLoading && !config && <p className="loading-inline">Cargando configuración…</p>}
      {config && (
        <>
          <div className="metric-grid">
            <article className="metric-card"><p>RUC emisor</p><strong>{config.ruc}</strong><small>{config.environment === "BETA" ? "Ambiente Beta" : "Producción"}</small></article>
            <article className="metric-card"><p>Credenciales</p><strong>{config.hasSolUser && config.hasSolPassword ? "Configuradas" : "Pendientes"}</strong><small>No se muestran secretos almacenados</small></article>
            <article className="metric-card"><p>Certificado</p><strong>{config.hasCertificate ? "Cargado" : "Pendiente"}</strong><small>{config.certificateExpiresAtUtc ? `Vence ${formatDate(config.certificateExpiresAtUtc)}` : config.certificateSubject ?? "Sin certificado"}</small></article>
          </div>
          <PanelSection title="Datos de conexión fiscal">
            <form className="panel-form" onSubmit={(event) => void saveConfig(event)}>
              <div className="form-grid">
                <Field label="Usuario SOL">
                  <input required value={solUser} onChange={(event) => setSolUser(event.target.value)} autoComplete="off" maxLength={100} />
                </Field>
                <Field label="Clave SOL" hint="Se guarda cifrada; no se vuelve a mostrar.">
                  <input required type="password" value={solPassword} onChange={(event) => setSolPassword(event.target.value)} autoComplete="new-password" maxLength={200} />
                </Field>
                <Field label="Entorno SUNAT">
                  <select value={environment} onChange={(event) => setEnvironment(event.target.value as "BETA" | "PRODUCCION")}>
                    <option value="BETA">Beta</option><option value="PRODUCCION">Producción</option>
                  </select>
                </Field>
                <Field label="Proveedor fiscal">
                  <input required value={providerType} onChange={(event) => setProviderType(event.target.value)} maxLength={50} />
                </Field>
                <Field label="Ubigeo del emisor"><input value={ubigeo} onChange={(event) => setUbigeo(event.target.value)} maxLength={6} /></Field>
              </div>
              <div className="form-actions">
                <button className="button button-primary button-fit" disabled={busy} type="submit">Guardar configuración</button>
                <button className="button button-secondary" disabled={busy} onClick={() => void testConnection()} type="button">Probar conexión en vivo</button>
              </div>
            </form>
            {config.lastConnectionTestAtUtc && (
              <p className="field-hint">
                Última prueba: {formatDate(config.lastConnectionTestAtUtc)} · {config.lastConnectionOk ? "Exitosa" : "No exitosa"}
              </p>
            )}
          </PanelSection>
          <PanelSection title="Certificado digital (.pfx)" description="El archivo se valida en el backend y se almacena cifrado para esta empresa.">
            <form className="panel-form form-grid" onSubmit={(event) => void uploadCertificate(event)}>
              <Field label="Archivo PFX"><input required type="file" accept=".pfx,application/x-pkcs12" onChange={(event) => setCertificate(event.target.files?.[0] ?? null)} /></Field>
              <Field label="Contraseña del certificado"><input required type="password" value={certificatePassword} onChange={(event) => setCertificatePassword(event.target.value)} autoComplete="new-password" /></Field>
              <button className="button button-primary button-fit" disabled={busy || !certificate} type="submit">Validar y guardar PFX</button>
            </form>
          </PanelSection>
        </>
      )}
    </div>
  );
}
