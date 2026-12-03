import { describe, expect, it } from '@jest/globals';

import { isValidDni, isValidMobile, isValidRuc } from '@/domain/validation/peruDocuments';

describe('Validaciones de documentos peruanos (paridad con C#)', () => {
  it('valida DNI de 8 digitos', () => {
    expect(isValidDni('45678912')).toBe(true);
    expect(isValidDni('00000000')).toBe(true);
    expect(isValidDni('1234567')).toBe(false);
    expect(isValidDni('123456789')).toBe(false);
    expect(isValidDni('4567891A')).toBe(false);
    expect(isValidDni(null)).toBe(false);
  });

  it('valida RUC con prefijos validos y Modulo 11', () => {
    expect(isValidRuc('20601234565')).toBe(true);
    expect(isValidRuc('20100070970')).toBe(true);
    expect(isValidRuc('10456789124')).toBe(true);
    expect(isValidRuc('20100070971')).toBe(false);
    expect(isValidRuc('30100070970')).toBe(false);
    expect(isValidRuc('2010007097')).toBe(false);
    expect(isValidRuc(null)).toBe(false);
  });

  it('valida celular peruano de 9 digitos iniciando en 9', () => {
    expect(isValidMobile('987654321')).toBe(true);
    expect(isValidMobile('+51 987 654 321')).toBe(true);
    expect(isValidMobile('51987654321')).toBe(true);
    expect(isValidMobile('887654321')).toBe(false);
    expect(isValidMobile('98765432')).toBe(false);
    expect(isValidMobile(null)).toBe(false);
  });
});
