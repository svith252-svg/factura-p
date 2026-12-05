import * as DocumentPicker from 'expo-document-picker';
import * as Linking from 'expo-linking';
import * as Print from 'expo-print';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, Text, TextInput, View } from 'react-native';
import { uuidv7 } from 'uuidv7';

import { TenantLoading, TenantMessage, TenantPage, TenantPanel, formatDate, formatMinor } from '@/components/tenant/TenantPage';
import { ResponsiveTable } from '@/components/tenant/ResponsiveTable';
import type { ResponsiveTableColumn } from '@/components/tenant/ResponsiveTable.types';
import { apiRequest, apiRequestFile } from '@/services/api/apiClient';
import { appendUpload } from '@/services/api/appendUpload';
import { downloadFile } from '@/services/api/downloadFile';
import type { BatchImportResult, PagedResult, ReceiptRecord } from '@/services/api/contracts';

type ReceiptTab = 'boletas' | 'masiva' | 'nc' | 'sunat';
type ReceiptAction = { kind: 'credit' | 'void'; receipt: ReceiptRecord } | null;

const tabs: Array<{ key: ReceiptTab; title: string }> = [
  { key: 'boletas', title: 'Boletas / Facturas' },
  { key: 'masiva', title: 'Emisión masiva' },
  { key: 'nc', title: 'Notas de crédito' },
  { key: 'sunat', title: 'SUNAT' },
];

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character] ?? character;
  });
}

