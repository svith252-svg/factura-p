"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { AuthUser } from "@/core/api/contracts";
import { ApiError, switchCompany } from "@/core/api/httpClient";

interface CompanySwitcherProps {
  user: AuthUser;
  onCompanySwitched: () => void;
}

export function CompanySwitcher({
  user,
  onCompanySwitched,
}: CompanySwitcherProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [isSwitching, setIsSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isPlatformAdmin = pathname.startsWith("/admin");

  async function onCompanyChange(companyId: string) {
    if (!companyId || companyId === user.companyId) return;
    setIsSwitching(true);
    setError(null);
    try {
      const session = await switchCompany(companyId);
      const company = session.user.companies.find(
        (membership) => membership.companyId === companyId,
      );
      onCompanySwitched();
      router.replace(
        company
          ? `/e/${encodeURIComponent(company.slug)}/inicio`
          : "/inicio",
      );
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "No se pudo cambiar de empresa. Inténtalo nuevamente.",
      );
      setIsSwitching(false);
    }
  }

  return (
    <div className="company-switcher">
      <label className="company-picker">
        <span className="sr-only">Empresa activa</span>
        <select
          aria-label="Empresa activa"
          disabled={isSwitching || user.companies.length < 2}
          onChange={(event) => void onCompanyChange(event.target.value)}
          value={user.companyId}
        >
          {user.companies.map((company) => (
            <option key={company.companyId} value={company.companyId}>
              {company.companyName}
            </option>
          ))}
        </select>
        <span aria-hidden="true" className="select-chevron">
          ▾
        </span>
      </label>
      {user.isSuperAdmin && (
        <Link
          aria-label={isPlatformAdmin ? "Volver al espacio de empresa" : "Abrir modo SuperAdmin"}
          className={`mode-switch${isPlatformAdmin ? " is-on" : ""}`}
          href={isPlatformAdmin ? "/" : "/admin/empresas"}
        >
          <span className="mode-indicator" aria-hidden="true" />
          {isPlatformAdmin ? "SuperAdmin" : "Modo SuperAdmin"}
        </Link>
      )}
      {isSwitching && <span className="switch-status">Cambiando empresa…</span>}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
