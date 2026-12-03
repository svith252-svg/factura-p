import { getCurrencyDecimals } from '@/domain/currency';

const UNIDADES = [
  '', 'UNO', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE',
  'DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISEIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE',
  'VEINTE', 'VEINTIUNO', 'VEINTIDOS', 'VEINTITRES', 'VEINTICUATRO', 'VEINTICINCO', 'VEINTISEIS', 'VEINTISIETE', 'VEINTIOCHO', 'VEINTINUEVE',
] as const;

const DECENAS = [
  '', '', 'VEINTE', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA',
] as const;

const CENTENAS = [
  '', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS',
  'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS',
] as const;

function getCurrencyName(currencyIso: string, singular: boolean): string {
  switch (currencyIso) {
    case 'PEN':
      return singular ? 'SOL' : 'SOLES';
    case 'USD':
      return singular ? 'DOLAR AMERICANO' : 'DOLARES AMERICANOS';
    case 'CLP':
      return singular ? 'PESO CHILENO' : 'PESOS CHILENOS';
    case 'COP':
      return singular ? 'PESO COLOMBIANO' : 'PESOS COLOMBIANOS';
    case 'MXN':
      return singular ? 'PESO MEXICANO' : 'PESOS MEXICANOS';
    case 'BRL':
      return singular ? 'REAL BRASILENO' : 'REALES BRASILENOS';
    case 'ARS':
      return singular ? 'PESO ARGENTINO' : 'PESOS ARGENTINOS';
    case 'VES':
      return singular ? 'BOLIVAR' : 'BOLIVARES';
    default:
      return currencyIso;
  }
}

function convertGroup(n: number, apocopate: boolean): string {
  if (n === 0) return '';
  if (n === 100) return 'CIEN';

  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;

  if (hundreds > 0) {
    parts.push(CENTENAS[hundreds] ?? '');
  }

  if (rest > 0) {
    if (rest < 30) {
      let u: string = UNIDADES[rest] ?? '';
      if (apocopate && rest === 1) u = 'UN';
      else if (apocopate && rest === 21) u = 'VEINTIUN';
      parts.push(u);
    } else {
      const tens = Math.floor(rest / 10);
      const units = rest % 10;
      if (units === 0) {
        parts.push(DECENAS[tens] ?? '');
      } else {
        const u = units === 1 && apocopate ? 'UN' : (UNIDADES[units] ?? '');
        parts.push(`${DECENAS[tens] ?? ''} Y ${u}`);
      }
    }
  }

  return parts.join(' ');
}

function numberToSpanishWords(num: number): string {
  if (num === 0) return 'CERO';
  let remaining = Math.floor(num);
  const chunks: string[] = [];

  if (remaining >= 1_000_000) {
    const millions = Math.floor(remaining / 1_000_000);
    remaining %= 1_000_000;
    chunks.push(millions === 1 ? 'UN MILLON' : `${convertGroup(millions, true)} MILLONES`);
  }

  if (remaining >= 1_000) {
    const thousands = Math.floor(remaining / 1_000);
    remaining %= 1_000;
    chunks.push(thousands === 1 ? 'MIL' : `${convertGroup(thousands, true)} MIL`);
  }

  if (remaining > 0) {
    chunks.push(convertGroup(remaining, false));
  }

  return chunks.join(' ');
}

/**
 * Paridad exacta con AmountToWordsService.Convert en C#.
 */
export function amountToWords(amountMinor: number, currencyIso: string): string {
  const decimals = getCurrencyDecimals(currencyIso);
  const absMinor = Math.abs(Math.trunc(amountMinor));
  const scale = decimals === 0 ? 1 : 10 ** decimals;
  const integerPart = Math.floor(absMinor / scale);
  const fractionalPart = absMinor % scale;

  const words = integerPart === 0 ? 'CERO' : numberToSpanishWords(integerPart);
  const currencyName = getCurrencyName(currencyIso, integerPart === 1);

  if (decimals === 0) {
    return `SON: ${words} ${currencyName}`;
  }

  return `SON: ${words} CON ${String(fractionalPart).padStart(2, '0')}/100 ${currencyName}`;
}
