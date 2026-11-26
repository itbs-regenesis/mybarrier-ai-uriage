'use client';

import { useCallback, useEffect, useState } from 'react';
import * as copy from '@/copy/id';
import { fill } from '@/copy/id';
import { PROFILES } from '@/domain/questionnaire';
import { api } from '@/lib/api';

type Row = {
  id: string;
  startedAt: string;
  storeName: string;
  daName: string;
  ageRange: string;
  offline: boolean;
  profile: string;
  basis: string;
  score: number;
  concern: string;
  purchase: boolean | null;
  skuCount: number | null;
  basketIdr: number | null;
  reward: string | null;
  notes: string | null;
};
type Summary = {
  consultations: number;
  withOutcome: number;
  purchases: number;
  conversionRate: number;
  avgBasketIdr: number;
  avgSkuCount: number;
  withPhoto: number;
  perProfile: Record<string, number>;
  perStore: { name: string; n: number; purchases: number }[];
  perDa: { name: string; n: number; purchases: number }[];
};
type Filters = { from: string; to: string; storeId: string; daId: string; profile: string };

const idr = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const pct = new Intl.NumberFormat('id-ID', { style: 'percent', maximumFractionDigits: 1 });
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

export function Dashboard() {
  const [filters, setFilters] = useState<Filters>({ from: '', to: '', storeId: '', daId: '', profile: '' });
  const [applied, setApplied] = useState<Filters>(filters);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ rows: Row[]; total: number; pages: number } | null>(null);
  const [sum, setSum] = useState<Summary | null>(null);
  const [stores, setStores] = useState<{ id: string; name: string }[]>([]);
  const [users, setUsers] = useState<{ id: string; username: string }[]>([]);
  const [error, setError] = useState(false);

  useEffect(() => {
    void api<{ stores: { id: string; name: string }[] }>('/api/admin/stores').then((r) =>
      setStores(r.stores),
    );
    void api<{ users: { id: string; username: string }[] }>('/api/admin/users').then((r) =>
      setUsers(r.users),
    );
  }, []);

  const load = useCallback(async () => {
    try {
      const [rows, s] = await Promise.all([
        api<{ rows: Row[]; total: number; pages: number }>(`/api/admin/outcomes?${qs(applied, page)}`),
        api<Summary>(`/api/admin/summary?${qs(applied)}`),
      ]);
      setData(rows);
      setSum(s);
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

  const sel = (k: keyof Filters, label: string, options: [string, string][]) => (
    <div className="field">
      <label htmlFor={`f-${k}`}>{label}</label>
      <select
        id={`f-${k}`}
        value={filters[k]}
        onChange={(e) => setFilters({ ...filters, [k]: e.target.value })}
      >
        <option value="">{copy.admin.filters.all}</option>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <>
      <section className="card">
        <h1 className="title-md">{copy.admin.nav.dashboard}</h1>
        <form
          className="form-grid"
          style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setApplied(filters);
          }}
        >
          <div className="field">
            <label htmlFor="f-from">{copy.admin.filters.from}</label>
            <input
              id="f-from"
              type="date"
              value={filters.from}
              onChange={(e) => setFilters({ ...filters, from: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="f-to">{copy.admin.filters.to}</label>
            <input
              id="f-to"
              type="date"
              value={filters.to}
              onChange={(e) => setFilters({ ...filters, to: e.target.value })}
            />
          </div>
          {sel(
            'storeId',
            copy.admin.filters.store,
            stores.map((s) => [s.id, s.name]),
          )}
          {sel(
            'daId',
            copy.admin.filters.da,
            users.map((u) => [u.id, u.username]),
          )}
          {sel(
            'profile',
            copy.admin.filters.profile,
            PROFILES.map((p) => [p, copy.profiles[p].badge]),
          )}
          <div className="field" style={{ justifyContent: 'flex-end' }}>
            <button className="btn btn-primary" type="submit">
              {copy.admin.filters.apply}
            </button>
          </div>
        </form>
        <div className="row" style={{ marginTop: 12 }}>
          <a
            className="btn btn-secondary btn-sm"
            href={`/api/admin/export.csv?${qs(applied)}`}
            data-testid="export-csv"
          >
            {copy.admin.exportCsv}
          </a>
        </div>
      </section>

      {error && <p className="notice">{copy.errors.INTERNAL}</p>}

      {sum && (
        <section className="kpis" aria-label="Ringkasan">
          {(
            [
              [copy.admin.summary.consultations, String(sum.consultations)],
              [copy.admin.summary.withOutcome, String(sum.withOutcome)],
              [copy.admin.summary.conversion, pct.format(sum.conversionRate)],
              [copy.admin.summary.avgBasket, idr.format(sum.avgBasketIdr)],
              [copy.admin.summary.avgSku, String(sum.avgSkuCount)],
              [copy.admin.summary.photoShare, String(sum.withPhoto)],
              ...PROFILES.map(
                (p) => [copy.profiles[p].badge, String(sum.perProfile[p] ?? 0)] as [string, string],
              ),
            ] as [string, string][]
          ).map(([k, v]) => (
            <div className="kpi" key={k}>
              <div className="v">{v}</div>
              <div className="k">{k}</div>
            </div>
          ))}
        </section>
      )}

      {sum && (
        <section className="ig-grid">
          {(
            [
              [copy.admin.summary.perStore, sum.perStore],
              [copy.admin.summary.perDa, sum.perDa],
            ] as const
          ).map(([title, list]) => (
            <div className="card" key={title}>
              <h2 className="title-md" style={{ fontSize: 18 }}>
                {title}
              </h2>
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Nama</th>
                    <th scope="col" className="num-cell">
                      {copy.admin.summary.consultations}
                    </th>
                    <th scope="col" className="num-cell">
                      Beli
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((r) => (
                    <tr key={r.name}>
                      <td>{r.name}</td>
                      <td className="num-cell">{r.n}</td>
                      <td className="num-cell">{r.purchases}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </section>
      )}

      <section className="card">
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Tabel, geser untuk melihat semua kolom"
        >
          <table className="table" data-testid="outcomes-table">
            <thead>
              <tr>
                {Object.values(copy.admin.table).map((h) => (
                  <th scope="col" key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data?.rows.length === 0 && (
                <tr>
                  <td colSpan={13}>{copy.admin.empty}</td>
                </tr>
              )}
              {data?.rows.map((r) => (
                <tr key={r.id}>
                  <td>{dt.format(new Date(r.startedAt))}</td>
                  <td>{r.storeName}</td>
                  <td>{r.daName}</td>
                  <td>{r.ageRange}</td>
                  <td>{copy.profiles[r.profile as 'stable']?.badge ?? r.profile}</td>
                  <td>{r.basis === 'questionnaire_and_photo' ? 'Q + foto' : 'Q'}</td>
                  <td className="num-cell">{r.score}</td>
                  <td>{r.concern}</td>
                  <td>{r.purchase === null ? '' : r.purchase ? copy.outcome.yes : copy.outcome.no}</td>
                  <td className="num-cell">{r.skuCount ?? ''}</td>
                  <td className="num-cell">{r.basketIdr === null ? '' : idr.format(r.basketIdr)}</td>
                  <td>{r.reward ?? ''}</td>
                  <td>{r.notes ?? ''}</td>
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
