import { describe, expect, it, jest } from '@jest/globals';

// Evita cargar el cliente nativo de SQLite al importar tipos/funciones de syncEngine en Jest.
jest.mock('@/database/client', () => ({
  db: {},
  runDatabaseMigrations: jest.fn(),
}));
jest.mock('@react-native-community/netinfo', () => ({
  addEventListener: jest.fn(() => jest.fn()),
}));

import {
  markMediaUploaded,
  markOutboxDone,
  markOutboxTerminalError,
  scheduleOutboxRetry,
  type applyPullBatch,
} from '@/database/repositories/syncRepository';
import { ApiError } from '@/services/api/apiClient';
import { getBackoffDelayMs, SYNC_BACKOFF_DELAYS_MS } from '@/services/sync/backoff';
import { runSyncCycle, stopActiveSyncCycle, type SyncPullResponseDto } from '@/services/sync/syncEngine';

describe('Motor de sincronizacion Offline-First', () => {
  it('calcula backoff exponencial exacto: 5s, 15s, 45s, 2m, 5m', () => {
    expect(SYNC_BACKOFF_DELAYS_MS).toEqual([5000, 15000, 45000, 120000, 300000]);
    expect(getBackoffDelayMs(1)).toBe(5000);
    expect(getBackoffDelayMs(2)).toBe(15000);
    expect(getBackoffDelayMs(3)).toBe(45000);
    expect(getBackoffDelayMs(4)).toBe(120000);
    expect(getBackoffDelayMs(5)).toBe(300000);
    expect(getBackoffDelayMs(10)).toBe(300000);
  });

  it('sube media pendiente antes de enviar push y maneja APPLIED/ALREADY_PROCESSED/CONFLICT/REJECTED', async () => {
    const order: string[] = [];
    const mockMarkMediaUploaded = jest.fn<typeof markMediaUploaded>(async () => {
      order.push('media_uploaded');
    });
    const mockMarkOutboxDone = jest.fn<typeof markOutboxDone>(async () => {
      order.push('outbox_done');
    });
    const mockMarkOutboxTerminalError = jest.fn<typeof markOutboxTerminalError>(async () => {
      order.push('outbox_terminal');
    });
    const mockApplyPullBatch = jest.fn<typeof applyPullBatch>(async () => {
      order.push('pull_applied');
    });

    const emptyPull: SyncPullResponseDto = {
      serverTimestampUtc: '2026-12-03T15:00:00.000Z',
      hasMore: false,
      nextCursorUtc: '2026-12-03T15:00:00.000Z',
      nextCursorId: null,
      changes: {
        businessProfiles: [],
        commercialConditions: [],
        categories: [],
        products: [],
        clients: [],
        documentSeries: [],
      },
    };

    const result = await runSyncCycle({
      companyId: '01940000-0000-7000-8000-000000000001',
      now: () => new Date('2026-12-03T15:00:00.000Z'),
      getDeviceId: async () => 'device-1',
      listPendingMedia: async () => [
        {
          id: 'media-1',
          entityType: 'BusinessProfile',
          entityId: 'bp-1',
          fieldName: 'logoUrl',
          folder: 'logos',
          localUri: 'file:///logo.png',
          remoteUrl: null,
          status: 'PENDING',
          retryCount: 0,
          errorMessage: null,
          createdAtUtc: '2026-12-03T14:59:00.000Z',
          updatedAtUtc: '2026-12-03T14:59:00.000Z',
        },
      ],
      uploadMediaFile: async () => {
        order.push('media_http');
        return '/uploads/logos/abc.png';
      },
      markMediaUploaded: mockMarkMediaUploaded,
      listReadyOutbox: async () => [
        {
          idempotencyKey: 'k1',
          entityType: 'Client',
          entityId: 'c1',
          operation: 'UPSERT',
          baseVersion: 0,
          payloadJson: '{"name":"C1"}',
          status: 'PENDING',
          retryCount: 0,
          nextRetryAtUtc: null,
          errorCode: null,
          errorMessage: null,
          createdAtUtc: '2026-12-03T14:59:00.000Z',
          updatedAtUtc: '2026-12-03T14:59:00.000Z',
        },
        {
          idempotencyKey: 'k2',
          entityType: 'Client',
          entityId: 'c2',
          operation: 'UPSERT',
          baseVersion: 1,
          payloadJson: '{"name":"C2"}',
          status: 'PENDING',
          retryCount: 0,
          nextRetryAtUtc: null,
          errorCode: null,
          errorMessage: null,
          createdAtUtc: '2026-12-03T14:59:01.000Z',
          updatedAtUtc: '2026-12-03T14:59:01.000Z',
        },
        {
          idempotencyKey: 'k3',
          entityType: 'Client',
          entityId: 'c3',
          operation: 'UPSERT',
          baseVersion: 0,
          payloadJson: '{"name":""}',
          status: 'PENDING',
          retryCount: 0,
          nextRetryAtUtc: null,
          errorCode: null,
          errorMessage: null,
          createdAtUtc: '2026-12-03T14:59:02.000Z',
          updatedAtUtc: '2026-12-03T14:59:02.000Z',
        },
      ],
      pushOperations: async () => {
        order.push('push_http');
        return {
          serverTimestampUtc: '2026-12-03T15:00:00.000Z',
          results: [
            { idempotencyKey: 'k1', entityId: 'c1', status: 'ALREADY_PROCESSED', serverVersion: 1, errorCode: null, errorMessage: null },
            { idempotencyKey: 'k2', entityId: 'c2', status: 'CONFLICT', serverVersion: 0, errorCode: 'VERSION_CONFLICT', errorMessage: 'Conflicto' },
            { idempotencyKey: 'k3', entityId: 'c3', status: 'REJECTED_VALIDATION', serverVersion: 0, errorCode: 'VALIDATION_ERROR', errorMessage: 'Nombre obligatorio' },
          ],
        };
      },
      markOutboxDone: mockMarkOutboxDone,
      markOutboxTerminalError: mockMarkOutboxTerminalError,
      getSyncStateValue: async () => null,
      pullPage: async () => emptyPull,
      applyPullBatch: mockApplyPullBatch,
    });

    expect(result.errorMessage).toBeNull();
    expect(result.pushedCount).toBe(1);
    expect(result.pulledBatches).toBe(1);
    expect(order.slice(0, 3)).toEqual(['media_http', 'media_uploaded', 'push_http']);
    expect(mockMarkOutboxDone).toHaveBeenCalledWith('k1', 'Client', 'c1', 1, expect.any(String), undefined);
    expect(mockMarkOutboxTerminalError).toHaveBeenCalledWith('k2', 'Client', 'c2', 'CONFLICT', 'VERSION_CONFLICT', 'Conflicto', expect.any(String));
    expect(mockMarkOutboxTerminalError).toHaveBeenCalledWith('k3', 'Client', 'c3', 'FAILED', 'VALIDATION_ERROR', 'Nombre obligatorio', expect.any(String));
  });

  it('no reintenta en bucle errores HTTP 4xx y agenda backoff en errores de red/5xx', async () => {
    const mockMarkOutboxTerminalError = jest.fn<typeof markOutboxTerminalError>(async () => {});
    const mockScheduleOutboxRetry = jest.fn<typeof scheduleOutboxRetry>(async () => {});

    const readyOp = {
      idempotencyKey: 'k4',
      entityType: 'Client',
      entityId: 'c4',
      operation: 'UPSERT',
      baseVersion: 0,
      payloadJson: '{"name":"C4"}',
      status: 'PENDING',
      retryCount: 1,
      nextRetryAtUtc: null,
      errorCode: null,
      errorMessage: null,
      createdAtUtc: '2026-12-03T14:59:00.000Z',
      updatedAtUtc: '2026-12-03T14:59:00.000Z',
    };

    const res4xx = await runSyncCycle({
      companyId: 'comp-1',
      listPendingMedia: async () => [],
      listReadyOutbox: async () => [readyOp],
      getDeviceId: async () => 'dev-1',
      pushOperations: async () => {
        throw new ApiError(403, 'FORBIDDEN', 'Sin permisos');
      },
      markOutboxTerminalError: mockMarkOutboxTerminalError,
      scheduleOutboxRetry: mockScheduleOutboxRetry,
    });

    expect(res4xx.errorMessage).toBe('Sin permisos');
    expect(mockMarkOutboxTerminalError).toHaveBeenCalledWith('k4', 'Client', 'c4', 'FAILED', 'FORBIDDEN', 'Sin permisos', expect.any(String));
    expect(mockScheduleOutboxRetry).not.toHaveBeenCalled();

    const nowMs = Date.parse('2026-12-03T15:00:00.000Z');
    const res5xx = await runSyncCycle({
      companyId: 'comp-1',
      now: () => new Date(nowMs),
      listPendingMedia: async () => [],
      listReadyOutbox: async () => [readyOp],
      getDeviceId: async () => 'dev-1',
      pushOperations: async () => {
        throw new ApiError(503, 'HTTP_503', 'Servicio no disponible');
      },
      markOutboxTerminalError: mockMarkOutboxTerminalError,
      scheduleOutboxRetry: mockScheduleOutboxRetry,
    });

    expect(res5xx.errorMessage).toBe('Servicio no disponible');
    expect(mockScheduleOutboxRetry).toHaveBeenCalledWith(
      'k4',
      2,
      new Date(nowMs + 15000).toISOString(),
      'NETWORK_OR_SERVER_ERROR',
      'Servicio no disponible',
      new Date(nowMs).toISOString()
    );
  });

  it('detiene el pull pendiente antes de aplicar cambios locales al cerrar sesion', async () => {
    let beginPull!: () => void;
    let finishPull!: (response: SyncPullResponseDto) => void;
    const pullStarted = new Promise<void>((resolve) => {
      beginPull = resolve;
    });
    const pendingPull = new Promise<SyncPullResponseDto>((resolve) => {
      finishPull = resolve;
    });
    const applyPull = jest.fn<typeof applyPullBatch>(async () => {});

    const sync = runSyncCycle({
      companyId: 'company-1',
      listPendingMedia: async () => [],
      listReadyOutbox: async () => [],
      getSyncStateValue: async () => null,
      pullPage: async () => {
        beginPull();
        return pendingPull;
      },
      applyPullBatch: applyPull,
    });

    await pullStarted;
    const stopping = stopActiveSyncCycle();
    finishPull({
      serverTimestampUtc: '2026-12-03T15:00:00.000Z',
      hasMore: false,
      nextCursorUtc: '2026-12-03T15:00:00.000Z',
      nextCursorId: null,
      changes: {
        businessProfiles: [],
        commercialConditions: [],
        categories: [],
        products: [],
        clients: [],
        documentSeries: [],
      },
    });

    await Promise.all([sync, stopping]);
    expect(applyPull).not.toHaveBeenCalled();
  });
});
