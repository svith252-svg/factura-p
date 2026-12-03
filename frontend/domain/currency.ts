export interface CurrencyInfo {
  iso: string;
  symbol: string;
  decimals: number;
  label: string;
}

export const CURRENCY_CATALOG: Record<string, CurrencyInfo> = {
  PEN: { iso: 'PEN', symbol: 'S/', decimals: 2, label: 'Sol peruano (PEN)' },
  USD: { iso: 'USD', symbol: '$', decimals: 2, label: 'Dólar estadounidense (USD)' },
  MXN: { iso: 'MXN', symbol: '$', decimals: 2, label: 'Peso mexicano (MXN)' },
  BRL: { iso: 'BRL', symbol: 'R$', decimals: 2, label: 'Real brasileño (BRL)' },
  ARS: { iso: 'ARS', symbol: '$', decimals: 2, label: 'Peso argentino (ARS)' },
  VES: { iso: 'VES', symbol: 'Bs.', decimals: 2, label: 'Bolívar (VES)' },
  CLP: { iso: 'CLP', symbol: '$', decimals: 0, label: 'Peso chileno (CLP)' },
  COP: { iso: 'COP', symbol: '$', decimals: 0, label: 'Peso colombiano (COP)' },
};

export function getCurrencyDecimals(currencyIso: string): number {
  return CURRENCY_CATALOG[currencyIso]?.decimals ?? 2;
}

export function getCurrencySymbol(currencyIso: string): string {
  return CURRENCY_CATALOG[currencyIso]?.symbol ?? currencyIso;
}

/**
 * Formatea un monto en unidades menores (entero seguro) segun la moneda.
 * Ejemplo: 125000 en PEN -> "S/ 1,250.00"; 45000 en CLP -> "$ 45,000".
 */
export function formatMoneyMinor(amountMinor: number, currencyIso = 'PEN'): string {
  const decimals = getCurrencyDecimals(currencyIso);
  const scale = 10 ** decimals;
  const major = amountMinor / scale;
  const symbol = getCurrencySymbol(currencyIso);
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(major);
  return `${symbol} ${formatted}`;
}

/**
 * Convierte una cadena ingresada por el usuario (unidad mayor) a entero menor sin flotantes imprecisos.
 */
export function parseMajorToMinor(input: string, currencyIso = 'PEN'): number | null {
  const limpio = input.trim().replace(/,/g, '');
  if (!limpio) return null;
  if (!/^\d+(\.\d+)?$/.test(limpio)) return null;

  const decimals = getCurrencyDecimals(currencyIso);
  const partes = limpio.split('.');
  const entera = partes[0] ?? '0';
  const fracRaw = partes[1] ?? '';

  if (decimals === 0) {
    return Number.parseInt(entera, 10);
  }

  const fracPadded = (fracRaw + '0'.repeat(decimals)).slice(0, decimals);
  const resultado = Number.parseInt(entera, 10) * 10 ** decimals + Number.parseInt(fracPadded, 10);
  return Number.isSafeInteger(resultado) ? resultado : null;
}

export function formatMinorToInput(amountMinor: number, currencyIso = 'PEN'): string {
  const decimals = getCurrencyDecimals(currencyIso);
  if (decimals === 0) return String(Math.round(amountMinor));
  return (amountMinor / 10 ** decimals).toFixed(decimals);
}

/**
 * Convierte una cadena decimal a unidad menor entera segun la cantidad exacta de decimales (0, 2, etc.).
 */
export function parseDecimalToMinor(input: string, decimals = 2): number {
  const limpio = input.trim().replace(/,/g, '');
  if (!limpio || !/^\d+(\.\d+)?$/.test(limpio)) return 0;

  const partes = limpio.split('.');
  const entera = partes[0] ?? '0';
  const fracRaw = partes[1] ?? '';

  if (decimals <= 0) {
    return Number.parseInt(entera, 10) || 0;
  }

  const fracPadded = (fracRaw + '0'.repeat(decimals)).slice(0, decimals);
  const resultado = Number.parseInt(entera, 10) * 10 ** decimals + Number.parseInt(fracPadded, 10);
  return Number.isSafeInteger(resultado) ? resultado : 0;
}
