import QRCode from 'qrcode';

/**
 * Escapa texto de usuario antes de incrustarlo en HTML para evitar inyeccion XSS en expo-print.
 */
export function escapeHtml(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Genera un SVG vectorial autocontenido para QR offline usando QRCode.create (sin canvas ni fs).
 */
export function buildQrSvg(payload: string, sizePx = 120): string {
  if (!payload.trim()) return '';
  const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' });
  const modules = qr.modules;
  const count = modules.size;
  const margin = 2;
  const total = count + margin * 2;

  const rects: string[] = [];
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (modules.get(row, col)) {
        rects.push(`<rect x="${col + margin}" y="${row + margin}" width="1" height="1" fill="#111827" />`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="Código QR de verificación"><rect width="${total}" height="${total}" fill="#FFFFFF" />${rects.join('')}</svg>`;
}
