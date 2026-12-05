import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { TenantPage, TenantPanel } from '@/components/tenant/TenantPage';
import { useTenant } from '@/components/tenant/TenantContext';

const tools = [
  { module: 'CONSTRUCTION_QUOTES', area: 'obras', title: 'Obras', description: 'Consulta presupuestos y plantillas de servicios.' },
  { module: 'HEALTH_PATIENTS', area: 'salud', title: 'Salud', description: 'Busca pacientes y prepara una emisión rápida.' },
  { module: 'EDUCATION_STUDENTS', area: 'educacion', title: 'Educación', description: 'Consulta alumnos, pensiones y carga por lote.' },
  { module: 'RETAIL_POS', area: 'comercio', title: 'Comercio', description: 'Selecciona productos y registra una venta de mostrador.' },
  { module: 'SERVICES_BILLING', area: 'servicios', title: 'Servicios', description: 'Emite y cobra servicios profesionales.' },
  { module: 'FOOD_ORDERS', area: 'alimentos', title: 'Alimentos', description: 'Registra pedidos de mesa, para llevar o delivery.' },
  { module: 'SPORTS_BOOKINGS', area: 'deporte', title: 'Deporte', description: 'Consulta socios y prepara cobros de membresías o reservas.' },
  { module: 'SECURITY_CONTRACTS', area: 'seguridad', title: 'Seguridad', description: 'Emite servicios vinculados a contratos.' },
  { module: 'TRANSPORT_DISPATCH', area: 'transporte', title: 'Transporte', description: 'Emite fletes con referencia de guía.' },
  { module: 'MANUFACTURING_ORDERS', area: 'manufactura', title: 'Manufactura', description: 'Emite pedidos de producción desde el catálogo.' },
] as const;

export default function IndustryTools() {
  const tenant = useTenant();
  const router = useRouter();
  const available = tools.filter((tool) => tenant.enabledModules.includes(tool.module));

  return (
    <TenantPage eyebrow={tenant.company.industryCode} title={tenant.labels.verticalMenuTitle} description="Accesos disponibles según los módulos activos de tu empresa.">
      {available.length === 0 ? (
        <TenantPanel title="Herramientas sectoriales">
          <Text className="text-sm text-slate-500">Tu empresa no tiene módulos sectoriales activos.</Text>
        </TenantPanel>
      ) : (
        available.map((tool) => (
          <Pressable
            key={tool.module}
            onPress={() => {
              const path = ['servicios', 'manufactura'].includes(tool.area)
                ? `/(console)/e/${encodeURIComponent(tenant.company.slug)}/emitir?industry=${tool.area}`
                : `/(console)/e/${encodeURIComponent(tenant.company.slug)}/rubro/${tool.area}`;
              router.push(path as never);
            }}
            className="rounded-2xl border border-slate-200 bg-white p-4 active:border-blue-400">
            <View className="flex-row items-center justify-between gap-3">
              <View className="flex-1 gap-1">
                <Text className="text-sm font-semibold text-slate-900">{tool.title}</Text>
                <Text className="text-xs text-slate-500">{tool.description}</Text>
              </View>
              <Text className="text-lg text-slate-400">›</Text>
            </View>
          </Pressable>
        ))
      )}
    </TenantPage>
  );
}
