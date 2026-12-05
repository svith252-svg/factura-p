"use client";

import { useCallback, useState } from "react";
import { apiRequest } from "@/core/api/httpClient";
import { useApiData } from "@/core/api/useApiData";
import type { ClientRecord, PagedResult, TenantBootstrap } from "@/core/api/contracts";
import { DataTableSticky, type DataTableColumn } from "@/components/table/DataTableSticky";
import { highlightInline, useInlineTableFilter } from "@/core/search/useInlineTableFilter";
import { Field, PageHeader, PanelMessage, PanelSection } from "@/components/panel/PanelPrimitives";

interface ClientsData {
  clients: ClientRecord[];
  bootstrap: TenantBootstrap;
}

const blankClient = {
  documentType: "SIN_DOCUMENTO",
  documentNumber: "",
  name: "",
  phone: "",
  email: "",
  address: "",
  notes: "",
  customFieldsJson: "{}",
};

export default function ClientsPage() {
  const load = useCallback(async () => {
    const [page, bootstrap] = await Promise.all([
      apiRequest<PagedResult<ClientRecord>>("clients?page=1&pageSize=200"),
      apiRequest<TenantBootstrap>("tenant/bootstrap"),
    ]);
    return { clients: page.items, bootstrap } satisfies ClientsData;
  }, []);
  const { data, error, isLoading, reload } = useApiData(load);
  const [form, setForm] = useState(blankClient);
  const [editing, setEditing] = useState<ClientRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "error" | "success" } | null>(null);
  const getSearchText = useCallback(
    (client: ClientRecord) => `${client.name} ${client.documentNumber ?? ""} ${client.email ?? ""} ${client.phone ?? ""}`,
    [],
  );
  const { query, setQuery, filteredRows } = useInlineTableFilter(data?.clients ?? [], getSearchText);
  const fieldLabelSchema = data?.bootstrap.customFieldsSchema;
  const customFieldNames =
    fieldLabelSchema && typeof fieldLabelSchema === "object" && !Array.isArray(fieldLabelSchema)
      ? Object.keys(fieldLabelSchema)
      : [];

  function startEdit(client: ClientRecord) {
    setEditing(client);
    setForm({
      documentType: client.documentType,
      documentNumber: client.documentNumber ?? "",
      name: client.name,
      phone: client.phone ?? "",
      email: client.email ?? "",
      address: client.address ?? "",
      notes: client.notes ?? "",
      customFieldsJson: client.customFieldsJson ?? "{}",
    });
    setNotice(null);
  }

  function resetForm() {
    setEditing(null);
    setForm(blankClient);
  }

  async function saveClient(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      JSON.parse(form.customFieldsJson);
      const request = {
        ...form,
        documentNumber: form.documentNumber || null,
        phone: form.phone || null,
        email: form.email || null,
        address: form.address || null,
        notes: form.notes || null,
      };
      if (editing) {
        await apiRequest(`clients/${editing.id}?expectedVersion=${editing.version}`, {
          method: "PUT",
          body: JSON.stringify(request),
        });
      } else {
        await apiRequest("clients", { method: "POST", body: JSON.stringify(request) });
      }
      setNotice({ text: editing ? "Cliente actualizado." : "Cliente creado.", tone: "success" });
      resetForm();
      reload();
    } catch (cause) {
      setNotice({
        text: cause instanceof Error ? cause.message : "No se pudo guardar el cliente.",
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  const columns: DataTableColumn<ClientRecord>[] = [
    { key: "name", header: "Nombre", cell: (client) => highlightInline(client.name, query) },
    {
      key: "document",
      header: "Documento",
      cell: (client) => `${client.documentType.replaceAll("_", " ")} ${client.documentNumber ?? "—"}`,
    },
    { key: "phone", header: "Celular", cell: (client) => client.phone ?? "—" },
    { key: "email", header: "Correo", cell: (client) => client.email ?? "—" },
    {
      key: "actions",
      header: "Acciones",
      cell: (client) => (
        <button className="button button-small button-secondary" onClick={() => startEdit(client)} type="button">
          Editar
        </button>
      ),
    },
  ];

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow={data?.bootstrap.company.industryCode ?? "Empresa"}
        title={data ? data.bootstrap.labels.clientPlural?.toString() || "Clientes" : "Clientes"}
        description="Contactos y datos complementarios propios del rubro activo."
      />
      {error && !data && <PanelMessage tone="error">{error.message}</PanelMessage>}
      {isLoading && !data && <p className="loading-inline" aria-live="polite">Cargando clientes…</p>}
      {data && (
        <>
          <PanelSection title={editing ? "Editar cliente" : "Nuevo cliente"}>
            <form className="panel-form" onSubmit={(event) => void saveClient(event)}>
              <div className="form-grid">
                <Field label="Tipo de documento">
                  <select
                    value={form.documentType}
                    onChange={(event) => setForm({ ...form, documentType: event.target.value })}
                  >
                    {["SIN_DOCUMENTO", "DNI", "RUC", "CARNET_EXTRANJERIA", "PASAPORTE"].map((type) => (
                      <option key={type} value={type}>{type.replaceAll("_", " ")}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Número de documento">
                  <input
                    value={form.documentNumber}
                    onChange={(event) => setForm({ ...form, documentNumber: event.target.value })}
                    maxLength={20}
                  />
                </Field>
                <Field label="Nombre completo">
                  <input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} maxLength={200} />
                </Field>
                <Field label="Celular">
                  <input inputMode="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} maxLength={30} />
                </Field>
                <Field label="Correo">
                  <input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} maxLength={150} />
                </Field>
                <Field label="Dirección">
                  <input value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} maxLength={300} />
                </Field>
              </div>
              <Field
                label={`Campos del rubro${customFieldNames.length ? ` (${customFieldNames.join(", ")})` : ""}`}
                hint="Objeto JSON guardado por el backend en CustomFieldsJson. Los campos se definen en el perfil del rubro."
              >
                <textarea
                  className="code-input"
                  value={form.customFieldsJson}
                  onChange={(event) => setForm({ ...form, customFieldsJson: event.target.value })}
                  rows={4}
                  maxLength={20000}
                  spellCheck={false}
                />
              </Field>
              <Field label="Notas">
                <textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} rows={2} maxLength={1000} />
              </Field>
              {notice && <PanelMessage tone={notice.tone}>{notice.text}</PanelMessage>}
              <div className="form-actions">
                <button className="button button-primary button-fit" disabled={saving} type="submit">
                  {saving ? "Guardando…" : editing ? "Guardar cambios" : "Crear cliente"}
                </button>
                {editing && <button className="button button-secondary" onClick={resetForm} type="button">Cancelar</button>}
              </div>
            </form>
          </PanelSection>
          <PanelSection title="Directorio de clientes">
            <label className="inline-search">
              <span>Buscar por nombre, documento, correo o celular</span>
              <input value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
            <DataTableSticky
              rows={filteredRows}
              columns={columns}
              getRowKey={(client) => client.id}
              label="Clientes"
              emptyMessage={isLoading ? "Actualizando…" : "No hay clientes que coincidan con la búsqueda."}
            />
          </PanelSection>
        </>
      )}
      {error && data && <PanelMessage tone="error">{error.message}</PanelMessage>}
    </div>
  );
}
