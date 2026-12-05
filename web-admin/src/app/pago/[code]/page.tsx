"use client";

import { useCallback } from "react";
import { useParams } from "next/navigation";
import { publicRequest } from "@/core/api/httpClient";
import type { PublicPaymentLinkRecord } from "@/core/api/contracts";
import { useApiData } from "@/core/api/useApiData";
import { formatDate, formatMinor, PanelMessage } from "@/components/panel/PanelPrimitives";

export default function PublicPaymentPage() {
  const { code } = useParams<{ code: string }>();
  const load = useCallback(
    () => publicRequest<PublicPaymentLinkRecord>(`public/pay/${encodeURIComponent(code)}`),
    [code],
  );
  const { data, error, isLoading } = useApiData(load);

  if (isLoading && !data) return <main className="auth-page"><p className="loading-inline">Cargando información del pago…</p></main>;
  if (error || !data) {
    return (
      <main className="auth-page">
        <section className="auth-content">
          <p className="eyebrow">Factura-P · Pago</p>
          <h1>Este link no está disponible.</h1>
          <PanelMessage tone="error">{error?.message ?? "No se encontró el link de pago."}</PanelMessage>
        </section>
      </main>
    );
  }

  const isPending = data.status === "PENDIENTE";
  return (
    <main className="auth-page">
      <section className="auth-content">
        <p className="eyebrow">{data.companyName}</p>
        <h1>Pago de {formatMinor(data.amountMinor, data.currencyIso)}</h1>
        <p className="auth-description">{data.documentType.replaceAll("_", " ")} · vence {formatDate(data.expiresAtUtc)}</p>
        {!isPending && <PanelMessage tone={data.status === "PAGADO" ? "success" : "warning"}>Estado del link: {data.status.replaceAll("_", " ")}.</PanelMessage>}
        {isPending && data.provider === "MANUAL_YAPE" && (
          <div className="form-stack">
            <PanelMessage>Realiza la transferencia por Yape o Plin y espera la confirmación de la empresa. Este sitio no procesa pagos ni solicita claves bancarias.</PanelMessage>
            <p><strong>Cuenta:</strong> {data.accountName ?? "—"}</p>
            <p><strong>Proveedor:</strong> {data.accountProvider ?? "Yape / Plin"}</p>
            <p><strong>Alias o número:</strong> {data.accountAlias ?? "Consulta con la empresa"}</p>
          </div>
        )}
        {isPending && data.checkoutUrl && (
          <a className="button button-primary button-fit" href={data.checkoutUrl} rel="noreferrer" target="_blank">
            Continuar al checkout de {data.provider}
          </a>
        )}
      </section>
    </main>
  );
}
