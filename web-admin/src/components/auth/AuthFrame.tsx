import type { ReactNode } from "react";
import Link from "next/link";

interface AuthFrameProps {
  children: ReactNode;
  eyebrow: string;
  heading: string;
  description: string;
}

export function AuthFrame({
  children,
  eyebrow,
  heading,
  description,
}: AuthFrameProps) {
  return (
    <main className="auth-page">
      <div className="auth-topline">
        <Link className="brand-lockup" href="/" aria-label="Factura-P, inicio">
          <span className="brand-mark" aria-hidden="true">
            F
          </span>
          <span>
            <strong>Factura-P</strong>
            <small>Administración</small>
          </span>
        </Link>
        <span className="security-note">
          <span className="status-dot" aria-hidden="true" />
          Acceso seguro
        </span>
      </div>
      <section className="auth-content" aria-labelledby="auth-heading">
        <p className="eyebrow">{eyebrow}</p>
        <h1 id="auth-heading">{heading}</h1>
        <p className="auth-description">{description}</p>
        {children}
      </section>
      <footer className="auth-footer">
        <span>Factura-P</span>
        <span>Gestión clara para negocios peruanos</span>
      </footer>
    </main>
  );
}
