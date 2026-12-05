"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthFrame } from "@/components/auth/AuthFrame";
import { ApiError, login } from "@/core/api/httpClient";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      await login(email.trim(), password);
      router.replace("/");
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "No se pudo iniciar sesión. Inténtalo nuevamente.",
      );
      setIsSubmitting(false);
    }
  }

  return (
    <AuthFrame
      description="Accede a tu empresa para revisar ventas, comprobantes y caja."
      eyebrow="Bienvenido"
      heading="Inicia sesión"
    >
      <form className="form-stack" onSubmit={onSubmit}>
        <label className="field">
          <span>Correo electrónico</span>
          <input
            autoComplete="email"
            name="email"
            onChange={(event) => setEmail(event.target.value)}
            placeholder="nombre@empresa.pe"
            required
            type="email"
            value={email}
          />
        </label>
        <label className="field">
          <span>Contraseña</span>
          <input
            autoComplete="current-password"
            name="password"
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="button button-primary" disabled={isSubmitting} type="submit">
          {isSubmitting ? "Ingresando…" : "Ingresar"}
          {!isSubmitting && <span aria-hidden="true">→</span>}
        </button>
      </form>
      <p className="auth-alternative">
        ¿Primera vez aquí? <Link href="/onboarding">Registra tu empresa</Link>
      </p>
    </AuthFrame>
  );
}
