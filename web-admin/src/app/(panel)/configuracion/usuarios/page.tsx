"use client";

import { useCallback, useState } from "react";
import { apiRequest } from "@/core/api/httpClient";
import { useApiData } from "@/core/api/useApiData";
import type { CompanyUserRecord } from "@/core/api/contracts";
import { DataTableSticky, type DataTableColumn } from "@/components/table/DataTableSticky";
import { Field, PageHeader, PanelMessage, PanelSection, formatDate } from "@/components/panel/PanelPrimitives";

const roles: CompanyUserRecord["role"][] = ["Admin", "Cotizador", "Cajero", "Lectura"];

export default function CompanyUsersPage() {
  const load = useCallback(() => apiRequest<CompanyUserRecord[]>("company-users"), []);
  const { data: users, error, isLoading, reload } = useApiData(load);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<CompanyUserRecord["role"]>("Cotizador");
  const [editing, setEditing] = useState<CompanyUserRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "error" | "success" } | null>(null);

  async function createUser(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest("company-users", {
        method: "POST",
        body: JSON.stringify({ email, fullName, password, role }),
      });
      setEmail("");
      setFullName("");
      setPassword("");
      setRole("Cotizador");
      setNotice({ text: "Usuario agregado a la empresa.", tone: "success" });
      reload();
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo crear el usuario.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function saveMembership(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`company-users/${editing.userId}`, {
        method: "PUT",
        body: JSON.stringify({ role: editing.role, isActive: editing.isActive }),
      });
      setNotice({ text: "Membresía actualizada.", tone: "success" });
      setEditing(null);
      reload();
    } catch (cause) {
      setNotice({ text: cause instanceof Error ? cause.message : "No se pudo actualizar la membresía.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  const columns: DataTableColumn<CompanyUserRecord>[] = [
    { key: "name", header: "Usuario", cell: (user) => <><strong>{user.fullName}</strong><br /><span className="muted-text">{user.email}</span></> },
    { key: "role", header: "Rol", cell: (user) => user.role },
    { key: "status", header: "Estado", cell: (user) => user.isActive ? "Activo" : "Inactivo" },
    { key: "created", header: "Agregado", cell: (user) => formatDate(user.createdAtUtc) },
    {
      key: "actions",
      header: "Acciones",
      cell: (user) => (
        <button className="button button-small button-secondary" onClick={() => setEditing(user)} type="button">
          Cambiar rol/estado
        </button>
      ),
    },
  ];

  return (
    <div className="page-stack">
      <PageHeader eyebrow="Configuración de empresa" title="Usuarios y permisos" description="Crea cuentas y administra sus roles en esta empresa." />
      {error && <PanelMessage tone="error">{error.message}</PanelMessage>}
      {notice && <PanelMessage tone={notice.tone}>{notice.text}</PanelMessage>}
      <PanelSection title="Agregar usuario" description="La contraseña debe tener al menos 12 caracteres.">
        <form className="panel-form" onSubmit={(event) => void createUser(event)}>
          <div className="form-grid">
            <Field label="Nombre completo"><input required value={fullName} onChange={(event) => setFullName(event.target.value)} maxLength={200} /></Field>
            <Field label="Correo"><input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} maxLength={150} /></Field>
            <Field label="Contraseña temporal"><input type="password" required minLength={12} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" /></Field>
            <Field label="Rol">
              <select value={role} onChange={(event) => setRole(event.target.value as CompanyUserRecord["role"])}>
                {roles.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </Field>
          </div>
          <button className="button button-primary button-fit" disabled={busy} type="submit">{busy ? "Creando…" : "Crear usuario"}</button>
        </form>
      </PanelSection>
      {editing && (
        <PanelSection title={`Membresía de ${editing.fullName}`}>
          <form className="panel-form form-grid" onSubmit={(event) => void saveMembership(event)}>
            <Field label="Rol">
              <select value={editing.role} onChange={(event) => setEditing({ ...editing, role: event.target.value as CompanyUserRecord["role"] })}>
                {roles.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </Field>
            <Field label="Estado">
              <select value={editing.isActive ? "true" : "false"} onChange={(event) => setEditing({ ...editing, isActive: event.target.value === "true" })}>
                <option value="true">Activo</option><option value="false">Inactivo</option>
              </select>
            </Field>
            <div className="form-actions form-grid-wide">
              <button className="button button-primary button-fit" disabled={busy} type="submit">Guardar</button>
              <button className="button button-secondary" onClick={() => setEditing(null)} type="button">Cancelar</button>
            </div>
          </form>
        </PanelSection>
      )}
      <PanelSection title="Usuarios de la empresa">
        {isLoading && !users ? <p className="loading-inline">Cargando usuarios…</p> : users && (
          <DataTableSticky rows={users} columns={columns} getRowKey={(user) => user.userId} label="Usuarios de la empresa" />
        )}
      </PanelSection>
    </div>
  );
}
