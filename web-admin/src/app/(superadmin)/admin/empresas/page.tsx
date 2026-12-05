"use client";

import { useCallback, useState, type FormEvent } from "react";
import { apiRequest } from "@/core/api/httpClient";
import { useApiData } from "@/core/api/useApiData";
import type { PlatformCompanyPage, PlatformCompanyRecord } from "@/core/api/contracts";
import { DataTableSticky, type DataTableColumn } from "@/components/table/DataTableSticky";
import { Field, PageHeader, PanelMessage, PanelSection } from "@/components/panel/PanelPrimitives";

const industries = ["CONSTRUCCION", "SALUD", "EDUCACION", "COMERCIO", "SERVICIOS"];

export default function PlatformCompaniesPage() {
  const load = useCallback(() => apiRequest<PlatformCompanyPage>("admin/companies?page=1&pageSize=100"), []);
  const { data, error, isLoading, reload } = useApiData(load);
  const [name, setName] = useState("");
  const [industryCode, setIndustryCode] = useState("CONSTRUCCION");
  const [planCode, setPlanCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "error" | "success" } | null>(null);

  async function createCompany(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest("admin/companies", {
        method: "POST",
        body: JSON.stringify({ name, industryCode, planCode }),
      });
      setName("");
      setNotice({ text: "Empresa registrada. Completa su configuración de onboarding antes de operar.", tone: "success" });
      reload();
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo crear la empresa.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(company: PlatformCompanyRecord) {
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`admin/companies/${company.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: company.status === "SUSPENDIDA", industryCode: null, planCode: null }),
      });
      setNotice({ text: company.status === "SUSPENDIDA" ? "Empresa reactivada." : "Empresa suspendida.", tone: "success" });
      reload();
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo actualizar la empresa.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  const columns: DataTableColumn<PlatformCompanyRecord>[] = [
    { key: "name", header: "Empresa", cell: (company) => <strong>{company.name}</strong> },
    { key: "industry", header: "Rubro", cell: (company) => company.industryCode },
    { key: "plan", header: "Plan", cell: (company) => company.planCode || "—" },
    { key: "status", header: "Estado", cell: (company) => company.status },
    { key: "actions", header: "Acciones", cell: (company) => <button className="button button-small button-secondary" disabled={busy} onClick={() => void toggleActive(company)} type="button">{company.status === "SUSPENDIDA" ? "Reactivar" : "Suspender"}</button> },
  ];

  return (
    <div className="page-stack">
      <PageHeader eyebrow="Administración de plataforma" title="Empresas" description="Vista global protegida por el rol SuperAdmin." />
      {error && <PanelMessage tone="error">{error.message}</PanelMessage>}
      {notice && <PanelMessage tone={notice.tone}>{notice.text}</PanelMessage>}
      <PanelSection title="Registrar empresa" description="Esta acción crea el registro de plataforma; el onboarding y configuración fiscal se completan después.">
        <form className="panel-form form-grid" onSubmit={(event) => void createCompany(event)}>
          <Field label="Nombre"><input required value={name} onChange={(event) => setName(event.target.value)} maxLength={200} /></Field>
          <Field label="Rubro"><select value={industryCode} onChange={(event) => setIndustryCode(event.target.value)}>{industries.map((item) => <option key={item} value={item}>{item}</option>)}</select></Field>
          <Field label="Código de plan"><input required value={planCode} onChange={(event) => setPlanCode(event.target.value)} maxLength={50} /></Field>
          <button className="button button-primary button-fit" disabled={busy} type="submit">Crear empresa</button>
        </form>
      </PanelSection>
      <PanelSection title={`Empresas registradas${data ? ` · ${data.totalCount}` : ""}`}>
        {isLoading && !data ? <p className="loading-inline">Cargando empresas…</p> : data && (
          <DataTableSticky rows={data.items} columns={columns} getRowKey={(company) => company.id} label="Empresas de plataforma" />
        )}
      </PanelSection>
    </div>
  );
}
