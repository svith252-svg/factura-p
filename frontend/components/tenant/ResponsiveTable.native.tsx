import React from 'react';
import { Text, View } from 'react-native';

import type { ResponsiveTableProps } from './ResponsiveTable.types';

export function ResponsiveTable<Row>({
  rows,
  columns,
  getRowKey,
  label,
  emptyMessage = 'No hay resultados para mostrar.',
}: ResponsiveTableProps<Row>) {
  return (
    <View accessibilityLabel={label} className="gap-2">
      {rows.length ? rows.map((row) => (
        <View key={getRowKey(row)} className="gap-2 border-b border-slate-100 py-3">
          {columns.map((column) => (
            <View key={column.key} className="flex-row items-start justify-between gap-3">
              <Text className="w-24 text-xs font-medium text-slate-500">{column.title}</Text>
              <View className="min-w-0 flex-1 items-end">{column.render(row)}</View>
            </View>
          ))}
        </View>
      )) : <Text className="py-2 text-sm text-slate-500">{emptyMessage}</Text>}
    </View>
  );
}
