import * as Linking from 'expo-linking';
import * as Print from 'expo-print';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { uuidv7 } from 'uuidv7';

import { TenantMessage, TenantPage, TenantPanel, formatMinor } from '@/components/tenant/TenantPage';
import { useTenant } from '@/components/tenant/TenantContext';
import { ApiError, apiRequest, apiRequestFile, lookupDni, lookupRuc } from '@/services/api/apiClient';
import { downloadFile } from '@/services/api/downloadFile';
import type { ClientRecord, FinancialAccountRecord, PagedResult, ProductRecord, ReceiptRecord } from '@/services/api/contracts';
import { useLocalSearchParams } from 'expo-router';

interface EmitData {
  clients: ClientRecord[];
  accounts: FinancialAccountRecord[];
  products: ProductRecord[];
}

interface ReceiptLine {
  productId: string | null;
  description: string;
  quantity: string;
  unitPrice: string;
  unit: string;
  taxAffectation: 'GRAVADO' | 'EXONERADO' | 'INAFECTO';
}

const blankLine: ReceiptLine = {
  productId: null,
  description: '',
  quantity: '1',
  unitPrice: '',
  unit: 'NIU',
  taxAffectation: 'GRAVADO',
};

const industryDescriptions: Record<string, string> = {
  alimentos: 'Pedido de alimentos',
  deporte: 'Reserva o membresía',
  manufactura: 'Pedido de producción',
  seguridad: 'Servicio de seguridad',
  servicios: 'Servicio profesional',
  transporte: 'Servicio de flete',
};

function toMinor(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
}

