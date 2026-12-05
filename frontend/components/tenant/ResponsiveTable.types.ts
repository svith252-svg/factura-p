import type { Key, ReactNode } from 'react';

export interface ResponsiveTableColumn<Row> {
  key: string;
  title: string;
  render: (row: Row) => ReactNode;
}

export interface ResponsiveTableProps<Row> {
  rows: readonly Row[];
  columns: readonly ResponsiveTableColumn<Row>[];
  getRowKey: (row: Row) => Key;
  label: string;
  emptyMessage?: string;
}
