import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { TenantLoading, TenantMessage, TenantPage, TenantPanel } from '@/components/tenant/TenantPage';
import { ResponsiveTable } from '@/components/tenant/ResponsiveTable';
import type { ResponsiveTableColumn } from '@/components/tenant/ResponsiveTable.types';
import { apiRequest } from '@/services/api/apiClient';
import type { DocumentSeriesRecord, PagedResult } from '@/services/api/contracts';

const documentTypes = ['BOLETA', 'FACTURA', 'NOTA_VENTA', 'RECIBO_ADELANTO', 'NOTA_CREDITO', 'NOTA_DEBITO', 'GUIA_REMISION'];

export default function DocumentSeriesSettings() {
  const [series, setSeries] = useState<DocumentSeriesRecord[]>([]);
  const [documentType, setDocumentType] = useState('BOLETA');
  const [seriesCode, setSeriesCode] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [isElectronic, setIsElectronic] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const page = await apiRequest<PagedResult<DocumentSeriesRecord>>('/settings/document-series?page=1&pageSize=200');
      setSeries(page.items);
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudieron cargar las series.', tone: 'error' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async () => {
    if (!/^[A-Z0-9]{4}$/.test(seriesCode)) {
      setNotice({ message: 'El código de serie debe tener 4 letras o números en mayúsculas.', tone: 'error' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest('/settings/document-series', {
        method: 'POST',
        body: { documentType, seriesCode: seriesCode.toUpperCase(), isDefault, isElectronic, isActive },
      });
      setSeriesCode('');
      setNotice({ message: 'Serie creada.', tone: 'success' });
      await load();
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo crear la serie.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (item: DocumentSeriesRecord) => {
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`/settings/document-series/${encodeURIComponent(item.id)}?expectedVersion=${item.version}`, {
        method: 'PUT',
        body: {
          documentType: item.documentType,
          seriesCode: item.seriesCode,
          isDefault: item.isDefault,
          isElectronic: item.isElectronic,
          isActive: !item.isActive,
        },
      });
      setNotice({ message: item.isActive ? 'Serie desactivada.' : 'Serie activada.', tone: 'success' });
      await load();
    } catch (cause) {
      setNotice({ message: cause instanceof Error ? cause.message : 'No se pudo actualizar la serie.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const columns: ResponsiveTableColumn<DocumentSeriesRecord>[] = [
    {
      key: 'series',
      title: 'Serie',
      render: (item) => <Text className="text-sm font-semibold text-slate-900">{item.seriesCode}</Text>,
    },
    {
      key: 'type',
      title: 'Tipo de comprobante',
      render: (item) => <Text className="text-sm text-slate-700">{item.documentType.replaceAll('_', ' ')}</Text>,
    },
    {
      key: 'correlative',
      title: 'Correlativo',
      render: (item) => <Text className="text-sm text-slate-700">{item.lastCorrelative}</Text>,
    },
    {
      key: 'configuration',
      title: 'Configuración',
      render: (item) => <Text className="text-sm text-slate-600">{item.isDefault ? 'Predeterminada' : 'No predeterminada'} · {item.isElectronic ? 'Electrónica' : 'Manual'}</Text>,
    },
    {
      key: 'status',
      title: 'Estado',
      render: (item) => <Text className="text-sm text-slate-700">{item.isActive ? 'Activa' : 'Inactiva'}</Text>,
    },
    {
      key: 'actions',
      title: 'Acciones',
      render: (item) => (
        <Pressable disabled={busy} onPress={() => void toggle(item)} className="rounded-lg bg-slate-100 px-3 py-2 disabled:opacity-50">
          <Text className="text-xs font-semibold text-slate-700">{item.isActive ? 'Desactivar' : 'Activar'}</Text>
        </Pressable>
      ),
    },
  ];

  return (
    <TenantPage eyebrow="Configuración de empresa" title="Series de comprobantes" description="Administra las series y consulta los correlativos actuales.">
      {notice ? <TenantMessage tone={notice.tone}>{notice.message}</TenantMessage> : null}
      <TenantPanel title="Nueva serie">
        <View className="gap-3">
          <View className="flex-row flex-wrap gap-2">
            {documentTypes.map((type) => (
              <Pressable key={type} onPress={() => setDocumentType(type)} className={`rounded-full px-3 py-2 ${documentType === type ? 'bg-blue-700' : 'bg-slate-100'}`}>
                <Text className={`text-xs font-medium ${documentType === type ? 'text-white' : 'text-slate-600'}`}>{type.replaceAll('_', ' ')}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            accessibilityLabel="Código de serie"
            autoCapitalize="characters"
            maxLength={4}
            onChangeText={(value) => setSeriesCode(value.toUpperCase())}
            placeholder="B001"
            value={seriesCode}
            className="rounded-xl border border-slate-300 px-3.5 py-3"
          />
          {([
            ['Predeterminada', isDefault, setIsDefault],
            ['Electrónica', isElectronic, setIsElectronic],
            ['Activa', isActive, setIsActive],
          ] as const).map(([label, checked, setChecked]) => (
            <Pressable key={label} onPress={() => setChecked(!checked)} className="flex-row items-center gap-2">
              <View className={`h-5 w-5 items-center justify-center rounded border ${checked ? 'border-blue-700 bg-blue-700' : 'border-slate-300 bg-white'}`}>
                {checked ? <Text className="text-xs font-bold text-white">✓</Text> : null}
              </View>
              <Text className="text-sm text-slate-700">{label}</Text>
            </Pressable>
          ))}
          <Pressable disabled={busy} onPress={() => void create()} className="self-start rounded-xl bg-blue-700 px-4 py-3 disabled:opacity-60">
            <Text className="font-semibold text-white">{busy ? 'Guardando…' : 'Crear serie'}</Text>
          </Pressable>
        </View>
      </TenantPanel>
      <TenantPanel title="Series configuradas">
        {loading && series.length === 0 ? <TenantLoading label="Cargando series…" /> : null}
        {!loading || series.length > 0 ? (
          <ResponsiveTable
            rows={series}
            columns={columns}
            getRowKey={(item) => item.id}
            label="Series configuradas"
            emptyMessage="No hay series configuradas."
          />
        ) : null}
      </TenantPanel>
    </TenantPage>
  );
}
