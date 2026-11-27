/**
 * CSV export (prompt 11.1): UTF-8 with BOM for Excel, CRLF, every field quoted,
 * and formula injection neutralised (a leading = + - @ tab or CR gets an apostrophe).
 */

export const EXPORT_COLUMNS = [
  'consultation_id',
  'timestamp',
  'store',
  'da',
  'age_range',
  'profile',
  'basis',
  'score',
  'concern',
  'purchase',
  'sku_count',
  'basket_idr',
  'reward',
  'notes',
] as const;
export type ExportColumn = (typeof EXPORT_COLUMNS)[number];
export type ExportRow = Record<ExportColumn, string | number | boolean | null | undefined>;

export const BOM = '﻿';

export function csvField(value: string | number | boolean | null | undefined): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function toCsv(rows: readonly ExportRow[]): string {
  const lines = [EXPORT_COLUMNS.map((c) => csvField(c)).join(',')];
  for (const r of rows) lines.push(EXPORT_COLUMNS.map((c) => csvField(r[c])).join(','));
  return BOM + lines.join('\r\n') + '\r\n';
}
