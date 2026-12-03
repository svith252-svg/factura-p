const PESOS_RUC = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2] as const;
const PREFIJOS_RUC = ['10', '15', '17', '20'] as const;

/**
 * Validaciones de documentos peruanos. Debe producir el mismo resultado exacto que
 * PeruDocumentValidator.cs en el backend C#.
 */
export function isValidDni(value: string | null | undefined): boolean {
  if (!value) return false;
  return /^\d{8}$/.test(value);
}

export function isValidRuc(value: string | null | undefined): boolean {
  if (!value || !/^\d{11}$/.test(value)) return false;
  if (!PREFIJOS_RUC.includes(value.slice(0, 2) as (typeof PREFIJOS_RUC)[number])) {
    return false;
  }

  let suma = 0;
  for (let i = 0; i < 10; i++) {
    const digito = Number(value.charAt(i));
    const peso = PESOS_RUC[i] ?? 0;
    suma += digito * peso;
  }

  let verificador = 11 - (suma % 11);
  if (verificador === 10) verificador = 0;
  else if (verificador === 11) verificador = 1;

  return verificador === Number(value.charAt(10));
}

export function isValidMobile(value: string | null | undefined): boolean {
  if (!value || value.trim().length === 0) return false;
  let limpio = value.replace(/\s+/g, '');
  if (limpio.startsWith('+51')) limpio = limpio.slice(3);
  else if (limpio.length === 11 && limpio.startsWith('51')) limpio = limpio.slice(2);
  return /^9\d{8}$/.test(limpio);
}
