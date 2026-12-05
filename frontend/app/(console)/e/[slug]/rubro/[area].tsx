import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { TenantLoading, TenantMessage, TenantPage, TenantPanel, formatMinor } from '@/components/tenant/TenantPage';
import { useTenant } from '@/components/tenant/TenantContext';
import { ResponsiveTable } from '@/components/tenant/ResponsiveTable';
import type { ResponsiveTableColumn } from '@/components/tenant/ResponsiveTable.types';
import { apiRequest } from '@/services/api/apiClient';
import type { ClientRecord, PagedResult, ProductRecord, QuoteRecord, ServiceTemplateRecord } from '@/services/api/contracts';

const sectorConfig = {
  obras: { module: 'CONSTRUCTION_QUOTES', eyebrow: 'Construcción', title: 'Obras y presupuestos', description: 'Presupuestos y plantillas cargados desde los servicios de la empresa.', kind: 'construction' },
  salud: { module: 'HEALTH_PATIENTS', eyebrow: 'Salud', title: 'Pacientes y atenciones', description: 'Elige un paciente para preparar una boleta o factura.', kind: 'clients' },
  educacion: { module: 'EDUCATION_STUDENTS', eyebrow: 'Educación', title: 'Alumnos y pensiones', description: 'Consulta alumnos y prepara la facturación de pensiones.', kind: 'students' },
  comercio: { module: 'RETAIL_POS', eyebrow: 'Comercio · punto de venta', title: 'Venta rápida', description: 'Selecciona productos del catálogo y emite una boleta de mostrador.', kind: 'products' },
  alimentos: { module: 'FOOD_ORDERS', eyebrow: 'Alimentos · pedidos', title: 'Pedidos y cobro', description: 'Registra pedidos de mesa, para llevar o delivery con productos del catálogo.', kind: 'products' },
  deporte: { module: 'SPORTS_BOOKINGS', eyebrow: 'Deporte · socios', title: 'Reservas y membresías', description: 'Busca socios y prepara cobros de membresías o reservas.', kind: 'clients' },
  seguridad: { module: 'SECURITY_CONTRACTS', eyebrow: 'Seguridad · contratos', title: 'Servicios de seguridad', description: 'Emite servicios de vigilancia vinculados a contratos.', kind: 'service' },
  transporte: { module: 'TRANSPORT_DISPATCH', eyebrow: 'Transporte · despacho', title: 'Fletes y encomiendas', description: 'Emite servicios de transporte y registra la referencia de guía.', kind: 'service' },
} as const;

type SectorArea = keyof typeof sectorConfig;
interface SectorData {
  clients: ClientRecord[];
  products: ProductRecord[];
  quotes: QuoteRecord[];
  templates: ServiceTemplateRecord[];
}

function matchesSearch(values: Array<string | null | undefined>, query: string): boolean {
  const normalizedQuery = query.trim().toLocaleLowerCase('es-PE');
  if (!normalizedQuery) return true;
  const haystack = values.filter(Boolean).join(' ').toLocaleLowerCase('es-PE');
  return normalizedQuery.split(/\s+/).every((term) => haystack.includes(term));
}

function studentDetails(customFieldsJson: string | null): string {
  if (!customFieldsJson) return 'Sin campos académicos';
  try {
    const fields: unknown = JSON.parse(customFieldsJson);
    if (typeof fields !== 'object' || fields === null || Array.isArray(fields)) return 'Campos académicos no válidos';
    const values = fields as Record<string, unknown>;
    return ['codigoAlumno', 'grado', 'seccion']
      .map((key) => values[key])
      .filter((value): value is string | number => typeof value === 'string' || typeof value === 'number')
      .join(' · ') || 'Sin campos académicos';
  } catch {
    return 'Campos académicos no válidos';
  }
}

