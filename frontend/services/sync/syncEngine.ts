import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';

import {
  applyPullBatch,
  getSyncStateValue,
  listPendingMedia,
  listReadyOutbox,
  markMediaFailed,
  markMediaUploaded,
  markOutboxDone,
  markOutboxTerminalError,
  scheduleOutboxRetry,
  type SyncMediaRow,
  type SyncOutboxRow,
  type SyncReconciliationPayload,
} from '@/database/repositories/syncRepository';
import { ApiError, apiRequest, getOrCreateDeviceId } from '@/services/api/apiClient';
import { computeNextRetryIso } from '@/services/sync/backoff';

export interface SyncPushOperationResult {
  idempotencyKey: string;
  entityId: string;
  status: 'APPLIED' | 'ALREADY_PROCESSED' | 'CONFLICT' | 'REJECTED_VALIDATION';
  serverVersion: number;
  reconciliation?: SyncReconciliationPayload | null;
  errorCode: string | null;
  errorMessage: string | null;
}

export interface SyncPushResponseDto {
  serverTimestampUtc: string;
  results: SyncPushOperationResult[];
}

export interface SyncPullResponseDto {
  serverTimestampUtc: string;
  hasMore: boolean;
  nextCursorUtc: string;
  nextCursorId: string | null;
  changes: Parameters<typeof applyPullBatch>[1];
}

export interface SyncCycleDeps {
  companyId: string;
  now?: () => Date;
  getDeviceId?: () => Promise<string>;
  listPendingMedia?: () => Promise<SyncMediaRow[]>;
  uploadMediaFile?: (item: SyncMediaRow) => Promise<string>;
  markMediaUploaded?: typeof markMediaUploaded;
  markMediaFailed?: typeof markMediaFailed;
  listReadyOutbox?: (nowIso: string, limit?: number) => Promise<SyncOutboxRow[]>;
  pushOperations?: (payload: {
    deviceId: string;
    clientTimestampUtc: string;
    operations: Array<{
      idempotencyKey: string;
      entityType: string;
      entityId: string;
      operation: string;
      baseVersion: number;
      createdAtUtc: string;
      payload: unknown;
    }>;
  }) => Promise<SyncPushResponseDto>;
  markOutboxDone?: typeof markOutboxDone;
  markOutboxTerminalError?: typeof markOutboxTerminalError;
  scheduleOutboxRetry?: typeof scheduleOutboxRetry;
  getSyncStateValue?: typeof getSyncStateValue;
  pullPage?: (cursor: string, afterId: string | null, limit: number) => Promise<SyncPullResponseDto>;
  applyPullBatch?: typeof applyPullBatch;
}

async function defaultUploadMediaFile(item: SyncMediaRow): Promise<string> {
  const extMatch = item.localUri.match(/\.([a-zA-Z0-9]+)(\?.*)?$/);
  const ext = extMatch?.[1]?.toLowerCase() ?? 'jpg';
  const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';

  const formData = new FormData();
  formData.append('folder', item.folder);
  formData.append('file', {
    uri: item.localUri,
    name: `${item.id}.${ext}`,
    type: mime,
  } as unknown as Blob);

  const response = await apiRequest<{ url: string }>('/media/upload', {
    method: 'POST',
    formData,
  });
  return response.url;
}

