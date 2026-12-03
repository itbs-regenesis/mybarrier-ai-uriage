'use client';

import { useCallback, useEffect, useState } from 'react';
import * as copy from '@/copy/id';
import { fill } from '@/copy/id';
import { DA_NAMES, GUARDIAN_STORES } from '@/domain/event';
import { api } from '@/lib/api';

type Row = {
  id: string;
  createdAt: string;
  name: string;
  phone: string;
  email: string;
  marketing: boolean;
  emailed: boolean;
  storeName: string | null;
  daName: string | null;
  profile: string;
  products: string;
  purchase: boolean | null;
  skuCount: number | null;
  basketIdr: number | null;
  reward: string | null;
};
type Data = { rows: Row[]; total: number; pages: number };
type Filters = { from: string; to: string; store: string; da: string };

const idr = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const dt = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Jakarta',
});

function qs(f: Filters, page?: number) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  if (page) p.set('page', String(page));
  return p.toString();
}

/** Customer leads with their transaction, and the CSV export of the same filter (D117). */
export function Leads() {
  const t = copy.admin.leads;
  const [filters, setFilters] = useState<Filters>({ from: '', to: '', store: '', da: '' });
  const [applied, setApplied] = useState<Filters>(filters);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api<Data>(`/api/admin/leads?${qs(applied, page)}`));
      setError(false);
    } catch {
      setError(true);
    }
  }, [applied, page]);
  useEffect(() => {
    // Fetching from the API is synchronising with an external system; state is set after the response.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const date = (k: 'from' | 'to', label: string) => (
    <div className="field">
      <label htmlFor={`l-${k}`}>{label}</label>
      <input
        id={`l-${k}`}
        type="date"
        value={filters[k]}
        onChange={(e) => setFilters({ ...filters, [k]: e.target.value })}
      />
    </div>
  );
  const sel = (k: 'store' | 'da', label: string, options: readonly string[]) => (
    <div className="field">
      <label htmlFor={`l-${k}`}>{label}</label>
      <select
        id={`l-${k}`}
        value={filters[k]}
        onChange={(e) => setFilters({ ...filters, [k]: e.target.value })}
      >
        <option value="">{copy.admin.filters.all}</option>
        {options.map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
    </div>
  );
  const yesNo = (v: boolean | null) => (v === null ? '' : v ? t.yes : t.no);

  return (
    <>
      <section className="card">
        <h1 className="title-md">{t.title}</h1>
        <p className="small muted">{t.intro}</p>
        <form
          className="form-grid"
          style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setApplied(filters);
          }}
        >
          {date('from', copy.admin.filters.from)}
          {date('to', copy.admin.filters.to)}
          {sel('store', copy.admin.filters.store, GUARDIAN_STORES)}
          {sel('da', copy.admin.filters.da, DA_NAMES)}
          <div className="field" style={{ justifyContent: 'flex-end' }}>
            <button className="btn btn-primary" type="submit">
              {copy.admin.filters.apply}
            </button>
          </div>
        </form>
        <div className="row between" style={{ marginTop: 12 }}>
          <a
            className="btn btn-secondary btn-sm"
            href={`/api/admin/leads.csv?${qs(applied)}`}
            data-testid="export-leads"
          >
            {copy.admin.exportCsv}
          </a>
          {data && <span className="small">{fill(t.total, { total: data.total })}</span>}
        </div>
      </section>

      {error && <p className="notice">{copy.errors.INTERNAL}</p>}

      <section className="card">
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Tabel, geser untuk melihat semua kolom"
        >
          <table className="table" data-testid="leads-table">
            <thead>
              <tr>
                {Object.values(t.table).map((h) => (
                  <th scope="col" key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data?.rows.length === 0 && (
                <tr>
                  <td colSpan={Object.keys(t.table).length}>{copy.admin.empty}</td>
                </tr>
              )}
              {data?.rows.map((r) => (
                <tr key={r.id}>
                  <td className="nowrap">{dt.format(new Date(r.createdAt))}</td>
                  <td>{r.name}</td>
                  <td className="nowrap">{r.phone}</td>
                  <td>{r.email}</td>
                  <td>{yesNo(r.marketing)}</td>
                  <td>{yesNo(r.emailed)}</td>
                  <td>{r.storeName ?? t.notRecorded}</td>
                  <td>{r.daName ?? ''}</td>
                  <td>{copy.profiles[r.profile as 'stable']?.badge ?? r.profile}</td>
                  <td>{r.products}</td>
                  <td>{yesNo(r.purchase)}</td>
                  <td className="num-cell">{r.skuCount ?? ''}</td>
                  <td className="num-cell">{r.basketIdr === null ? '' : idr.format(r.basketIdr)}</td>
                  <td>{r.reward ?? ''}</td>
                  <td className="small">
                    <code>{r.id}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data && (
          <div className="row between" style={{ marginTop: 12 }}>
            <button
              className="btn btn-secondary btn-sm"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              {copy.admin.prev}
            </button>
            <span className="small">{fill(copy.admin.page, { page, pages: data.pages })}</span>
            <button
              className="btn btn-secondary btn-sm"
              disabled={page >= data.pages}
              onClick={() => setPage(page + 1)}
            >
              {copy.admin.next}
            </button>
          </div>
        )}
      </section>
    </>
  );
}
