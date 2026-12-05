import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Button, TextInput } from 'react-native-paper';

import { ContenedorPagina } from '@/componentes/diseno/ContenedorPagina';
import { EncabezadoPagina } from '@/componentes/diseno/EncabezadoPagina';
import { EstadoVacio } from '@/componentes/diseno/EstadoVacio';
import { InsigniaEstado } from '@/componentes/diseno/InsigniaEstado';
import { TarjetaSeccion } from '@/componentes/diseno/TarjetaSeccion';
import { FormModal } from '@/components/ui/FormModal';
import { getFullReceipt, voidReceiptOffline, type FullReceipt } from '@/database/repositories/receiptsRepository';
import { getBusinessProfile } from '@/database/repositories/settingsRepository';
import { formatMoneyMinor } from '@/domain/currency';
import { exportReceiptA4Pdf, exportReceiptTicketPdf } from '@/services/pdf/pdfExporter';
import { mapReceiptToPdfSnapshot } from '@/services/pdf/snapshotMappers';
import { canManageCash, useAuthStore } from '@/store/useAuthStore';
import { useSyncStore } from '@/store/useSyncStore';
import { PALETA } from '@/tema/paleta';

interface ParsedReceiptSnapshot {
  issuerProfile?: {
    tradeName?: string;
    legalName?: string;
    taxIdLabel?: string;
    taxIdNumber?: string;
    ticketWidthMm?: number;
  };
  documentMeta?: {
    documentType?: string;
    fullNumber?: string | null;
    localReceiptCode?: string;
    issuedAtUtc?: string;
    paymentCondition?: string;
    referenceFullNumber?: string | null;
    creditNoteReason?: string | null;
  };
  client?: {
    clientDocumentType?: string;
    clientDocumentNumber?: string | null;
    clientName?: string;
    clientAddress?: string | null;
  };
  items?: Array<{
    description: string;
    unit: string;
    quantity: number;
    unitPriceMinor: number;
    lineTotalMinor: number;
  }>;
  totals?: {
    taxableMinor?: number;
    taxMinor?: number;
    totalMinor?: number;
    amountInWords?: string;
  };
}

