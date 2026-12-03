import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockTx = {
  select: jest.fn(),
  insert: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
};

jest.mock('@/database/client', () => ({
  db: {
    transaction: jest.fn(async (fn: (tx: typeof mockTx) => Promise<void>) => fn(mockTx)),
  },
}));

import { importBackupJson, validateBackupPayload } from '@/services/export/backupService';

describe('Fase 4 - Respaldos JSON Versionados y Rollback Transaccional', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rechaza JSON corrupto o versión incompatible antes de tocar SQLite', async () => {
    expect(() => validateBackupPayload('{corrupto')).toThrow('BACKUP_CORRUPT_JSON');
    expect(() =>
      validateBackupPayload(JSON.stringify({ schemaVersion: '9.9.9', modules: {} }))
    ).toThrow('BACKUP_INVALID_SCHEMA');

    await expect(
      importBackupJson('{json-roto', { companyId: 'comp-1', conflictPolicy: 'omitir' })
    ).rejects.toThrow('BACKUP_CORRUPT_JSON');
  });

  it('protege movimientos confirmados y comprobantes emitidos contra sobrescritura', async () => {
    // Secuencia de 13 selects iniciales dentro de importBackupJson
    const selectResults = [
      [], // businessProfiles
      [], // commercialConditions
      [], // categories
      [], // products
      [{ id: 'cli-1' }], // clients existente
      [], // documentSeries
      [], // serviceTemplates
      [], // quotes
      [], // financialAccounts
      [], // cashCategories
      [], // cashSessions
      [{ id: 'mov-1', status: 'CONFIRMADO' }], // cashMovements existente
      [{ id: 'rec-1', status: 'EMITIDO' }], // receipts existente
    ];
    let idx = 0;
    mockTx.select.mockImplementation(() => ({
      from: jest.fn(() => Promise.resolve(selectResults[idx++] ?? [])),
    }));
    mockTx.update.mockImplementation(() => ({
      set: jest.fn(() => ({
        where: jest.fn(() => Promise.resolve()),
      })),
    }));
    mockTx.insert.mockImplementation(() => ({
      values: jest.fn(() => Promise.resolve()),
    }));

    const validEnvelope = JSON.stringify({
      schemaVersion: '1.0.0',
      exportedAtUtc: '2026-12-03T15:00:00Z',
      companyId: 'comp-1',
      currencyIso: 'PEN',
      modules: {
        businessProfiles: [],
        commercialConditions: [],
        categories: [],
        products: [],
        clients: [{ id: 'cli-1', name: 'Cliente Editado' }],
        documentSeries: [],
        serviceTemplates: [],
        quotes: [],
        financialAccounts: [],
        cashCategories: [],
        cashSessions: [],
        cashMovements: [{ id: 'mov-1', amountMinor: 999999 }],
        receipts: [{ id: 'rec-1', totalAmountMinor: 999999, items: [], payments: [] }],
      },
    });

    const summary = await importBackupJson(validEnvelope, {
      companyId: 'comp-1',
      conflictPolicy: 'actualizar',
    });

    expect(summary.updatedMastersCount).toBe(1);
    expect(summary.protectedRecordsCount).toBe(2);
    expect(mockTx.update).toHaveBeenCalledTimes(1); // Solo el cliente maestro; nunca mov-1 ni rec-1
  });
});