export default function TenantReceipts() {
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ message: string; tone: 'success' | 'error' | 'warning' } | null>(null);
  const [tab, setTab] = useState<ReceiptTab>('boletas');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'accepted' | 'sending' | 'review'>('all');
  const [action, setAction] = useState<ReceiptAction>(null);
  const [reason, setReason] = useState('');
  const [reasonCode, setReasonCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [importResult, setImportResult] = useState<BatchImportResult | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await apiRequest<PagedResult<ReceiptRecord>>('/receipts?page=1&pageSize=200');
      setReceipts(page.items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudieron cargar los comprobantes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('es-PE');
    return receipts
      .filter((receipt) => {
        if (tab === 'nc') return receipt.documentType === 'NOTA_CREDITO';
        if (tab === 'sunat') return !['ACEPTADO_FISCAL', 'NO_APLICA'].includes(receipt.taxStatus);
        if (tab === 'masiva') return receipt.documentType !== 'NOTA_CREDITO';
        return ['BOLETA', 'FACTURA'].includes(receipt.documentType);
      })
      .filter((receipt) => tab !== 'sunat' || statusFilter === 'all' ||
        (statusFilter === 'accepted' && receipt.taxStatus === 'ACEPTADO_FISCAL') ||
        (statusFilter === 'sending' && ['ENVIANDO', 'PENDIENTE_ENVIO', 'PENDIENTE_SYNC', 'PENDIENTE_EMISION_OFICIAL'].includes(receipt.taxStatus)) ||
        (statusFilter === 'review' && ['OBSERVADO_FISCAL', 'RECHAZADO_FISCAL', 'FALLIDO'].includes(receipt.taxStatus)))
      .filter((receipt) =>
        !needle ||
        `${receipt.fullNumber ?? receipt.localReceiptCode} ${receipt.clientName} ${receipt.clientDocumentNumber ?? ''} ${receipt.documentType}`
          .toLocaleLowerCase('es-PE')
          .includes(needle),
      );
  }, [query, receipts, statusFilter, tab]);

  const retryFiscal = async (receipt: ReceiptRecord) => {
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`/receipts/${encodeURIComponent(receipt.id)}/retry-sunat`, { method: 'POST' });
      setNotice({ message: 'Reintento fiscal encolado.', tone: 'success' });
      await load();
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo reintentar el envío.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const printReceipt = async (receipt: ReceiptRecord) => {
    const rows = receipt.items
      .map((item) => `<tr><td>${escapeHtml(item.description)}</td><td>${item.quantity}</td><td>${escapeHtml(formatMinor(item.lineTotalMinor, receipt.currencyIso))}</td></tr>`)
      .join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{font:14px Arial,sans-serif;margin:32px;color:#0f172a}h1{font-size:20px}table{width:100%;border-collapse:collapse;margin-top:24px}th,td{text-align:left;padding:9px;border-bottom:1px solid #e2e8f0}.total{text-align:right;font-weight:bold;margin-top:24px}@media print{body{margin:0}thead{display:table-header-group}tr{break-inside:avoid}}</style></head><body><h1>${escapeHtml(receipt.documentType.replaceAll('_', ' '))} ${escapeHtml(receipt.fullNumber ?? receipt.localReceiptCode)}</h1><p>${escapeHtml(receipt.clientName)} · ${escapeHtml(formatDate(receipt.issuedAtUtc))}</p><table><thead><tr><th>Detalle</th><th>Cantidad</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table><p class="total">Total: ${escapeHtml(formatMinor(receipt.totalAmountMinor, receipt.currencyIso))}</p></body></html>`;
    setBusy(true);
    try {
      await Print.printAsync({ html });
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo abrir la impresión.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const downloadReceiptFile = async (receipt: ReceiptRecord, type: 'xml' | 'cdr') => {
    setBusy(true);
    setNotice(null);
    try {
      const file = await apiRequestFile(`/receipts/${encodeURIComponent(receipt.id)}/files/${type}`);
      await downloadFile(file.blob, file.fileName);
      setNotice({ message: `${type.toUpperCase()} descargado.`, tone: 'success' });
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo descargar el archivo.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const deliverReceipt = async (receipt: ReceiptRecord) => {
    setBusy(true);
    setNotice(null);
    try {
      const result = await apiRequest<{ shareUrl: string }>(`/receipts/${encodeURIComponent(receipt.id)}/deliver`, {
        method: 'POST',
        body: { channel: 'WHATSAPP' },
      });
      await Linking.openURL(result.shareUrl);
      setNotice({ message: 'Se abrió el enlace temporal del comprobante.', tone: 'success' });
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo compartir el comprobante.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const submitAction = async () => {
    if (!action) return;
    setBusy(true);
    setNotice(null);
    try {
      if (action.kind === 'credit') {
        await apiRequest(`/receipts/${encodeURIComponent(action.receipt.id)}/credit-note`, {
          method: 'POST',
          headers: { 'Idempotency-Key': uuidv7() },
          body: {
            documentSeriesId: null,
            creditNoteReasonCode: reasonCode.trim(),
            creditNoteReasonDescription: reason.trim(),
            refundCashNow: false,
            refundAccountId: null,
            refundCashSessionId: null,
            partialAmountMinor: null,
          },
        });
      } else {
        await apiRequest(`/receipts/${encodeURIComponent(action.receipt.id)}/void`, {
          method: 'POST',
          body: { voidReason: reason.trim() },
        });
      }
      setNotice({ message: action.kind === 'credit' ? 'Nota de crédito emitida.' : 'Comprobante dado de baja.', tone: 'success' });
      setAction(null);
      setReason('');
      setReasonCode('');
      await load();
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo completar la operación.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const importFile = async () => {
    setNotice(null);
    setImportResult(null);
    try {
      const selection = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (selection.canceled) return;
      const file = selection.assets[0];
      if (!file) throw new Error('No se pudo leer el archivo seleccionado.');
      const body = new FormData();
      appendUpload(body, file);
      setBusy(true);
      const result = await apiRequest<BatchImportResult>('/receipts/batch-import', {
        method: 'POST',
        formData: body,
      });
      setImportResult(result);
      setNotice({
        message: `${result.enqueuedRows} fila(s) encolada(s); ${result.failedRows} fila(s) requieren corrección.`,
        tone: result.failedRows > 0 ? 'warning' : 'success',
      });
      await load();
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo importar el archivo.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const columns: ResponsiveTableColumn<ReceiptRecord>[] = [
    {
      key: 'number',
      title: 'Comprobante',
      render: (receipt) => (
        <View className="gap-0.5">
          <Text className="text-sm font-semibold text-slate-900">{receipt.fullNumber ?? receipt.localReceiptCode}</Text>
          <Text className="text-xs text-slate-500">{receipt.documentType.replaceAll('_', ' ')}</Text>
        </View>
      ),
    },
    {
      key: 'client',
      title: 'Cliente',
      render: (receipt) => <Text className="text-sm text-slate-700">{receipt.clientName}</Text>,
    },
    {
      key: 'issued',
      title: 'Emisión',
      render: (receipt) => <Text className="text-sm text-slate-600">{formatDate(receipt.issuedAtUtc)}</Text>,
    },
    {
      key: 'total',
      title: 'Total',
      render: (receipt) => <Text className="text-sm font-semibold text-slate-800">{formatMinor(receipt.totalAmountMinor, receipt.currencyIso)}</Text>,
    },
    {
      key: 'sunat',
      title: 'SUNAT',
      render: (receipt) => (
        <View className="gap-1">
          <Text className="text-sm font-medium text-slate-700">{receipt.taxStatus.replaceAll('_', ' ')}</Text>
          {receipt.sunatHumanMessage ? <Text className="max-w-64 text-xs text-slate-500">{receipt.sunatHumanMessage}</Text> : null}
        </View>
      ),
    },
    {
      key: 'actions',
      title: 'Acciones',
      render: (receipt) => (
        <View className="flex-row flex-wrap gap-2">
          <ActionButton title="Imprimir" disabled={busy} onPress={() => void printReceipt(receipt)} />
          {receipt.xmlUrl ? <ActionButton title="XML" disabled={busy} onPress={() => void downloadReceiptFile(receipt, 'xml')} /> : null}
          {receipt.cdrUrl ? <ActionButton title="CDR" disabled={busy} onPress={() => void downloadReceiptFile(receipt, 'cdr')} /> : null}
          <ActionButton title="Compartir" disabled={busy} onPress={() => void deliverReceipt(receipt)} />
          {!['ACEPTADO_FISCAL', 'ENVIANDO'].includes(receipt.taxStatus) ? (
            <ActionButton title="Reintentar SUNAT" disabled={busy} onPress={() => void retryFiscal(receipt)} />
          ) : null}
          {receipt.status === 'EMITIDO' && ['BOLETA', 'FACTURA'].includes(receipt.documentType) ? (
            <ActionButton title="Nota de crédito" disabled={busy} onPress={() => {
              setReason('');
              setReasonCode('');
              setAction({ kind: 'credit', receipt });
            }} />
          ) : null}
          {receipt.status === 'EMITIDO' && !['BOLETA', 'FACTURA', 'NOTA_CREDITO'].includes(receipt.documentType) ? (
            <ActionButton title="Dar de baja" disabled={busy} onPress={() => {
              setReason('');
              setAction({ kind: 'void', receipt });
            }} />
          ) : null}
        </View>
      ),
    },
  ];

  return (
    <TenantPage eyebrow="Operación diaria" title="Comprobantes" description="Consulta estados fiscales, imprime y gestiona acciones permitidas.">
      {error ? <TenantMessage tone="error">{error}</TenantMessage> : null}
      {notice ? <TenantMessage tone={notice.tone}>{notice.message}</TenantMessage> : null}
      <View className="flex-row flex-wrap gap-2">
        {tabs.map((item) => (
          <Pressable
            key={item.key}
            accessibilityState={{ selected: tab === item.key }}
            onPress={() => setTab(item.key)}
            className={`rounded-full border px-3 py-2 ${tab === item.key ? 'border-blue-700 bg-blue-50' : 'border-slate-200 bg-white'}`}>
            <Text className={`text-xs font-semibold ${tab === item.key ? 'text-blue-800' : 'text-slate-600'}`}>{item.title}</Text>
          </Pressable>
        ))}
      </View>
      <TenantPanel title={tab === 'nc' ? 'Notas de crédito' : tab === 'sunat' ? 'Estados SUNAT' : tab === 'masiva' ? 'Emisión masiva' : 'Boletas y facturas'}>
        {tab === 'masiva' ? (
          <View className="gap-3">
            <Text className="text-sm leading-5 text-slate-500">
              Importa un CSV o XLSX. Las filas válidas crean comprobantes y los dejan en la cola SUNAT.
            </Text>
            <Pressable disabled={busy} onPress={() => void importFile()} className="self-start rounded-xl bg-blue-700 px-4 py-3 disabled:opacity-60">
              <Text className="font-semibold text-white">{busy ? 'Procesando…' : 'Seleccionar archivo'}</Text>
            </Pressable>
            {importResult ? (
              <View className="gap-2">
                <Text className="text-sm font-semibold text-slate-800">
                  Filas: {importResult.totalRows} · Encoladas: {importResult.enqueuedRows} · Rechazadas: {importResult.failedRows}
                </Text>
                {importResult.rows.map((row) => (
                  <Text key={`${row.rowNumber}-${row.receiptId ?? row.status}`} className="text-xs text-slate-600">
                    Fila {row.rowNumber}: {row.status === 'QUEUED' ? 'Encolada' : 'Rechazada'} · {row.receiptNumber ?? row.error ?? 'Envío fiscal asíncrono pendiente'}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
        <TextInput
          accessibilityLabel="Buscar por número, cliente o documento"
          onChangeText={setQuery}
          placeholder="Buscar por número, cliente o documento"
          value={query}
          className="rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-slate-900"
        />
        {tab === 'sunat' ? (
          <View className="flex-row flex-wrap gap-2">
            {([
              ['all', 'Todos'],
              ['accepted', 'Aceptados'],
              ['sending', 'Enviando'],
              ['review', 'Requieren revisión'],
            ] as const).map(([key, title]) => (
              <Pressable key={key} onPress={() => setStatusFilter(key)} className={`rounded-full px-3 py-2 ${statusFilter === key ? 'bg-slate-800' : 'bg-slate-100'}`}>
                <Text className={`text-xs font-medium ${statusFilter === key ? 'text-white' : 'text-slate-600'}`}>{title}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {loading && receipts.length === 0 ? <TenantLoading label="Cargando comprobantes…" /> : null}
        {!loading || receipts.length > 0 ? (
          <ResponsiveTable
            rows={visible}
            columns={columns}
            getRowKey={(receipt) => receipt.id}
            label="Comprobantes"
            emptyMessage="No hay comprobantes en esta vista."
          />
        ) : null}
      </TenantPanel>
      <Modal visible={Boolean(action)} transparent animationType="fade" onRequestClose={() => setAction(null)}>
        <View className="flex-1 items-center justify-center bg-black/40 p-5">
          <View className="w-full max-w-lg gap-4 rounded-2xl bg-white p-5">
            <Text className="text-lg font-bold text-slate-900">
              {action?.kind === 'credit' ? 'Emitir nota de crédito' : 'Dar de baja comprobante'}
            </Text>
            <Text className="text-sm text-slate-500">{action?.receipt.fullNumber ?? action?.receipt.localReceiptCode}</Text>
            {action?.kind === 'credit' ? (
              <TextInput accessibilityLabel="Código de motivo SUNAT" onChangeText={setReasonCode} placeholder="Código de motivo SUNAT" value={reasonCode} className="rounded-xl border border-slate-300 px-3.5 py-3" />
            ) : null}
            <TextInput
              accessibilityLabel={action?.kind === 'credit' ? 'Descripción del motivo' : 'Motivo de baja'}
              maxLength={500}
              multiline
              onChangeText={setReason}
              placeholder={action?.kind === 'credit' ? 'Descripción del motivo' : 'Motivo de baja'}
              value={reason}
              className="min-h-24 rounded-xl border border-slate-300 px-3.5 py-3"
            />
            <View className="flex-row justify-end gap-2">
              <Pressable disabled={busy} onPress={() => setAction(null)} className="rounded-lg bg-slate-100 px-4 py-2.5">
                <Text className="font-medium text-slate-700">Cancelar</Text>
              </Pressable>
              <Pressable
                disabled={busy || reason.trim().length < 5 || (action?.kind === 'credit' && !reasonCode.trim())}
                onPress={() => void submitAction()}
                className="rounded-lg bg-blue-700 px-4 py-2.5 disabled:opacity-50">
                <Text className="font-semibold text-white">{busy ? 'Procesando…' : 'Confirmar'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </TenantPage>
  );
}

function ActionButton({ title, disabled, onPress }: { title: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable disabled={disabled} onPress={onPress} className="rounded-lg border border-slate-200 bg-white px-3 py-2 disabled:opacity-50">
      <Text className="text-xs font-semibold text-slate-700">{title}</Text>
    </Pressable>
  );
}
