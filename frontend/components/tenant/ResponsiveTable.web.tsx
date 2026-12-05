import React from 'react';
import { Text, View, useWindowDimensions } from 'react-native';

import type { ResponsiveTableProps } from './ResponsiveTable.types';

export function ResponsiveTable<Row>({
  rows,
  columns,
  getRowKey,
  label,
  emptyMessage = 'No hay resultados para mostrar.',
}: ResponsiveTableProps<Row>) {
  const { width } = useWindowDimensions();

  if (width < 1024) {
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

  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      style={{
        maxHeight: 'min(68vh, 720px)',
        overflow: 'auto',
        border: '1px solid #e2e8f0',
        borderRadius: 12,
      }}>
      <table style={{ borderCollapse: 'separate', borderSpacing: 0, minWidth: '100%', width: 'max-content' }}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                style={{
                  position: 'sticky',
                  top: 0,
                  zIndex: 1,
                  background: '#f8fafc',
                  color: '#475569',
                  fontSize: 12,
                  fontWeight: 600,
                  padding: '12px 16px',
                  textAlign: 'left',
                  whiteSpace: 'nowrap',
                  borderBottom: '1px solid #e2e8f0',
                }}>
                {column.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length ? rows.map((row) => (
            <tr key={getRowKey(row)}>
              {columns.map((column) => (
                <td
                  key={column.key}
                  style={{
                    color: '#0f172a',
                    fontSize: 13,
                    padding: '12px 16px',
                    verticalAlign: 'top',
                    borderBottom: '1px solid #f1f5f9',
                  }}>
                  {column.render(row)}
                </td>
              ))}
            </tr>
          )) : (
            <tr>
              <td colSpan={columns.length} style={{ color: '#64748b', fontSize: 13, padding: 20 }}>
                {emptyMessage}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
