import { describe, expect, it } from '@jest/globals';

import {
  formatMinorToInput,
  formatMoneyMinor,
  getCurrencyDecimals,
  parseMajorToMinor,
} from '@/domain/currency';

describe('Catalogo de monedas y unidades menores', () => {
  it('devuelve decimales correctos para monedas con y sin centavos', () => {
    expect(getCurrencyDecimals('PEN')).toBe(2);
    expect(getCurrencyDecimals('USD')).toBe(2);
    expect(getCurrencyDecimals('CLP')).toBe(0);
    expect(getCurrencyDecimals('COP')).toBe(0);
  });

  it('formatea y parsea PEN con 2 decimales al centavo exacto', () => {
    expect(formatMoneyMinor(125000, 'PEN')).toBe('S/ 1,250.00');
    expect(parseMajorToMinor('1250.50', 'PEN')).toBe(125050);
    expect(parseMajorToMinor('19.9', 'PEN')).toBe(1990);
    expect(formatMinorToInput(125050, 'PEN')).toBe('1250.50');
  });

  it('formatea y parsea CLP sin decimales', () => {
    expect(formatMoneyMinor(45000, 'CLP')).toBe('$ 45,000');
    expect(parseMajorToMinor('45000', 'CLP')).toBe(45000);
    expect(formatMinorToInput(45000, 'CLP')).toBe('45000');
  });
});
