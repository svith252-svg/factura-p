const statusPresentation: Record<string, { label: string; tone: string }> = {
  ACEPTADO_FISCAL: { label: "Aceptado", tone: "accepted" },
  ENVIANDO: { label: "Enviando", tone: "sending" },
  PENDIENTE_ENVIO: { label: "En cola", tone: "pending" },
  PENDIENTE_SYNC: { label: "Pendiente", tone: "pending" },
  PENDIENTE_EMISION_OFICIAL: { label: "Pendiente", tone: "pending" },
  OBSERVADO_FISCAL: { label: "Observado", tone: "review" },
  RECHAZADO_FISCAL: { label: "Requiere revisión", tone: "review" },
  FALLIDO: { label: "Requiere revisión", tone: "review" },
  EMITIDO_INTERNO: { label: "Emitido interno", tone: "pending" },
  NO_APLICA: { label: "No aplica", tone: "neutral" },
};

export function SunatStatusBadge({ status, message }: { status: string; message?: string | null }) {
  const presentation = statusPresentation[status] ?? {
    label: status.replaceAll("_", " "),
    tone: "neutral",
  };
  return (
    <span className={`status-badge status-${presentation.tone}`} title={message ?? presentation.label}>
      <span className="status-badge-dot" aria-hidden="true" />
      {presentation.label}
    </span>
  );
}
