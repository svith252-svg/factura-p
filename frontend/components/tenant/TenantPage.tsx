import React from 'react';
import { ScrollView, Text, View } from 'react-native';

export function TenantPage({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <ScrollView className="flex-1" contentContainerClassName="gap-5 p-4 md:p-8">
      <View className="gap-1">
        {eyebrow ? (
          <Text className="text-[11px] font-bold uppercase tracking-widest text-blue-700">{eyebrow}</Text>
        ) : null}
        <Text className="text-2xl font-bold text-slate-900">{title}</Text>
        {description ? <Text className="text-sm leading-5 text-slate-500">{description}</Text> : null}
      </View>
      {children}
    </ScrollView>
  );
}

export function TenantPanel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="gap-4 rounded-2xl border border-slate-200 bg-white p-4 md:p-5">
      <Text className="text-base font-semibold text-slate-900">{title}</Text>
      {children}
    </View>
  );
}

export function TenantMessage({
  children,
  tone = 'info',
}: {
  children: React.ReactNode;
  tone?: 'info' | 'error' | 'success' | 'warning';
}) {
  const styles = {
    info: 'border-blue-200 bg-blue-50 text-blue-900',
    error: 'border-red-200 bg-red-50 text-red-900',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    warning: 'border-amber-200 bg-amber-50 text-amber-900',
  }[tone];
  return <Text className={`rounded-xl border px-3.5 py-3 text-sm leading-5 ${styles}`}>{children}</Text>;
}

export function TenantLoading({ label = 'Cargando…' }: { label?: string }) {
  return (
    <View className="rounded-xl border border-slate-200 bg-white p-4">
      <Text className="text-sm text-slate-500">{label}</Text>
    </View>
  );
}

export function formatMinor(amount: number, currencyIso: string): string {
  return new Intl.NumberFormat('es-PE', { style: 'currency', currency: currencyIso }).format(amount / 100);
}

export function formatDate(value: string): string {
  return new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeZone: 'America/Lima' }).format(new Date(value));
}
