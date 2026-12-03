import { describe, expect, it, jest } from '@jest/globals';

jest.mock('@/database/client', () => ({
  db: {},
}));

import {
  buildDemoRoofDrywallQuoteSpec,
  DEMO_DISCREPANCY_NOTICE,
} from '@/services/demo/demoSeeder';

describe('Fase 4 - Datos Demo Techo Termoacústico + Drywall', () => {
  it('calcula exactamente S/ 13,407.00 real vs S/ 13,207.00 referencia con diferencia +S/ 200.00 de transporte', () => {
    const spec = buildDemoRoofDrywallQuoteSpec();

    expect(spec.dimensions.find((d) => d.key === 'ancho')?.value).toBe(7.0);
    expect(spec.dimensions.find((d) => d.key === 'largo')?.value).toBe(6.7);
    expect(spec.dimensions.find((d) => d.key === 'altura')?.value).toBe(2.5);
    expect(spec.dimensions.find((d) => d.key === 'area_techo')?.value).toBe(46.9);
    expect(spec.dimensions.find((d) => d.key === 'area_drywall')?.value).toBe(45.0);

    expect(spec.materialsTotalMinor).toBe(643_200);
    expect(spec.laborTotalMinor).toBe(677_500);
    expect(spec.referenceTotalMinor).toBe(1_320_700);
    expect(spec.transportDeltaMinor).toBe(20_000);
    expect(spec.financials.totalFinalMinor).toBe(1_340_700);
    expect(spec.financials.totalFinalMinor - spec.referenceTotalMinor).toBe(spec.transportDeltaMinor);
    expect(spec.discrepancyNotice).toBe(DEMO_DISCREPANCY_NOTICE);
  });
});
