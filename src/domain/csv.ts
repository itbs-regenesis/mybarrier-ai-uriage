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

function rowsToCsv<C extends string>(
  columns: readonly C[],
  rows: readonly Record<C, string | number | boolean | null | undefined>[],
): string {
  const lines = [columns.map((c) => csvField(c)).join(',')];
  for (const r of rows) lines.push(columns.map((c) => csvField(r[c])).join(','));
  return BOM + lines.join('\r\n') + '\r\n';
}

export function toCsv(rows: readonly ExportRow[]): string {
  return rowsToCsv(EXPORT_COLUMNS, rows);
}

/** Customer leads with their transaction (D117). */
export const LEAD_COLUMNS = [
  'timestamp_wib',
  'name',
  'phone',
  'email',
  'marketing_opt_in',
  'report_emailed',
  'store',
  'da',
  'age_range',
  'profile',
  'concern',
  'recommended_products',
  'purchase',
  'sku_count',
  'basket_idr',
  'reward',
  'notes',
  'consultation_id',
] as const;
export type LeadColumn = (typeof LEAD_COLUMNS)[number];
export type LeadExportRow = Record<LeadColumn, string | number | boolean | null | undefined>;

export function toLeadCsv(rows: readonly LeadExportRow[]): string {
  return rowsToCsv(LEAD_COLUMNS, rows);
}
