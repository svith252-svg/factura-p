"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthFrame } from "@/components/auth/AuthFrame";
import { ApiError, getCurrentSession, switchCompany } from "@/core/api/httpClient";
import type { AuthUser, CompanyMembership } from "@/core/api/contracts";

export default function CompaniesPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getCurrentSession()
      .then((session) => {
        if (!active) return;
        if (!session) {
          router.replace("/login");
          return;
        }

        setUser(session.user);
        if (session.user.companies.length === 1) {
          const company = session.user.companies[0];
          router.replace(`/e/${encodeURIComponent(company.slug)}/inicio`);
        }
      })
      .catch(() => {
        if (active) router.replace("/login");
      });

    return () => {
      active = false;
    };
  }, [router]);

  async function chooseCompany(company: CompanyMembership) {
    if (selectedCompanyId) return;
    setSelectedCompanyId(company.companyId);
    setError(null);
    try {
      if (user?.companyId !== company.companyId) {
        await switchCompany(company.companyId);
      }
      router.replace(`/e/${encodeURIComponent(company.slug)}/inicio`);
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "No se pudo abrir la empresa seleccionada. Inténtalo nuevamente.",
      );
      setSelectedCompanyId(null);
    }
  }

  return (
    <AuthFrame
      description="Elige el espacio de trabajo que deseas abrir."
      eyebrow="Tus empresas"
      heading="Selecciona una empresa"
    >
      {!user ? (
        <p className="loading-inline" aria-live="polite">Cargando tus empresas…</p>
      ) : (
        <div className="company-selection-list">
          {user.companies.map((company) => (
            <button
              aria-current={company.isDefault ? "true" : undefined}
              className="company-selection-card"
              disabled={selectedCompanyId !== null}
              key={company.companyId}
              onClick={() => void chooseCompany(company)}
              type="button"
            >
              <span className="company-selection-heading">
                <strong>{company.companyName}</strong>
                {company.isDefault && <small>Predeterminada</small>}
              </span>
              <span>RUC: {company.ruc ?? "No configurado"}</span>
              <span>Rubro: {company.industryCode}</span>
              <span>Rol: {company.role}</span>
              {selectedCompanyId === company.companyId && <span>Abriendo empresa…</span>}
            </button>
          ))}
          {error && <p className="form-error" role="alert">{error}</p>}
          {user.isSuperAdmin && (
            <Link className="text-link company-platform-link" href="/admin/empresas">
              Abrir administración de plataforma
            </Link>
          )}
        </div>
      )}
    </AuthFrame>
  );
}