export default function EmitReceipt() {
  const tenant = useTenant();
  const searchParams = useLocalSearchParams<{
    clientId?: string | string[];
    receiptType?: string | string[];
    industry?: string | string[];
  }>();
  const routeClientId = Array.isArray(searchParams.clientId) ? searchParams.clientId[0] : searchParams.clientId;
  const routeReceiptType = Array.isArray(searchParams.receiptType) ? searchParams.receiptType[0] : searchParams.receiptType;
  const industry = Array.isArray(searchParams.industry) ? searchParams.industry[0] : searchParams.industry;
  const [data, setData] = useState<EmitData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ message: string; tone: 'success' | 'error' | 'warning' } | null>(null);
  const [clientId, setClientId] = useState('');
  const [clientDocumentType, setClientDocumentType] = useState('DNI');
  const [clientDocumentNumber, setClientDocumentNumber] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientAddress, setClientAddress] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [lookupMessage, setLookupMessage] = useState<string | null>(null);
  const [saveClient, setSaveClient] = useState(true);
  const [receiptType, setReceiptType] = useState<'BOLETA' | 'FACTURA'>('BOLETA');
  const [lines, setLines] = useState<ReceiptLine[]>(() => [{
    ...blankLine,
    description: industry ? industryDescriptions[industry] ?? '' : '',
  }]);
  const [productSearch, setProductSearch] = useState('');
  const [paymentCondition, setPaymentCondition] = useState<'CONTADO' | 'CREDITO'>('CONTADO');
  const [accountId, setAccountId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('EFECTIVO');
  const [dueDate, setDueDate] = useState('');
  const [sectorReference, setSectorReference] = useState('');
  const [orderType, setOrderType] = useState('MESA');
  const [receipt, setReceipt] = useState<ReceiptRecord | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);
  const idempotencyPayloadRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [clientsPage, accounts, productsPage] = await Promise.all([
        apiRequest<PagedResult<ClientRecord>>('/clients?page=1&pageSize=200'),
        apiRequest<FinancialAccountRecord[]>('/cashflow/accounts'),
        apiRequest<PagedResult<ProductRecord>>('/products?page=1&pageSize=200'),
      ]);
      setData({
        clients: clientsPage.items,
        accounts: accounts.filter((account) => account.isActive),
        products: productsPage.items.filter((product) => product.isActive),
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudieron cargar los datos de emisión.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedClient = useMemo(() => data?.clients.find((client) => client.id === clientId), [clientId, data]);
  const selectedAccount = data?.accounts.find((account) => account.id === accountId);
  const currencyIso = tenant.defaults.currencyIso;
  const taxRateBps = tenant.defaults.taxRateBps;
  const taxMode = tenant.defaults.taxMode;

  const totals = useMemo(() => {
    const subtotal = lines.reduce(
      (sum, line) => sum + Math.round((Number(line.quantity) || 0) * toMinor(line.unitPrice)),
      0,
    );
    const taxable = lines.reduce(
      (sum, line) =>
        line.taxAffectation === 'GRAVADO'
          ? sum + Math.round((Number(line.quantity) || 0) * toMinor(line.unitPrice))
          : sum,
      0,
    );
    const taxMinor = taxMode === 'IMPUESTO_ANADIDO'
      ? Math.round((taxable * taxRateBps) / 10000)
      : taxMode === 'IMPUESTO_INCLUIDO' && taxRateBps > 0
        ? Math.round((taxable * taxRateBps) / (10000 + taxRateBps))
        : 0;
    return {
      subtotal,
      taxMinor,
      total: taxMode === 'IMPUESTO_ANADIDO' ? subtotal + taxMinor : subtotal,
    };
  }, [lines, taxMode, taxRateBps]);

  const products = (data?.products ?? []).filter((product) =>
    `${product.code ?? ''} ${product.name}`.toLocaleLowerCase('es-PE').includes(productSearch.trim().toLocaleLowerCase('es-PE')),
  );

  const selectClient = (client: ClientRecord) => {
    setClientId(client.id);
    setClientDocumentType(client.documentType);
    setClientDocumentNumber(client.documentNumber ?? '');
    setClientName(client.name);
    setClientAddress(client.address ?? '');
    setClientPhone(client.phone ?? '');
    setClientEmail(client.email ?? '');
    setLookupMessage(null);
  };

  const lookupClientDocument = async () => {
    setLookupMessage(null);
    if (clientDocumentType === 'SIN_DOCUMENTO') {
      setLookupMessage('Ingresa el nombre manualmente cuando el cliente no tenga documento.');
      return;
    }
    const expectedLength = clientDocumentType === 'DNI' ? 8 : clientDocumentType === 'RUC' ? 11 : 0;
    if (!expectedLength || !new RegExp(`^\\d{${expectedLength}}$`).test(clientDocumentNumber)) {
      setLookupMessage(`Ingresa un ${clientDocumentType} válido de ${expectedLength || 0} dígitos.`);
      return;
    }

    setBusy(true);
    try {
      if (clientDocumentType === 'DNI') {
        const result = await lookupDni(clientDocumentNumber);
        setClientName(result.name);
        setLookupMessage('Nombre consultado. Puedes corregirlo antes de emitir.');
      } else {
        const result = await lookupRuc(clientDocumentNumber);
        setClientName(result.legalName);
        setClientAddress(result.address ?? '');
        setLookupMessage('Razón social consultada. Puedes corregirla antes de emitir.');
      }
    } catch (cause) {
      setLookupMessage(
        cause instanceof Error
          ? `${cause.message} Los datos se pueden ingresar manualmente.`
          : `No se pudo consultar el ${clientDocumentType}. Ingresa los datos manualmente.`,
      );
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!data || !routeClientId || clientId) return;
    const client = data.clients.find((item) => item.id === routeClientId);
    if (client) selectClient(client);
    if (routeReceiptType === 'FACTURA' || routeReceiptType === 'BOLETA') setReceiptType(routeReceiptType);
  }, [clientId, data, routeClientId, routeReceiptType]);

  const addProduct = (product: ProductRecord) => {
    setLines((current) => {
      const existing = current.find((line) => line.productId === product.id);
      if (existing) {
        return current.map((line) => line.productId === product.id
          ? { ...line, quantity: String(Number(line.quantity) + 1) }
          : line);
      }
      return [...current, {
        productId: product.id,
        description: product.name,
        quantity: '1',
        unitPrice: (product.salePriceMinor / 100).toFixed(2),
        unit: product.unit,
        taxAffectation: product.taxAffectation,
      }];
    });
  };

  const updateLine = (index: number, patch: Partial<ReceiptLine>) => {
    setLines((current) => current.map((line, position) => position === index ? { ...line, ...patch } : line));
  };

  const emit = async () => {
    setNotice(null);
    setReceipt(null);
    setShareUrl(null);
    if (!data) return;
    if (!clientName.trim()) return setNotice({ message: 'Ingresa el nombre del cliente.', tone: 'error' });
    if (receiptType === 'FACTURA' && clientDocumentType !== 'RUC') {
      return setNotice({ message: 'Para emitir una factura, el cliente debe tener RUC.', tone: 'error' });
    }
    if (paymentCondition === 'CONTADO' && !selectedAccount) {
      return setNotice({ message: 'Selecciona una cuenta para registrar el cobro.', tone: 'error' });
    }
    if (paymentCondition === 'CREDITO' && !dueDate) {
      return setNotice({ message: 'Selecciona la fecha de vencimiento del crédito.', tone: 'error' });
    }
    if (lines.some((line) => !line.description.trim() || Number(line.quantity) <= 0 || toMinor(line.unitPrice) <= 0)) {
      return setNotice({ message: 'Cada ítem requiere una descripción, cantidad y precio mayor a cero.', tone: 'error' });
    }
    setBusy(true);
    try {
      let savedClientId = selectedClient?.id ?? null;
      if (!savedClientId && saveClient && clientDocumentType !== 'SIN_DOCUMENTO' && clientDocumentNumber.trim()) {
        const saved = await apiRequest<ClientRecord>('/clients', {
          method: 'POST',
          body: {
            documentType: clientDocumentType,
            documentNumber: clientDocumentNumber.trim(),
            name: clientName.trim(),
            phone: clientPhone || null,
            email: clientEmail || null,
            address: clientAddress || null,
            notes: null,
            customFieldsJson: null,
          },
        });
        savedClientId = saved.id;
        setData((current) => current ? { ...current, clients: [...current.clients, saved] } : current);
        setClientId(saved.id);
      }

      let cashSessionId: string | null = null;
      if (paymentCondition === 'CONTADO' && selectedAccount?.requiresCashSession) {
        const session = await apiRequest<{ id: string } | null>(
          `/cashflow/sessions/active?financialAccountId=${encodeURIComponent(selectedAccount.id)}`,
        );
        if (!session) throw new Error('La cuenta requiere una sesión de caja abierta antes de registrar el cobro.');
        cashSessionId = session.id;
      }
      const request = {
        documentSeriesId: null,
        documentType: receiptType,
        localReceiptCode: null,
        quoteId: null,
        clientId: savedClientId,
        clientDocumentType,
        clientDocumentNumber: clientDocumentNumber.trim() || null,
        clientName: clientName.trim(),
        clientAddress: clientAddress.trim() || null,
        issuedAtUtc: null,
        dueDateUtc: paymentCondition === 'CREDITO' ? new Date(`${dueDate}T12:00:00Z`).toISOString() : null,
        currencyIso,
        taxMode,
        taxRateBps,
        paymentCondition,
        allowOverInvoicingWithReason: false,
        overInvoicingReason: null,
        isDemo: false,
        items: lines.map((line) => ({
          productId: line.productId,
          quoteItemId: null,
          description: [
            line.description.trim(),
            industry === 'alimentos' ? `Pedido: ${orderType.toLocaleLowerCase('es-PE')}` : '',
            sectorReference.trim()
              ? `${industry === 'transporte' ? 'Número de guía' : industry === 'deporte' ? 'Código de socio o reserva' : industry === 'seguridad' ? 'Referencia de contrato' : industry === 'alimentos' ? 'Mesa / referencia del pedido' : 'Referencia'}: ${sectorReference.trim()}`
              : '',
          ].filter(Boolean).join(' · '),
          unit: line.unit.trim() || 'NIU',
          quantity: Number(line.quantity),
          unitPriceMinor: toMinor(line.unitPrice),
          discountType: 'NONE',
          discountBps: 0,
          discountFixedMinor: 0,
          taxAffectation: line.taxAffectation,
        })),
        payments: paymentCondition === 'CONTADO'
          ? [{
              financialAccountId: selectedAccount!.id,
              cashSessionId,
              paymentMethod,
              amountMinor: totals.total,
              tenderedAmountMinor: totals.total,
              referenceNumber: null,
            }]
          : [],
      };
      const payload = JSON.stringify(request);
      if (idempotencyKeyRef.current && idempotencyPayloadRef.current !== payload) {
        throw new Error('La solicitud anterior puede haberse procesado. Reintenta sin cambiar los datos para confirmar su resultado.');
      }
      idempotencyKeyRef.current ??= uuidv7();
      idempotencyPayloadRef.current ??= payload;
      const created = await apiRequest<ReceiptRecord>('/receipts/emit', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKeyRef.current },
        body: request,
      });
      idempotencyKeyRef.current = null;
      idempotencyPayloadRef.current = null;
      setReceipt(created);
      setNotice({ message: `Comprobante ${created.fullNumber ?? created.localReceiptCode} emitido.`, tone: 'success' });
      await load();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500) {
        idempotencyKeyRef.current = null;
        idempotencyPayloadRef.current = null;
      }
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo emitir el comprobante.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const deliver = async (channel: 'WHATSAPP' | 'EMAIL') => {
    if (!receipt) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await apiRequest<{ shareUrl: string; whatsappUrl: string | null }>(
        `/receipts/${encodeURIComponent(receipt.id)}/deliver`,
        { method: 'POST', body: { channel } },
      );
      setShareUrl(result.shareUrl);
      const url = channel === 'WHATSAPP' && result.whatsappUrl ? result.whatsappUrl : result.shareUrl;
      await Linking.openURL(url);
      setNotice({ message: channel === 'EMAIL' ? 'Comprobante enviado por correo.' : 'Enlace de comprobante creado para WhatsApp.', tone: 'success' });
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo entregar el comprobante.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const printReceipt = async () => {
    if (!receipt) return;
    const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[character] ?? character);
    const linesHtml = receipt.items.map((item) => `<tr><td>${escapeHtml(item.description)}</td><td>${item.quantity}</td><td>${escapeHtml(formatMinor(item.lineTotalMinor, receipt.currencyIso))}</td></tr>`).join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{font:14px Arial,sans-serif;margin:32px;color:#0f172a}table{width:100%;border-collapse:collapse;margin-top:24px}td,th{padding:10px;border-bottom:1px solid #ddd;text-align:left}.total{text-align:right;font-weight:bold;margin-top:24px}@media print{body{margin:0}thead{display:table-header-group}tr{break-inside:avoid}}</style></head><body><h1>${escapeHtml(receipt.documentType.replaceAll('_', ' '))} ${escapeHtml(receipt.fullNumber ?? receipt.localReceiptCode)}</h1><p>${escapeHtml(clientName)}</p><table><thead><tr><th>Detalle</th><th>Cantidad</th><th>Total</th></tr></thead><tbody>${linesHtml}</tbody></table><p class="total">Total: ${escapeHtml(formatMinor(receipt.totalAmountMinor, receipt.currencyIso))}</p></body></html>`;
    try {
      await Print.printAsync({ html });
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo abrir la impresión.', tone: 'error' });
    }
  };

  const downloadReceiptFile = async (type: 'xml' | 'cdr') => {
    if (!receipt) return;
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

  return (
    <TenantPage eyebrow="Comprobantes" title="Emitir y cobrar" description="Selecciona el cliente, agrega productos o servicios y confirma el cobro.">
      {error ? <TenantMessage tone="error">{error}</TenantMessage> : null}
      {notice ? <TenantMessage tone={notice.tone}>{notice.message}</TenantMessage> : null}
      {loading && !data ? <TenantMessage>Cargando datos para emisión…</TenantMessage> : null}
      {data ? (
        <>
          <TenantPanel title="1. Cliente">
            <Text className="text-sm text-slate-500">Selecciona un contacto existente o ingresa los datos manualmente.</Text>
            <View className="flex-row flex-wrap gap-2">
              {data.clients.map((client) => (
                <Pressable key={client.id} onPress={() => selectClient(client)} className={`rounded-full border px-3 py-2 ${clientId === client.id ? 'border-blue-700 bg-blue-50' : 'border-slate-200 bg-white'}`}>
                  <Text className={`text-xs font-medium ${clientId === client.id ? 'text-blue-800' : 'text-slate-600'}`}>{client.name}</Text>
                </Pressable>
              ))}
            </View>
            <View className="flex-row flex-wrap gap-2">
              {['DNI', 'RUC', 'SIN_DOCUMENTO'].map((type) => (
                <Pressable key={type} onPress={() => { setClientId(''); setClientDocumentType(type); }} className={`rounded-full px-3 py-2 ${clientDocumentType === type ? 'bg-slate-800' : 'bg-slate-100'}`}>
                  <Text className={`text-xs font-semibold ${clientDocumentType === type ? 'text-white' : 'text-slate-600'}`}>{type.replaceAll('_', ' ')}</Text>
                </Pressable>
              ))}
            </View>
            <EntryField label="Número de documento" value={clientDocumentNumber} onChangeText={setClientDocumentNumber} />
            {clientDocumentType !== 'SIN_DOCUMENTO' ? (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void lookupClientDocument()}
                className="self-start rounded-lg bg-slate-100 px-3 py-2 disabled:opacity-50">
                <Text className="text-xs font-semibold text-slate-700">{busy ? 'Consultando…' : `Consultar ${clientDocumentType}`}</Text>
              </Pressable>
            ) : null}
            {lookupMessage ? <Text accessibilityRole="status" className="text-xs text-slate-600">{lookupMessage}</Text> : null}
            <EntryField label="Nombre / razón social" value={clientName} onChangeText={setClientName} />
            <EntryField label="Dirección" value={clientAddress} onChangeText={setClientAddress} />
            <EntryField label="Celular" value={clientPhone} onChangeText={setClientPhone} keyboardType="phone-pad" />
            <EntryField label="Correo" value={clientEmail} onChangeText={setClientEmail} keyboardType="email-address" />
            {!selectedClient && clientDocumentType !== 'SIN_DOCUMENTO' ? (
              <Pressable onPress={() => setSaveClient((value) => !value)} className="flex-row items-center gap-2">
                <View className={`h-5 w-5 items-center justify-center rounded border ${saveClient ? 'border-blue-700 bg-blue-700' : 'border-slate-300'}`}>
                  {saveClient ? <Text className="text-xs font-bold text-white">✓</Text> : null}
                </View>
                <Text className="text-sm text-slate-700">Guardar cliente para próximas ventas</Text>
              </Pressable>
            ) : null}
          </TenantPanel>
          <TenantPanel title="2. Comprobante e ítems">
            <View className="flex-row gap-2">
              {(['BOLETA', 'FACTURA'] as const).map((type) => (
                <Pressable key={type} onPress={() => setReceiptType(type)} className={`rounded-full px-4 py-2 ${receiptType === type ? 'bg-blue-700' : 'bg-slate-100'}`}>
                  <Text className={`text-xs font-semibold ${receiptType === type ? 'text-white' : 'text-slate-600'}`}>{type}</Text>
                </Pressable>
              ))}
            </View>
            {industry === 'alimentos' ? (
              <View className="gap-2">
                <Text className="text-sm font-medium text-slate-700">Tipo de pedido</Text>
                <View className="flex-row flex-wrap gap-2">
                  {['MESA', 'PARA_LLEVAR', 'DELIVERY'].map((value) => (
                    <Pressable key={value} onPress={() => setOrderType(value)} className={`rounded-full px-3 py-2 ${orderType === value ? 'bg-slate-800' : 'bg-slate-100'}`}>
                      <Text className={`text-xs font-medium ${orderType === value ? 'text-white' : 'text-slate-600'}`}>{value.replaceAll('_', ' ')}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}
            {industry === 'transporte' || industry === 'seguridad' || industry === 'deporte' || (industry === 'alimentos' && orderType === 'MESA') ? (
              <EntryField
                label={industry === 'transporte' ? 'Número de guía' : industry === 'deporte' ? 'Código de socio o reserva' : industry === 'seguridad' ? 'Referencia de contrato' : 'Mesa / referencia del pedido'}
                value={sectorReference}
                onChangeText={setSectorReference}
              />
            ) : null}
            <TextInput accessibilityLabel="Buscar producto" onChangeText={setProductSearch} placeholder="Buscar producto en catálogo" value={productSearch} className="rounded-xl border border-slate-300 px-3.5 py-3" />
            <View className="gap-2">
              {products.map((product) => (
                <Pressable key={product.id} onPress={() => addProduct(product)} className="flex-row items-center justify-between gap-3 rounded-xl bg-slate-50 p-3">
                  <View className="flex-1 gap-1">
                    <Text className="text-sm font-semibold text-slate-800">{product.name}</Text>
                    <Text className="text-xs text-slate-500">{product.code ?? 'Sin código'} · {product.unit}</Text>
                  </View>
                  <Text className="text-sm font-semibold text-slate-800">{formatMinor(product.salePriceMinor, currencyIso)} · Agregar</Text>
                </Pressable>
              ))}
            </View>
            {lines.map((line, index) => (
              <View key={`${line.productId ?? 'manual'}-${index}`} className="gap-2 rounded-xl border border-slate-200 p-3">
                <EntryField label="Descripción" value={line.description} onChangeText={(value) => updateLine(index, { description: value })} />
                <View className="flex-row gap-2">
                  <EntryField label="Cantidad" value={line.quantity} onChangeText={(value) => updateLine(index, { quantity: value })} keyboardType="decimal-pad" />
                  <EntryField label="Precio unitario" value={line.unitPrice} onChangeText={(value) => updateLine(index, { unitPrice: value })} keyboardType="decimal-pad" />
                </View>
                <View className="flex-row gap-2">
                  {(['GRAVADO', 'EXONERADO', 'INAFECTO'] as const).map((tax) => (
                    <Pressable key={tax} onPress={() => updateLine(index, { taxAffectation: tax })} className={`rounded-full px-3 py-2 ${line.taxAffectation === tax ? 'bg-slate-800' : 'bg-slate-100'}`}>
                      <Text className={`text-xs ${line.taxAffectation === tax ? 'text-white' : 'text-slate-600'}`}>{tax}</Text>
                    </Pressable>
                  ))}
                </View>
                {lines.length > 1 ? (
                  <Pressable onPress={() => setLines((current) => current.filter((_, position) => position !== index))} className="self-start py-1">
                    <Text className="text-xs font-medium text-red-700">Quitar ítem</Text>
                  </Pressable>
                ) : null}
              </View>
            ))}
            <Pressable onPress={() => setLines((current) => [...current, { ...blankLine }])} className="self-start rounded-lg bg-slate-100 px-3 py-2">
              <Text className="text-sm font-medium text-slate-700">Agregar ítem manual</Text>
            </Pressable>
            <View className="items-end gap-1 border-t border-slate-200 pt-3">
              <Text className="text-sm text-slate-500">Subtotal: {formatMinor(totals.subtotal, currencyIso)}</Text>
              <Text className="text-sm text-slate-500">Impuestos: {formatMinor(totals.taxMinor, currencyIso)}</Text>
              <Text className="text-lg font-bold text-slate-900">Total: {formatMinor(totals.total, currencyIso)}</Text>
            </View>
          </TenantPanel>
          <TenantPanel title="3. Cobro">
            <View className="flex-row gap-2">
              {(['CONTADO', 'CREDITO'] as const).map((condition) => (
                <Pressable key={condition} onPress={() => setPaymentCondition(condition)} className={`rounded-full px-3 py-2 ${paymentCondition === condition ? 'bg-blue-700' : 'bg-slate-100'}`}>
                  <Text className={`text-xs font-semibold ${paymentCondition === condition ? 'text-white' : 'text-slate-600'}`}>{condition === 'CONTADO' ? 'Contado' : 'Crédito'}</Text>
                </Pressable>
              ))}
            </View>
            {paymentCondition === 'CONTADO' ? (
              <>
                <Text className="text-sm font-medium text-slate-700">Cuenta receptora</Text>
                {data.accounts.map((account) => (
                  <Pressable key={account.id} onPress={() => setAccountId(account.id)} className={`rounded-xl border p-3 ${accountId === account.id ? 'border-blue-700 bg-blue-50' : 'border-slate-200'}`}>
                    <Text className="text-sm font-semibold text-slate-800">{account.name} · {account.currencyIso}</Text>
                    <Text className="text-xs text-slate-500">{account.requiresCashSession ? 'Requiere sesión de caja' : 'No requiere sesión'}</Text>
                  </Pressable>
                ))}
                <View className="flex-row flex-wrap gap-2">
                  {['EFECTIVO', 'TRANSFERENCIA', 'YAPE_PLIN', 'TARJETA', 'DEPOSITO', 'OTRO'].map((method) => (
                    <Pressable key={method} onPress={() => setPaymentMethod(method)} className={`rounded-full px-3 py-2 ${paymentMethod === method ? 'bg-slate-800' : 'bg-slate-100'}`}>
                      <Text className={`text-xs ${paymentMethod === method ? 'text-white' : 'text-slate-600'}`}>{method.replaceAll('_', ' ')}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : (
              <EntryField label="Fecha de vencimiento (AAAA-MM-DD)" value={dueDate} onChangeText={setDueDate} />
            )}
            <Pressable disabled={busy} onPress={() => void emit()} className="items-center rounded-xl bg-blue-700 px-5 py-3.5 disabled:opacity-60">
              <Text className="font-semibold text-white">{busy ? 'Emitiendo…' : `Emitir comprobante · ${formatMinor(totals.total, currencyIso)}`}</Text>
            </Pressable>
          </TenantPanel>
          {receipt ? (
            <TenantPanel title="Comprobante emitido">
              <Text className="text-sm font-semibold text-slate-900">{receipt.fullNumber ?? receipt.localReceiptCode}</Text>
              <Text className="text-sm text-slate-600">{receipt.taxStatus.replaceAll('_', ' ')} · {formatMinor(receipt.totalAmountMinor, receipt.currencyIso)}</Text>
              <View className="flex-row flex-wrap gap-2">
                <Pressable onPress={() => void printReceipt()} className="rounded-lg bg-slate-100 px-3 py-2"><Text className="text-xs font-semibold text-slate-700">Imprimir / PDF</Text></Pressable>
                {receipt.xmlUrl ? <Pressable disabled={busy} onPress={() => void downloadReceiptFile('xml')} className="rounded-lg bg-slate-100 px-3 py-2 disabled:opacity-50"><Text className="text-xs font-semibold text-slate-700">XML</Text></Pressable> : null}
                {receipt.cdrUrl ? <Pressable disabled={busy} onPress={() => void downloadReceiptFile('cdr')} className="rounded-lg bg-slate-100 px-3 py-2 disabled:opacity-50"><Text className="text-xs font-semibold text-slate-700">CDR</Text></Pressable> : null}
                <Pressable disabled={busy} onPress={() => void deliver('WHATSAPP')} className="rounded-lg bg-slate-100 px-3 py-2"><Text className="text-xs font-semibold text-slate-700">Compartir por WhatsApp</Text></Pressable>
                <Pressable disabled={busy} onPress={() => void deliver('EMAIL')} className="rounded-lg bg-slate-100 px-3 py-2"><Text className="text-xs font-semibold text-slate-700">Enviar por correo</Text></Pressable>
              </View>
              {shareUrl ? <Text selectable className="text-xs text-blue-700">{shareUrl}</Text> : null}
            </TenantPanel>
          ) : null}
        </>
      ) : null}
    </TenantPage>
  );
}

function EntryField({
  label,
  value,
  onChangeText,
  keyboardType = 'default',
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  keyboardType?: 'default' | 'email-address' | 'phone-pad' | 'decimal-pad';
}) {
  return (
    <View className="flex-1 gap-1">
      <Text className="text-xs font-medium text-slate-600">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        keyboardType={keyboardType}
        onChangeText={onChangeText}
        value={value}
        className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-slate-900"
      />
    </View>
  );
}