export default function SectorAreaPage() {
  const { area: rawArea } = useLocalSearchParams<{ area: string }>();
  const area = (Array.isArray(rawArea) ? rawArea[0] : rawArea) as SectorArea | undefined;
  const config = area ? sectorConfig[area] : undefined;
  const tenant = useTenant();
  const router = useRouter();
  const [data, setData] = useState<SectorData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [clientSearch, setClientSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');

  const load = useCallback(async () => {
    if (!config) {
      setLoading(false);
      setError('La herramienta sectorial solicitada no existe.');
      return;
    }
    if (!tenant.enabledModules.includes(config.module)) {
      setLoading(false);
      setError(`La herramienta ${config.title} no está habilitada para esta empresa.`);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const empty: SectorData = { clients: [], products: [], quotes: [], templates: [] };
      if (config.kind === 'construction') {
        const [quotesPage, templatesPage] = await Promise.all([
          apiRequest<PagedResult<QuoteRecord>>('/quotes?page=1&pageSize=50'),
          apiRequest<PagedResult<ServiceTemplateRecord>>('/templates?page=1&pageSize=50'),
        ]);
        setData({ ...empty, quotes: quotesPage.items, templates: templatesPage.items });
      } else if (config.kind === 'clients' || config.kind === 'students') {
        const page = await apiRequest<PagedResult<ClientRecord>>('/clients?page=1&pageSize=200');
        setData({ ...empty, clients: page.items });
      } else if (config.kind === 'products') {
        const page = await apiRequest<PagedResult<ProductRecord>>('/products?page=1&pageSize=200');
        setData({ ...empty, products: page.items.filter((product) => product.isActive) });
      } else {
        setData(empty);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudieron cargar los datos de la herramienta.');
    } finally {
      setLoading(false);
    }
  }, [config, tenant.enabledModules]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!config) {
    return (
      <TenantPage title="Herramienta no disponible">
        <TenantMessage tone="error">La ruta sectorial solicitada no existe.</TenantMessage>
      </TenantPage>
    );
  }

  const openEmit = (params = '') => {
    router.push(`/(console)/e/${encodeURIComponent(tenant.company.slug)}/emitir${params}` as never);
  };
  const filteredClients = data?.clients.filter((client) =>
    matchesSearch([client.name, client.documentNumber, client.phone, client.email, client.customFieldsJson], clientSearch),
  ) ?? [];
  const filteredProducts = data?.products.filter((product) =>
    matchesSearch([product.code, product.name], productSearch),
  ) ?? [];
  const quoteColumns: ResponsiveTableColumn<QuoteRecord>[] = [
    { key: 'number', title: 'Presupuesto', render: (quote) => <Text className="text-sm font-semibold text-slate-900">{quote.quoteNumber ?? quote.localCode}</Text> },
    { key: 'project', title: 'Proyecto', render: (quote) => <Text className="text-sm text-slate-700">{quote.projectName}</Text> },
    { key: 'status', title: 'Estado', render: (quote) => <Text className="text-sm text-slate-700">{quote.status.replaceAll('_', ' ')}</Text> },
    { key: 'total', title: 'Total', render: (quote) => <Text className="text-sm font-semibold text-slate-900">{formatMinor(quote.totalFinalMinor, quote.currencyIso)}</Text> },
  ];
  const templateColumns: ResponsiveTableColumn<ServiceTemplateRecord>[] = [
    { key: 'name', title: 'Plantilla', render: (template) => <Text className="text-sm font-semibold text-slate-900">{template.name}</Text> },
    { key: 'category', title: 'Categoría', render: (template) => <Text className="text-sm text-slate-700">{template.categoryName ?? 'Sin categoría'}</Text> },
    { key: 'items', title: 'Partidas', render: (template) => <Text className="text-sm text-slate-700">{template.items.length}</Text> },
    { key: 'status', title: 'Estado', render: (template) => <Text className="text-sm text-slate-700">{template.isActive ? 'Activa' : 'Inactiva'}</Text> },
    { key: 'description', title: 'Descripción', render: (template) => <Text className="max-w-80 text-sm text-slate-600">{template.description ?? '—'}</Text> },
  ];
  const clientColumns: ResponsiveTableColumn<ClientRecord>[] = [
    {
      key: 'name',
      title: config.kind === 'students' ? 'Alumno' : tenant.labels.clientSingular || 'Cliente',
      render: (client) => (
        <View className="gap-0.5">
          <Text className="text-sm font-semibold text-slate-900">{client.name}</Text>
          <Text className="text-xs text-slate-500">{client.documentType.replaceAll('_', ' ')} {client.documentNumber ?? '—'}</Text>
        </View>
      ),
    },
    {
      key: 'contact',
      title: 'Contacto',
      render: (client) => <Text className="text-sm text-slate-600">{client.phone ?? client.email ?? '—'}</Text>,
    },
    ...(config.kind === 'students' ? [{
      key: 'details',
      title: 'Datos académicos',
      render: (client: ClientRecord) => <Text className="text-sm text-slate-600">{studentDetails(client.customFieldsJson)}</Text>,
    }] : []),
    {
      key: 'actions',
      title: 'Acciones',
      render: (client) => (
        <View className="flex-row flex-wrap gap-2">
          <Pressable onPress={() => openEmit(`?clientId=${encodeURIComponent(client.id)}&receiptType=BOLETA&industry=${area}`)} className="rounded-lg bg-slate-100 px-3 py-2">
            <Text className="text-xs font-semibold text-slate-700">Boleta</Text>
          </Pressable>
          {client.documentType === 'RUC' ? (
            <Pressable onPress={() => openEmit(`?clientId=${encodeURIComponent(client.id)}&receiptType=FACTURA&industry=${area}`)} className="rounded-lg bg-slate-100 px-3 py-2">
              <Text className="text-xs font-semibold text-slate-700">Factura</Text>
            </Pressable>
          ) : null}
        </View>
      ),
    },
  ];
  const productColumns: ResponsiveTableColumn<ProductRecord>[] = [
    { key: 'code', title: 'Código', render: (product) => <Text className="text-sm text-slate-600">{product.code ?? '—'}</Text> },
    { key: 'product', title: 'Producto', render: (product) => <Text className="text-sm font-semibold text-slate-900">{product.name}</Text> },
    { key: 'unit', title: 'Unidad', render: (product) => <Text className="text-sm text-slate-700">{product.unit}</Text> },
    { key: 'tax', title: 'Afectación', render: (product) => <Text className="text-sm text-slate-700">{product.taxAffectation}</Text> },
    { key: 'price', title: 'Precio', render: (product) => <Text className="text-sm font-semibold text-slate-900">{formatMinor(product.salePriceMinor, tenant.defaults.currencyIso)}</Text> },
  ];

  return (
    <TenantPage eyebrow={config.eyebrow} title={config.title} description={config.description}>
      {error ? <TenantMessage tone="error">{error}</TenantMessage> : null}
      {loading && !data ? <TenantLoading label={`Cargando ${config.title.toLocaleLowerCase('es-PE')}…`} /> : null}
      {data && config.kind === 'construction' ? (
        <>
          <TenantPanel title="Presupuestos recientes">
            <ResponsiveTable rows={data.quotes} columns={quoteColumns} getRowKey={(quote) => quote.id} label="Presupuestos recientes" emptyMessage="No hay presupuestos recientes." />
          </TenantPanel>
          <TenantPanel title="Plantillas de servicio">
            <ResponsiveTable rows={data.templates} columns={templateColumns} getRowKey={(template) => template.id} label="Plantillas de servicio" emptyMessage="No hay plantillas de servicio." />
          </TenantPanel>
          <TenantMessage>Para crear y sincronizar presupuestos, abre la operación móvil offline.</TenantMessage>
          <Pressable onPress={() => router.push('/(tabs)/quotes' as never)} className="self-start rounded-xl bg-blue-700 px-4 py-3">
            <Text className="font-semibold text-white">Abrir presupuestos</Text>
          </Pressable>
        </>
      ) : null}
      {data && (config.kind === 'clients' || config.kind === 'students') ? (
        <>
          {config.kind === 'students' && tenant.defaults.defaultTaxAffectation !== 'INAFECTO' ? (
            <TenantMessage tone="warning">
              La afectación predeterminada es {tenant.defaults.defaultTaxAffectation}; verifica el tratamiento tributario de cada pensión.
            </TenantMessage>
          ) : null}
          <TenantPanel title={config.kind === 'students' ? 'Directorio de alumnos' : config.title}>
            <TextInput
              accessibilityLabel={`Buscar ${config.kind === 'students' ? 'alumnos' : 'clientes'}`}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-slate-900"
              onChangeText={setClientSearch}
              placeholder="Buscar por nombre, documento o contacto"
              value={clientSearch}
            />
            <ResponsiveTable
              rows={filteredClients}
              columns={clientColumns}
              getRowKey={(client) => client.id}
              label={config.kind === 'students' ? 'Alumnos' : 'Pacientes y clientes'}
              emptyMessage="No hay registros que coincidan con la búsqueda."
            />
            <Pressable onPress={() => router.push(`/(console)/e/${encodeURIComponent(tenant.company.slug)}/clientes` as never)} className="self-start rounded-lg bg-blue-50 px-3 py-2">
              <Text className="text-xs font-semibold text-blue-800">Gestionar clientes</Text>
            </Pressable>
          </TenantPanel>
          {area === 'deporte' ? (
            <TenantPanel title="Reservas y membresías">
              <Text className="text-sm leading-5 text-slate-500">
                Prepara el cobro de una reserva o membresía, selecciona al socio y agrega su código de referencia en la emisión.
              </Text>
              <Pressable onPress={() => openEmit('?industry=deporte')} className="self-start rounded-xl bg-blue-700 px-4 py-3">
                <Text className="font-semibold text-white">Preparar cobro de socio</Text>
              </Pressable>
            </TenantPanel>
          ) : null}
          {config.kind === 'students' && tenant.enabledModules.includes('EDUCATION_BULK_BILLING') ? (
            <TenantPanel title="Pensiones y emisión masiva">
              <TenantMessage>En CSV/XLSX establece la afectación tributaria que corresponda a cada pensión antes de importarla.</TenantMessage>
              <Pressable onPress={() => router.push(`/(console)/e/${encodeURIComponent(tenant.company.slug)}/comprobantes` as never)} className="self-start rounded-xl bg-blue-700 px-4 py-3">
                <Text className="font-semibold text-white">Abrir importación por lote</Text>
              </Pressable>
            </TenantPanel>
          ) : null}
        </>
      ) : null}
      {data && config.kind === 'products' ? (
        <TenantPanel title="Catálogo activo">
          <TextInput
            accessibilityLabel="Buscar productos"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-slate-900"
            onChangeText={setProductSearch}
            placeholder="Buscar por nombre o código"
            value={productSearch}
          />
          <ResponsiveTable
            rows={filteredProducts}
            columns={productColumns}
            getRowKey={(product) => product.id}
            label="Catálogo activo"
            emptyMessage="No hay productos activos que coincidan con la búsqueda."
          />
          <Pressable onPress={() => openEmit(`?industry=${area}`)} className="self-start rounded-xl bg-blue-700 px-4 py-3">
            <Text className="font-semibold text-white">{area === 'alimentos' ? 'Registrar pedido' : 'Iniciar venta'}</Text>
          </Pressable>
        </TenantPanel>
      ) : null}
      {config.kind === 'service' ? (
        <TenantPanel title="Emitir servicio">
          <Text className="text-sm text-slate-500">
            Registra el servicio con una referencia {area === 'transporte' ? 'a la guía de despacho' : area === 'deporte' ? 'de socio o reserva' : 'al contrato'}.
          </Text>
          <Pressable onPress={() => openEmit(`?industry=${area}`)} className="self-start rounded-xl bg-blue-700 px-4 py-3">
            <Text className="font-semibold text-white">Preparar emisión</Text>
          </Pressable>
        </TenantPanel>
      ) : null}
    </TenantPage>
  );
}
