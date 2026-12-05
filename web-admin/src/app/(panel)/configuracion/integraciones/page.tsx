"use client";

import { useCallback, useState, type FormEvent } from "react";
import { Field, PageHeader, PanelMessage, PanelSection, formatDate } from "@/components/panel/PanelPrimitives";
import { apiRequest } from "@/core/api/httpClient";
import { useApiData } from "@/core/api/useApiData";
import type {
  ApiKeyRecord,
  CreateApiKeyResult,
  CreateWebhookResult,
  WebhookEndpointRecord,
} from "@/core/api/contracts";

const webhookEvents = ["receipt.accepted", "receipt.rejected", "payment.confirmed"] as const;
type LoadResult = { apiKeys: ApiKeyRecord[]; webhooks: WebhookEndpointRecord[] };
type OneTimeSecret = { title: string; value: string } | null;

export default function IntegrationsPage() {
  const load = useCallback(async (): Promise<LoadResult> => {
    const [apiKeys, webhooks] = await Promise.all([
      apiRequest<ApiKeyRecord[]>("integrations/api-keys"),
      apiRequest<WebhookEndpointRecord[]>("integrations/webhooks"),
    ]);
    return { apiKeys, webhooks };
  }, []);
  const { data, error, isLoading, reload } = useApiData(load);
  const [keyName, setKeyName] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [selectedEvents, setSelectedEvents] = useState<string[]>([webhookEvents[0]]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "error" | "success" } | null>(null);
  const [oneTimeSecret, setOneTimeSecret] = useState<OneTimeSecret>(null);

  async function createApiKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const result = await apiRequest<CreateApiKeyResult>("integrations/api-keys", {
        method: "POST",
        body: JSON.stringify({ name: keyName.trim(), scopes: ["receipts:read", "receipts:write"], expiresAtUtc: null }),
      });
      setKeyName("");
      setOneTimeSecret({ title: "API key — guárdala ahora", value: result.secret });
      setNotice({ text: "API key creada. El secreto completo solo se muestra esta vez.", tone: "success" });
      reload();
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo crear la API key.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function revokeApiKey(apiKey: ApiKeyRecord) {
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`integrations/api-keys/${apiKey.id}`, { method: "DELETE" });
      setNotice({ text: `API key “${apiKey.name}” revocada.`, tone: "success" });
      reload();
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo revocar la API key.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function createWebhook(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const result = await apiRequest<CreateWebhookResult>("integrations/webhooks", {
        method: "POST",
        body: JSON.stringify({ url: webhookUrl.trim(), subscribedEvents: selectedEvents }),
      });
      setWebhookUrl("");
      setSelectedEvents([webhookEvents[0]]);
      setOneTimeSecret({ title: "Secreto de firma — guárdalo ahora", value: result.signingSecret });
      setNotice({ text: "Webhook configurado. El secreto completo solo se muestra esta vez.", tone: "success" });
      reload();
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo configurar el webhook.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function testWebhook(webhook: WebhookEndpointRecord) {
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`integrations/webhooks/${webhook.id}/test`, { method: "POST" });
      setNotice({ text: "Prueba encolada. La entrega y su estado aparecerán en el registro.", tone: "success" });
      reload();
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo encolar la prueba.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  function toggleEvent(eventName: string) {
    setSelectedEvents((current) => current.includes(eventName)
      ? current.filter((value) => value !== eventName)
      : [...current, eventName]);
  }

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Configuración de empresa"
        title="Integraciones"
        description="Administra credenciales para ERP y destinos de eventos. Los secretos se muestran una sola vez."
      />
      {error && <PanelMessage tone="error">{error.message}</PanelMessage>}
      {notice && <PanelMessage tone={notice.tone}>{notice.text}</PanelMessage>}

      <PanelSection title="Crear API key" description="La llave permite emitir y consultar comprobantes según sus scopes.">
        <form className="panel-form" onSubmit={(event) => void createApiKey(event)}>
          <div className="form-grid">
            <Field label="Nombre de la integración" hint="Usa un nombre que permita reconocer el ERP o sistema conectado.">
              <input required maxLength={100} value={keyName} onChange={(event) => setKeyName(event.target.value)} />
            </Field>
          </div>
          <p className="muted-text">Scopes: receipts:read y receipts:write. Límite: 60 solicitudes por minuto.</p>
          <button className="button button-primary button-fit" disabled={busy} type="submit">Crear API key</button>
        </form>
      </PanelSection>

      <PanelSection title="API keys" description="Las llaves revocadas permanecen visibles para auditoría.">
        {isLoading && !data ? <p className="loading-inline">Cargando API keys…</p> : (
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Nombre</th><th>Prefijo</th><th>Scopes</th><th>Último uso</th><th>Estado</th><th>Acciones</th></tr></thead>
              <tbody>
                {(data?.apiKeys ?? []).map((apiKey) => (
                  <tr key={apiKey.id}>
                    <td>{apiKey.name}</td>
                    <td><code>{apiKey.keyPrefix}…</code></td>
                    <td>{apiKey.scopes.join(", ")}</td>
                    <td>{formatDate(apiKey.lastUsedAtUtc)}</td>
                    <td>{apiKey.isActive ? "Activa" : "Revocada"}</td>
                    <td>{apiKey.isActive && <button className="button button-small button-secondary" disabled={busy} onClick={() => void revokeApiKey(apiKey)} type="button">Revocar</button>}</td>
                  </tr>
                ))}
                {!data?.apiKeys.length && <tr><td className="table-empty" colSpan={6}>No hay API keys configuradas.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </PanelSection>

      <PanelSection title="Configurar webhook" description="Se enviarán eventos HTTPS con firma HMAC-SHA256 en X-Signature-256.">
        <form className="panel-form" onSubmit={(event) => void createWebhook(event)}>
          <div className="form-grid">
            <Field label="URL HTTPS de destino" hint="El destino debe aceptar solicitudes HTTPS POST.">
              <input required type="url" pattern="https://.+" value={webhookUrl} onChange={(event) => setWebhookUrl(event.target.value)} />
            </Field>
            <fieldset className="panel-field">
              <legend>Eventos suscritos</legend>
              {webhookEvents.map((eventName) => (
                <label className="checkbox-field" key={eventName}>
                  <input checked={selectedEvents.includes(eventName)} onChange={() => toggleEvent(eventName)} type="checkbox" />
                  {eventName}
                </label>
              ))}
            </fieldset>
          </div>
          <button className="button button-primary button-fit" disabled={busy || selectedEvents.length === 0} type="submit">Guardar webhook</button>
        </form>
      </PanelSection>

      <PanelSection title="Webhooks configurados" description="Las pruebas se encolan para el mismo despachador y reintentos de producción.">
        {isLoading && !data ? <p className="loading-inline">Cargando webhooks…</p> : (
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Destino</th><th>Eventos</th><th>Último resultado</th><th>Creado</th><th>Acciones</th></tr></thead>
              <tbody>
                {(data?.webhooks ?? []).map((webhook) => (
                  <tr key={webhook.id}>
                    <td>{webhook.url}</td>
                    <td>{webhook.subscribedEvents.join(", ")}</td>
                    <td>{webhook.lastDeliveryStatus ?? "Sin entregas"}{webhook.lastHttpStatusCode ? ` · HTTP ${webhook.lastHttpStatusCode}` : ""}</td>
                    <td>{formatDate(webhook.createdAtUtc)}</td>
                    <td><button className="button button-small button-secondary" disabled={busy || !webhook.isActive} onClick={() => void testWebhook(webhook)} type="button">Probar envío</button></td>
                  </tr>
                ))}
                {!data?.webhooks.length && <tr><td className="table-empty" colSpan={5}>No hay webhooks configurados.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </PanelSection>

      {oneTimeSecret && (
        <div className="dialog-backdrop">
          <section aria-labelledby="integration-secret-title" aria-modal="true" className="dialog-card" role="dialog">
            <h2 id="integration-secret-title">{oneTimeSecret.title}</h2>
            <p className="muted-text">Cópialo ahora y guárdalo en un gestor seguro. No volverá a mostrarse.</p>
            <Field label="Secreto">
              <textarea className="code-input" readOnly rows={3} value={oneTimeSecret.value} />
            </Field>
            <div className="form-actions">
              <button className="button button-primary button-fit" onClick={() => setOneTimeSecret(null)} type="button">Ya lo guardé</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