export default function ReceiptDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const canCash = canManageCash(user);
  const dataRevision = useSyncStore((s) => s.dataRevision);
  const isOnline = useSyncStore((s) => s.isOnline);
  const refreshCounts = useSyncStore((s) => s.refreshCounts);
  const syncNow = useSyncStore((s) => s.syncNow);

  const [full, setFull] = useState<FullReceipt | null>(null);
  const [loading, setLoading] = useState(true);
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [voidError, setVoidError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setFull(await getFullReceipt(id));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load, dataRevision]);

  if (loading) {
    return (
      <View className="flex-1 bg-slate-100 items-center justify-center gap-3">
        <ActivityIndicator size="large" color={PALETA.primario} />
        <Text className="text-sm text-slate-500">Cargando comprobante...</Text>
      </View>
    );
  }

  if (!full) {
    return (
      <ContenedorPagina>
        <EstadoVacio
          icono="receipt"
          titulo="Comprobante no encontrado"
          descripcion="No se encontró el comprobante solicitado en la base local."
        />
      </ContenedorPagina>
    );
  }

  const { receipt, items, payments } = full;
  let parsed: ParsedReceiptSnapshot | null = null;
  if (receipt.snapshotJson) {
    try {
      parsed = JSON.parse(receipt.snapshotJson) as ParsedReceiptSnapshot;
    } catch {
      parsed = null;
    }
  }

  const displayNumber = parsed?.documentMeta?.fullNumber ?? receipt.fullNumber ?? receipt.localReceiptCode;
  const displayClientName = parsed?.client?.clientName ?? receipt.clientName;
  const displayClientDoc = parsed?.client?.clientDocumentNumber ?? receipt.clientDocumentNumber;
  const displayItems = parsed?.items ?? items;
  const displayTaxMinor = parsed?.totals?.taxMinor ?? receipt.taxAmountMinor;
  const displayTotalMinor = parsed?.totals?.totalMinor ?? receipt.totalAmountMinor;
  const displayWords = parsed?.totals?.amountInWords ?? receipt.amountInWords;

  const canIssueCreditNote =
    canCash &&
    receipt.status === 'EMITIDO' &&
    (receipt.documentType === 'BOLETA' || receipt.documentType === 'FACTURA');

  const canVoidInternal =
    canCash &&
    receipt.status !== 'ANULADO' &&
    (receipt.documentType === 'NOTA_VENTA' || receipt.documentType === 'RECIBO_ADELANTO');

  const handleConfirmVoid = async () => {
    setVoidError(null);
    try {
      await voidReceiptOffline(receipt, voidReason);
      await refreshCounts();
      await load();
      setVoidOpen(false);
      if (isOnline) void syncNow();
    } catch (e) {
      setVoidError(e instanceof Error ? e.message : 'No se pudo anular el comprobante.');
    }
  };

  return (
    <ContenedorPagina>
      <EncabezadoPagina
        etiqueta={receipt.documentType}
        titulo={displayNumber}
        subtitulo={`Emitido el ${new Date(receipt.issuedAtUtc).toLocaleString('es-PE')}`}
        acciones={
          <>
            <Button
              mode="outlined"
              icon="printer"
              onPress={async () => {
                const bp = user ? await getBusinessProfile(user.companyId) : null;
                await exportReceiptA4Pdf(mapReceiptToPdfSnapshot(full, bp));
              }}
              style={{ borderRadius: 10 }}>
              PDF A4
            </Button>
            <Button
              mode="outlined"
              icon="receipt"
              onPress={async () => {
                const bp = user ? await getBusinessProfile(user.companyId) : null;
                const snap = mapReceiptToPdfSnapshot(full, bp);
                const w = (snap.issuerProfile.ticketWidthMm === 58 ? 58 : 80) as 80 | 58;
                await exportReceiptTicketPdf(snap, w);
              }}
              style={{ borderRadius: 10 }}>
              Ticket {parsed?.issuerProfile?.ticketWidthMm ?? 80}mm
            </Button>
            {canIssueCreditNote ? (
              <Button
                mode="contained"
                onPress={() => router.push(`/(tabs)/billing/credit-note?id=${receipt.id}`)}
                style={{ borderRadius: 10 }}>
                Nota de Crédito
              </Button>
            ) : null}
            {canVoidInternal ? (
              <Button
                mode="outlined"
                textColor="#DC2626"
                onPress={() => {
                  setVoidReason('');
                  setVoidError(null);
                  setVoidOpen(true);
                }}
                style={{ borderRadius: 10, borderColor: '#FECACA' }}>
                Anular interno
              </Button>
            ) : null}
          </>
        }
      />

      <View className="gap-5">
        <TarjetaSeccion>
          <View className="gap-4">
            <View className="flex-row flex-wrap gap-2">
              <InsigniaEstado texto={receipt.status} />
              <InsigniaEstado texto={receipt.taxStatus} />
              <InsigniaEstado texto={receipt.paymentCondition} variante="neutro" />
            </View>

            {!receipt.fullNumber ? (
              <View className="rounded-xl bg-amber-50 border border-amber-200 p-3.5">
                <Text className="text-xs font-bold text-amber-900">
                  CONSTANCIA PROVISIONAL — Pendiente de numeración oficial al sincronizar.
                </Text>
              </View>
            ) : null}

            <View className="flex-col md:flex-row md:items-center justify-between gap-4 border-t border-slate-100 pt-3">
              <View className="gap-1 flex-1">
                <Text className="text-xs font-semibold uppercase tracking-wider text-slate-400">Cliente</Text>
                <Text className="text-base font-bold text-slate-900">{displayClientName}</Text>
                {displayClientDoc ? (
                  <Text className="text-xs text-slate-500">
                    {receipt.clientDocumentType}: {displayClientDoc}
                  </Text>
                ) : null}
              </View>
              <View className="md:items-end">
                <Text className="text-xs font-semibold uppercase tracking-wider text-slate-400">Importe total</Text>
                <Text className="text-2xl font-bold text-blue-800">
                  {formatMoneyMinor(displayTotalMinor, receipt.currencyIso)}
                </Text>
                <Text className="text-xs text-slate-500 mt-0.5">{displayWords}</Text>
              </View>
            </View>
          </View>
        </TarjetaSeccion>

        <TarjetaSeccion titulo={`Detalle de líneas (${displayItems.length})`} icono="layers">
          <View className="gap-2">
            {displayItems.map((it, idx) => (
              <View key={idx} className="flex-row items-center justify-between gap-3 py-2.5 border-b border-slate-100">
                <View className="flex-1">
                  <Text className="text-sm font-semibold text-slate-900">{it.description}</Text>
                  <Text className="text-xs text-slate-500">
                    {it.quantity} {it.unit} x {formatMoneyMinor(it.unitPriceMinor, receipt.currencyIso)}
                  </Text>
                </View>
                <Text className="text-sm font-bold text-slate-900">
                  {formatMoneyMinor(it.lineTotalMinor, receipt.currencyIso)}
                </Text>
              </View>
            ))}
            <View className="pt-2 flex-row justify-between items-center">
              <Text className="text-xs text-slate-500">Impuesto incluido / calculado</Text>
              <Text className="text-sm font-bold text-slate-800">
                {formatMoneyMinor(displayTaxMinor, receipt.currencyIso)}
              </Text>
            </View>
          </View>
        </TarjetaSeccion>

        {payments.length > 0 ? (
          <TarjetaSeccion titulo="Pagos registrados" icono="wallet">
            <View className="gap-2">
              {payments.map((p) => (
                <View
                  key={p.id}
                  className="flex-row items-center justify-between rounded-xl bg-slate-50 border border-slate-200 px-4 py-2.5">
                  <Text className="text-sm font-medium text-slate-800">{p.paymentMethod}</Text>
                  <Text className="text-sm font-bold text-slate-900">
                    {formatMoneyMinor(p.amountMinor, receipt.currencyIso)}
                  </Text>
                </View>
              ))}
            </View>
          </TarjetaSeccion>
        ) : null}

        {receipt.hashCode ? (
          <TarjetaSeccion titulo="Resumen criptográfico y QR" icono="shield-check">
            <View className="gap-2">
              <Text className="text-xs text-slate-600">Hash: {receipt.hashCode}</Text>
              {receipt.qrPayload ? <Text className="text-xs text-slate-500">QR: {receipt.qrPayload}</Text> : null}
            </View>
          </TarjetaSeccion>
        ) : null}
      </View>

      <FormModal
        visible={voidOpen}
        title="Anular documento interno"
        onDismiss={() => setVoidOpen(false)}
        footer={
          <>
            <Button onPress={() => setVoidOpen(false)}>Cancelar</Button>
            <Button mode="contained" buttonColor="#DC2626" onPress={() => void handleConfirmVoid()}>
              Confirmar anulación
            </Button>
          </>
        }>
        <TextInput
          mode="outlined"
          label="Motivo de anulación (obligatorio)"
          value={voidReason}
          onChangeText={setVoidReason}
          multiline
          numberOfLines={3}
        />
        {voidError ? <Text className="text-xs font-semibold text-red-700">{voidError}</Text> : null}
      </FormModal>
    </ContenedorPagina>
  );
}