export async function runSyncCycle(deps: SyncCycleDeps): Promise<{
  pushedCount: number;
  pulledBatches: number;
  errorMessage: string | null;
  reconciledReceipts: Array<{ receiptId: string; fullNumber: string }>;
}> {
  const nowFn = deps.now ?? (() => new Date());
  const nowIso = nowFn().toISOString();
  const getDeviceId = deps.getDeviceId ?? getOrCreateDeviceId;
  const fetchPendingMedia = deps.listPendingMedia ?? listPendingMedia;
  const uploadMedia = deps.uploadMediaFile ?? defaultUploadMediaFile;
  const onMediaUploaded = deps.markMediaUploaded ?? markMediaUploaded;
  const onMediaFailed = deps.markMediaFailed ?? markMediaFailed;
  const fetchOutbox = deps.listReadyOutbox ?? listReadyOutbox;
  const sendPush =
    deps.pushOperations ??
    ((body) => apiRequest<SyncPushResponseDto>('/sync/push', { method: 'POST', body }));
  const onOutboxDone = deps.markOutboxDone ?? markOutboxDone;
  const onOutboxTerminal = deps.markOutboxTerminalError ?? markOutboxTerminalError;
  const onOutboxRetry = deps.scheduleOutboxRetry ?? scheduleOutboxRetry;
  const readSyncState = deps.getSyncStateValue ?? getSyncStateValue;
  const fetchPull =
    deps.pullPage ??
    ((cursor, afterId, limit) => {
      const qs = new URLSearchParams({ cursor, limit: String(limit) });
      if (afterId) qs.set('afterId', afterId);
      return apiRequest<SyncPullResponseDto>(`/sync/pull?${qs.toString()}`);
    });
  const persistPull = deps.applyPullBatch ?? applyPullBatch;

  // 1. Subida diferida de imagenes pendientes antes del push.
  const mediaItems = await fetchPendingMedia();
  for (const media of mediaItems) {
    try {
      const remoteUrl = await uploadMedia(media);
      await onMediaUploaded(media.id, media.entityType, media.entityId, media.fieldName, remoteUrl, nowFn().toISOString());
    } catch (error) {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        await onMediaFailed(media.id, media.retryCount + 1, error.message, nowFn().toISOString());
      } else {
        return {
          pushedCount: 0,
          pulledBatches: 0,
          errorMessage: error instanceof Error ? error.message : 'Error de red al subir archivos.',
          reconciledReceipts: [],
        };
      }
    }
  }

  // 2. Push de operaciones listas en sync_outbox.
  let pushedCount = 0;
  const reconciledReceipts: Array<{ receiptId: string; fullNumber: string }> = [];
  const ready = await fetchOutbox(nowIso, 50);
  if (ready.length > 0) {
    const deviceId = await getDeviceId();
    try {
      const pushResponse = await sendPush({
        deviceId,
        clientTimestampUtc: nowFn().toISOString(),
        operations: ready.map((op) => ({
          idempotencyKey: op.idempotencyKey,
          entityType: op.entityType,
          entityId: op.entityId,
          operation: op.operation,
          baseVersion: op.baseVersion,
          createdAtUtc: op.createdAtUtc,
          payload: JSON.parse(op.payloadJson) as unknown,
        })),
      });

      const byKey = new Map(ready.map((op) => [op.idempotencyKey, op]));
      for (const res of pushResponse.results) {
        const op = byKey.get(res.idempotencyKey);
        if (!op) continue;

        if (res.status === 'APPLIED' || res.status === 'ALREADY_PROCESSED') {
          await onOutboxDone(
            op.idempotencyKey,
            op.entityType,
            op.entityId,
            res.serverVersion,
            nowFn().toISOString(),
            res.reconciliation
          );
          if (op.entityType === 'Receipt' && res.reconciliation?.fullNumber) {
            reconciledReceipts.push({
              receiptId: op.entityId,
              fullNumber: res.reconciliation.fullNumber,
            });
          }
          pushedCount++;
        } else if (res.status === 'CONFLICT') {
          await onOutboxTerminal(
            op.idempotencyKey,
            op.entityType,
            op.entityId,
            'CONFLICT',
            res.errorCode ?? 'VERSION_CONFLICT',
            res.errorMessage ?? 'Conflicto de versión con el servidor.',
            nowFn().toISOString()
          );
        } else {
          await onOutboxTerminal(
            op.idempotencyKey,
            op.entityType,
            op.entityId,
            'FAILED',
            res.errorCode ?? 'REJECTED_VALIDATION',
            res.errorMessage ?? 'El servidor rechazó la operación por validación.',
            nowFn().toISOString()
          );
        }
      }
    } catch (error) {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 401) {
        for (const op of ready) {
          await onOutboxTerminal(
            op.idempotencyKey,
            op.entityType,
            op.entityId,
            'FAILED',
            error.errorCode,
            error.message,
            nowFn().toISOString()
          );
        }
        return { pushedCount, pulledBatches: 0, errorMessage: error.message, reconciledReceipts };
      }

      const currentNow = nowFn();
      const message = error instanceof Error ? error.message : 'Sin conexión con el servidor.';
      for (const op of ready) {
        const nextRetryCount = op.retryCount + 1;
        await onOutboxRetry(
          op.idempotencyKey,
          nextRetryCount,
          computeNextRetryIso(nextRetryCount, currentNow.getTime()),
          'NETWORK_OR_SERVER_ERROR',
          message,
          currentNow.toISOString()
        );
      }
      return { pushedCount, pulledBatches: 0, errorMessage: message, reconciledReceipts };
    }
  }

  // 3. Pull incremental paginado por cursor UTC.
  let pulledBatches = 0;
  let cursor = (await readSyncState('pull_cursor_utc')) || '1970-01-01T00:00:00.000Z';
  let afterId = (await readSyncState('pull_cursor_id')) || null;

  try {
    let hasMore = true;
    while (hasMore) {
      const pull = await fetchPull(cursor, afterId, 200);
      await persistPull(
        deps.companyId,
        pull.changes,
        pull.nextCursorUtc,
        pull.nextCursorId,
        nowFn().toISOString()
      );
      pulledBatches++;
      cursor = pull.nextCursorUtc;
      afterId = pull.nextCursorId;
      hasMore = pull.hasMore;
    }
  } catch (error) {
    return {
      pushedCount,
      pulledBatches,
      errorMessage: error instanceof Error ? error.message : 'Error al descargar cambios del servidor.',
      reconciledReceipts,
    };
  }

  return { pushedCount, pulledBatches, errorMessage: null, reconciledReceipts };
}

export function attachSyncListeners(handlers: {
  onConnectivityChange: (isConnected: boolean) => void;
  onForeground: () => void;
}): () => void {
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let lastConnected: boolean | null = null;

  const unsubscribeNet = NetInfo.addEventListener((state) => {
    const connected = Boolean(state.isConnected && state.isInternetReachable !== false);
    handlers.onConnectivityChange(connected);
    if (connected && lastConnected !== true) {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        handlers.onForeground();
      }, 2_000);
    }
    lastConnected = connected;
  });

  let currentAppState: string = AppState.currentState ?? 'active';
  const subApp = AppState.addEventListener('change', (nextState) => {
    if (currentAppState !== 'active' && nextState === 'active') {
      handlers.onForeground();
    }
    currentAppState = nextState;
  });

  return () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    unsubscribeNet();
    subApp.remove();
  };
}
