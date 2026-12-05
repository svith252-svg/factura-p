"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { AuthFrame } from "@/components/auth/AuthFrame";
import {
  ApiError,
  getIndustryCatalog,
  lookupRuc,
  registerCompany,
} from "@/core/api/httpClient";
import type {
  IndustryCatalogItem,
  RegisterCompanyRequest,
  RegisterCompanyResponse,
} from "@/core/api/contracts";

function isIndustryCode(
  value: string,
  industries: IndustryCatalogItem[],
): value is RegisterCompanyRequest["industryCode"] {
  return industries.some((industry) => industry.code === value);
}

const initialForm = {
  ruc: "",
  companyName: "",
  tradeName: "",
  legalName: "",
  address: "",
  industryCode: "COMERCIO" as RegisterCompanyRequest["industryCode"],
  ciiuCode: "",
  ciiuDescription: "",
  fullName: "",
  email: "",
  password: "",
  phone: "",
};

export default function OnboardingPage() {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState(initialForm);
  const [lookupComplete, setLookupComplete] = useState(false);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdCompany, setCreatedCompany] =
    useState<RegisterCompanyResponse | null>(null);
  const [industries, setIndustries] = useState<IndustryCatalogItem[]>([]);
  const [isLoadingIndustries, setIsLoadingIndustries] = useState(true);

  useEffect(() => {
    let active = true;
    getIndustryCatalog()
      .then((catalog) => {
        if (active) {
          setIndustries(catalog);
          if (!catalog.some((industry) => industry.code === initialForm.industryCode) && catalog[0]) {
            setForm((current) => ({ ...current, industryCode: catalog[0].code }));
          }
        }
      })
      .catch(() => {
        if (active) {
          setError("No se pudo cargar el catálogo de rubros. Inténtalo nuevamente.");
        }
      })
      .finally(() => {
        if (active) setIsLoadingIndustries(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function updateField<K extends keyof typeof initialForm>(
    key: K,
    value: (typeof initialForm)[K],
  ) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function onLookup() {
    setError(null);
    if (!/^\d{11}$/.test(form.ruc)) {
      setError("Ingresa un RUC de 11 dígitos.");
      return;
    }

    setIsLookingUp(true);
    try {
      const result = await lookupRuc(form.ruc);
      setForm((current) => ({
        ...current,
        legalName: result.legalName,
        companyName: current.companyName || result.legalName,
        tradeName: current.tradeName || result.legalName,
        address: current.address || result.address || "",
      }));
      setLookupComplete(true);
    } catch (cause) {
      setLookupComplete(false);
      setError(
        cause instanceof ApiError
          ? cause.message
          : "No se pudo consultar el RUC. Inténtalo nuevamente.",
      );
    } finally {
      setIsLookingUp(false);
    }
  }

  function continueToAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!lookupComplete) {
      setError("Consulta el RUC antes de continuar.");
      return;
    }
    if (!form.companyName.trim() || !form.tradeName.trim() || !form.legalName.trim()) {
      setError("Completa los nombres legal y comercial de la empresa.");
      return;
    }
    setStep(2);
  }

  function continueToConfirmation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!form.fullName.trim() || !form.email.trim() || form.password.length < 12) {
      setError("Completa el nombre, correo y una contraseña de al menos 12 caracteres.");
      return;
    }
    if (!isIndustryCode(form.industryCode, industries)) {
      setError("Selecciona un rubro disponible.");
      return;
    }
    setStep(3);
  }

  async function onRegister() {
    setError(null);
    setIsSubmitting(true);
    const request: RegisterCompanyRequest = {
      companyName: form.companyName.trim(),
      tradeName: form.tradeName.trim(),
      legalName: form.legalName.trim(),
      ruc: form.ruc,
      industryCode: form.industryCode,
      ...(form.ciiuCode.trim() ? { ciiuCode: form.ciiuCode.trim() } : {}),
      ...(form.ciiuDescription.trim()
        ? { ciiuDescription: form.ciiuDescription.trim() }
        : {}),
      fullName: form.fullName.trim(),
      email: form.email.trim(),
      password: form.password,
      ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
      ...(form.address.trim() ? { address: form.address.trim() } : {}),
    };

    try {
      setCreatedCompany(await registerCompany(request));
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "No se pudo registrar la empresa. Inténtalo nuevamente.",
      );
      setIsSubmitting(false);
    }
  }

  if (createdCompany) {
    return (
      <AuthFrame
        description="El registro inicial de tu espacio de trabajo se completó."
        eyebrow="Registro completado"
        heading="Empresa creada"
      >
        <div className="success-panel" role="status">
          <span className="success-mark" aria-hidden="true">
            ✓
          </span>
          <div>
            <strong>{createdCompany.companyName}</strong>
            <p>
              El backend creó la empresa y sus series iniciales en el ambiente Beta.
              No se verificaron credenciales SOL ni se emitió un comprobante.
            </p>
          </div>
        </div>
        <Link className="button button-primary" href="/login">
          Continuar al inicio de sesión <span aria-hidden="true">→</span>
        </Link>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame
      description="Configura tu empresa y crea la primera cuenta administradora."
      eyebrow={`Registro de empresa · Paso ${step} de 3`}
      heading="Comienza con tu empresa"
    >
      <ol className="step-indicator" aria-label={`Paso ${step} de 3`}>
        {[1, 2, 3].map((number) => (
          <li
            aria-current={number === step ? "step" : undefined}
            className={number <= step ? "step-is-active" : ""}
            key={number}
          >
            <span>{number}</span>
            {number === 1 ? "RUC" : number === 2 ? "Rubro y acceso" : "Confirmación"}
          </li>
        ))}
      </ol>

      {step === 1 && (
        <form className="form-stack" onSubmit={continueToAccount}>
          <div className="field">
            <label htmlFor="ruc">RUC</label>
            <div className="inline-field">
              <input
                autoComplete="off"
                id="ruc"
                inputMode="numeric"
                maxLength={11}
                onChange={(event) => {
                  const ruc = event.target.value.replace(/\D/g, "").slice(0, 11);
                  updateField("ruc", ruc);
                  updateField("companyName", "");
                  updateField("tradeName", "");
                  updateField("legalName", "");
                  updateField("address", "");
                  setLookupComplete(false);
                  setError(null);
                }}
                placeholder="20123456789"
                required
                value={form.ruc}
              />
              <button
                className="button button-secondary"
                disabled={isLookingUp || form.ruc.length !== 11}
                onClick={() => void onLookup()}
                type="button"
              >
                {isLookingUp ? "Consultando…" : "Consultar"}
              </button>
            </div>
            {lookupComplete && (
              <p className="field-hint">Datos legales consultados desde el servicio de RUC.</p>
            )}
          </div>
          {lookupComplete && (
            <>
              <label className="field">
                <span>Razón social</span>
                <input
                  onChange={(event) => updateField("legalName", event.target.value)}
                  required
                  value={form.legalName}
                />
              </label>
              <label className="field">
                <span>Nombre de la empresa</span>
                <input
                  onChange={(event) => updateField("companyName", event.target.value)}
                  required
                  value={form.companyName}
                />
              </label>
              <label className="field">
                <span>Nombre comercial</span>
                <input
                  onChange={(event) => updateField("tradeName", event.target.value)}
                  required
                  value={form.tradeName}
                />
              </label>
              <label className="field">
                <span>Dirección</span>
                <input
                  onChange={(event) => updateField("address", event.target.value)}
                  value={form.address}
                />
              </label>
            </>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary" disabled={!lookupComplete} type="submit">
            Continuar <span aria-hidden="true">→</span>
          </button>
        </form>
      )}

      {step === 2 && (
        <form className="form-stack" onSubmit={continueToConfirmation}>
          <label className="field">
            <span>Rubro</span>
            <select
              onChange={(event) => {
                if (isIndustryCode(event.target.value, industries)) {
                  updateField("industryCode", event.target.value);
                }
              }}
              disabled={isLoadingIndustries || industries.length === 0}
              value={form.industryCode}
            >
              {industries.map((industry) => (
                <option key={industry.code} value={industry.code}>
                  {industry.name}
                </option>
              ))}
            </select>
            {isLoadingIndustries && <small className="field-hint">Cargando rubros…</small>}
            {!isLoadingIndustries && industries.length === 0 && (
              <small className="form-error">El catálogo de rubros no está disponible.</small>
            )}
          </label>
          <label className="field">
            <span>Código CIIU Rev. 4 <small>Opcional</small></span>
            <input
              autoComplete="off"
              maxLength={10}
              onChange={(event) => updateField("ciiuCode", event.target.value)}
              placeholder="5610"
              value={form.ciiuCode}
            />
          </label>
          <label className="field">
            <span>Descripción CIIU <small>Opcional</small></span>
            <input
              maxLength={200}
              onChange={(event) => updateField("ciiuDescription", event.target.value)}
              placeholder="Actividades de restaurantes"
              value={form.ciiuDescription}
            />
          </label>
          <div className="form-divider">
            <span>Cuenta administradora</span>
          </div>
          <label className="field">
            <span>Nombre completo</span>
            <input
              autoComplete="name"
              onChange={(event) => updateField("fullName", event.target.value)}
              required
              value={form.fullName}
            />
          </label>
          <label className="field">
            <span>Correo electrónico</span>
            <input
              autoComplete="email"
              onChange={(event) => updateField("email", event.target.value)}
              required
              type="email"
              value={form.email}
            />
          </label>
          <label className="field">
            <span>Contraseña <small>12 caracteres como mínimo</small></span>
            <input
              autoComplete="new-password"
              minLength={12}
              onChange={(event) => updateField("password", event.target.value)}
              required
              type="password"
              value={form.password}
            />
          </label>
          <label className="field">
            <span>Teléfono <small>Opcional</small></span>
            <input
              autoComplete="tel"
              onChange={(event) => updateField("phone", event.target.value)}
              type="tel"
              value={form.phone}
            />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="form-actions">
            <button
              className="button button-secondary"
              onClick={() => setStep(1)}
              type="button"
            >
              Atrás
            </button>
            <button className="button button-primary" type="submit">
              Revisar registro <span aria-hidden="true">→</span>
            </button>
          </div>
        </form>
      )}

      {step === 3 && (
        <div className="form-stack">
          <dl className="review-list">
            <div>
              <dt>Empresa</dt>
              <dd>{form.companyName}</dd>
            </div>
            <div>
              <dt>Razón social</dt>
              <dd>{form.legalName}</dd>
            </div>
            <div>
              <dt>RUC</dt>
              <dd>{form.ruc}</dd>
            </div>
            <div>
              <dt>Rubro</dt>
              <dd>{industries.find((industry) => industry.code === form.industryCode)?.name}</dd>
            </div>
            <div>
              <dt>Cuenta administradora</dt>
              <dd>{form.fullName} · {form.email}</dd>
            </div>
          </dl>
          <div className="notice-panel">
            <strong>Ambiente inicial: SUNAT Beta</strong>
            <p>
              El registro crea la empresa con sus series iniciales en Beta. La
              conexión real requiere configurar el certificado y las credenciales
              fiscales; este paso no envía comprobantes a SUNAT.
            </p>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="form-actions">
            <button
              className="button button-secondary"
              disabled={isSubmitting}
              onClick={() => setStep(2)}
              type="button"
            >
              Atrás
            </button>
            <button
              className="button button-primary"
              disabled={isSubmitting}
              onClick={() => void onRegister()}
              type="button"
            >
              {isSubmitting ? "Creando empresa…" : "Crear empresa en Beta"}
              {!isSubmitting && <span aria-hidden="true">→</span>}
            </button>
          </div>
        </div>
      )}
      <p className="auth-alternative">
        ¿Ya tienes una cuenta? <Link href="/login">Inicia sesión</Link>
      </p>
    </AuthFrame>
  );
}
