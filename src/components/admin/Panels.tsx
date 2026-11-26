'use client';

import { useCallback, useEffect, useState } from 'react';
import * as copy from '@/copy/id';
import { api, ApiClientError } from '@/lib/api';

const dt = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Jakarta',
});
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 });

function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      setData(await api<T>(path));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiClientError ? (copy.errors[e.code] ?? e.code) : copy.errors.INTERNAL!);
    }
  }, [path]);
  useEffect(() => {
    // Fetching from the API is synchronising with an external system; state is set after the response.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
  }, [reload]);
  return { data, error, reload };
}

function Msg({ text, error }: { text: string | null; error?: boolean }) {
  if (!text) return null;
  return (
    <p className={error ? 'error-text' : 'notice info'} role={error ? 'alert' : 'status'}>
      {text}
    </p>
  );
}

async function run(
  fn: () => Promise<unknown>,
  setMsg: (m: { text: string; error?: boolean } | null) => void,
  after?: () => void,
) {
  try {
    await fn();
    setMsg({ text: copy.admin.saved });
    after?.();
  } catch (e) {
    setMsg({
      text:
        e instanceof ApiClientError ? `${copy.errors[e.code] ?? e.code} (${e.code})` : copy.errors.INTERNAL!,
      error: true,
    });
  }
}

/* ---------- users ---------- */

type UserRow = {
  id: string;
  username: string;
  displayName: string;
  role: 'admin' | 'da';
  active: boolean;
  lastLoginAt: string | null;
  storeIds: string[];
};
type StoreRow = { id: string; name: string; guardianName: string; city: string; active: boolean };

export function Users() {
  const users = useLoad<{ users: UserRow[] }>('/api/admin/users');
  const stores = useLoad<{ stores: StoreRow[] }>('/api/admin/stores');
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [form, setForm] = useState({
    username: '',
    displayName: '',
    role: 'da' as 'admin' | 'da',
    password: '',
    storeIds: [] as string[],
  });

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    void run(
      () => api('/api/admin/users', { body: form }),
      setMsg,
      () => {
        setForm({ username: '', displayName: '', role: 'da', password: '', storeIds: [] });
        void users.reload();
      },
    );
  };
  const update = (id: string, body: Record<string, unknown>) =>
    void run(
      () => api(`/api/admin/users/${id}`, { method: 'PATCH', body }),
      setMsg,
      () => void users.reload(),
    );

  return (
    <>
      <section className="card">
        <h1 className="title-md">{copy.admin.nav.users}</h1>
        <Msg text={msg?.text ?? users.error} error={msg?.error ?? Boolean(users.error)} />
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Tabel, geser untuk melihat semua kolom"
        >
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Username</th>
                <th scope="col">Nama</th>
                <th scope="col">Peran</th>
                <th scope="col">Toko</th>
                <th scope="col">Status</th>
                <th scope="col">Terakhir masuk</th>
                <th scope="col">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {users.data?.users.map((u) => (
                <tr key={u.id}>
                  <td>{u.username}</td>
                  <td>{u.displayName}</td>
                  <td>{u.role}</td>
                  <td>
                    <select
                      multiple
                      aria-label={`Toko untuk ${u.username}`}
                      value={u.storeIds}
                      onChange={(e) =>
                        update(u.id, { storeIds: [...e.target.selectedOptions].map((o) => o.value) })
                      }
                      style={{ minWidth: 180 }}
                    >
                      {stores.data?.stores.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>{u.active ? copy.admin.active : copy.admin.inactive}</td>
                  <td>{u.lastLoginAt ? dt.format(new Date(u.lastLoginAt)) : ''}</td>
                  <td>
                    <div className="row">
                      <button
                        className="btn btn-sm btn-secondary"
                        onClick={() => update(u.id, { active: !u.active })}
                      >
                        {u.active ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                      <button
                        className="btn btn-sm btn-ghost"
                        onClick={() => {
                          const pw = window.prompt('Kata sandi baru (minimal 10 karakter)');
                          if (pw) update(u.id, { password: pw });
                        }}
                      >
                        Atur ulang sandi
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <form className="card" onSubmit={create}>
        <h2 className="title-md" style={{ fontSize: 20 }}>
          {copy.admin.create}
        </h2>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="nu">Username</label>
            <input
              id="nu"
              required
              minLength={3}
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              autoComplete="off"
            />
          </div>
          <div className="field">
            <label htmlFor="nd">Nama tampilan</label>
            <input
              id="nd"
              required
              value={form.displayName}
              onChange={(e) => setForm({ ...form, displayName: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="nr">Peran</label>
            <select
              id="nr"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value as 'admin' | 'da' })}
            >
              <option value="da">Dermo Advisor</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="np">Kata sandi awal (minimal 10 karakter)</label>
            <input
              id="np"
              type="password"
              required
              minLength={10}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              autoComplete="new-password"
            />
          </div>
          <div className="field full">
            <label htmlFor="ns">Toko</label>
            <select
              id="ns"
              multiple
              value={form.storeIds}
              onChange={(e) =>
                setForm({ ...form, storeIds: [...e.target.selectedOptions].map((o) => o.value) })
              }
            >
              {stores.data?.stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button className="btn btn-primary" style={{ marginTop: 14 }} type="submit">
          {copy.admin.create}
        </button>
      </form>
    </>
  );
}

/* ---------- stores ---------- */

export function Stores() {
  const stores = useLoad<{ stores: StoreRow[] }>('/api/admin/stores');
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [form, setForm] = useState({ name: '', guardianName: '', city: '', active: true });
  const save = (id: string | null, body: Omit<StoreRow, 'id'>) =>
    void run(
      () =>
        api(id ? `/api/admin/stores/${id}` : '/api/admin/stores', { method: id ? 'PATCH' : 'POST', body }),
      setMsg,
      () => void stores.reload(),
    );
  return (
    <>
      <section className="card">
        <h1 className="title-md">{copy.admin.nav.stores}</h1>
        <p className="small muted">
          Impor daftar toko lengkap dengan perintah server: npm run stores:import (lihat docs/DEPLOY.md).
        </p>
        <Msg text={msg?.text ?? stores.error} error={msg?.error ?? Boolean(stores.error)} />
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Nama (Regenesis)</th>
              <th scope="col">Nama Guardian</th>
              <th scope="col">Kota</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {stores.data?.stores.map((s) => (
              <tr key={s.id}>
                <td>{s.name}</td>
                <td>{s.guardianName}</td>
                <td>{s.city}</td>
                <td>
                  <button
                    className="btn btn-sm btn-secondary"
                    onClick={() =>
                      save(s.id, {
                        name: s.name,
                        guardianName: s.guardianName,
                        city: s.city,
                        active: !s.active,
                      })
                    }
                  >
                    {s.active ? copy.admin.active : copy.admin.inactive}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          save(null, form);
          setForm({ name: '', guardianName: '', city: '', active: true });
        }}
      >
        <h2 className="title-md" style={{ fontSize: 20 }}>
          {copy.admin.create}
        </h2>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="sn">Nama (Regenesis)</label>
            <input
              id="sn"
              required
              minLength={2}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="sg">Nama Guardian</label>
            <input
              id="sg"
              required
              minLength={2}
              value={form.guardianName}
              onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="sc">Kota</label>
            <input id="sc" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          </div>
        </div>
        <button className="btn btn-primary" style={{ marginTop: 14 }} type="submit">
          {copy.admin.create}
        </button>
      </form>
    </>
  );
}

/* ---------- products ---------- */

type ProductRow = {
  key: string;
  skuCode: string;
  name: string;
  category: string;
  description: string;
  image: string;
  active: boolean;
};

export function Products() {
  const products = useLoad<{ products: ProductRow[] }>('/api/admin/products');
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const save = (key: string, body: Record<string, unknown>) =>
    void run(
      () => api(`/api/admin/products/${key}`, { method: 'PATCH', body }),
      setMsg,
      () => void products.reload(),
    );
  return (
    <section className="card">
      <h1 className="title-md">{copy.admin.nav.products}</h1>
      <p className="small muted">
        Rekomendasi hanya memuat produk aktif. Deskripsi Indonesia menunggu copy resmi dari CMP; jangan
        menambahkan klaim produk.
      </p>
      <Msg text={msg?.text ?? products.error} error={msg?.error ?? Boolean(products.error)} />
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Produk</th>
            <th scope="col">SKU</th>
            <th scope="col">Deskripsi (Indonesia)</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {products.data?.products.map((p) => (
            <tr key={p.key}>
              <td>
                <div className="row" style={{ flexWrap: 'nowrap' }}>
                  <img src={p.image} alt="" style={{ height: 48, width: 32, objectFit: 'contain' }} />
                  {p.name}
                </div>
              </td>
              <td className="small">{p.skuCode}</td>
              <td>
                <div className="row" style={{ flexWrap: 'nowrap' }}>
                  <input
                    aria-label={`Deskripsi ${p.name}`}
                    value={drafts[p.key] ?? p.description}
                    maxLength={300}
                    onChange={(e) => setDrafts({ ...drafts, [p.key]: e.target.value })}
                    style={{
                      minWidth: 220,
                      minHeight: 44,
                      borderRadius: 10,
                      border: '1.5px solid var(--line)',
                      padding: '0 10px',
                    }}
                  />
                  <button
                    className="btn btn-sm btn-secondary"
                    onClick={() => save(p.key, { description: drafts[p.key] ?? p.description })}
                  >
                    {copy.admin.save}
                  </button>
                </div>
              </td>
              <td>
                <button
                  className="btn btn-sm btn-secondary"
                  onClick={() => save(p.key, { active: !p.active })}
                  data-testid={`product-toggle-${p.key}`}
                >
                  {p.active ? copy.admin.active : copy.admin.inactive}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/* ---------- AI usage and kill switch ---------- */

type AiReport = {
  perDay: {
    day: string;
    calls: number;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    costUsd: number;
    errors: number;
    avgLatencyMs: number;
  }[];
  perModel: { provider: string; model: string; promptVersion: string; calls: number; costUsd: number }[];
  month: { costUsd: number; calls: number };
  availability: { available: boolean; reason: string };
};
type Settings = { aiEnabled: boolean; aiDailyCallCap: number | null; aiMonthlyBudgetUsd: number | null };

export function AiUsage() {
  const report = useLoad<AiReport>('/api/admin/ai-usage');
  const settings = useLoad<Settings>('/api/admin/settings');
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const save = (body: Partial<Settings>) => {
    if (body.aiEnabled !== undefined) setOptimistic(body.aiEnabled);
    void run(
      () => api('/api/admin/settings', { body }),
      setMsg,
      () => {
        void settings.reload().then(() => setOptimistic(null));
        void report.reload();
      },
    );
  };
  const r = report.data;
  const enabled = optimistic ?? settings.data?.aiEnabled ?? false;
  return (
    <>
      <section className="card">
        <h1 className="title-md">{copy.admin.nav.ai}</h1>
        <Msg text={msg?.text ?? report.error} error={msg?.error ?? Boolean(report.error)} />
        {settings.data && (
          <label className="check" style={{ maxWidth: 520 }}>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => save({ aiEnabled: e.target.checked })}
              data-testid="ai-kill-switch"
            />
            <span>
              <strong>{copy.admin.aiEnabled}</strong>
              {r
                ? r.availability.available
                  ? 'Tersedia untuk DA.'
                  : `Tidak tersedia (${r.availability.reason}).`
                : ''}
            </span>
          </label>
        )}
        {r && (
          <div className="kpis" style={{ marginTop: 14 }}>
            <div className="kpi">
              <div className="v">{r.month.calls}</div>
              <div className="k">Panggilan bulan ini</div>
            </div>
            <div className="kpi">
              <div className="v">{usd.format(r.month.costUsd)}</div>
              <div className="k">Estimasi biaya bulan ini</div>
            </div>
          </div>
        )}
      </section>
      <section className="card">
        <h2 className="title-md" style={{ fontSize: 20 }}>
          Per hari (30 hari)
        </h2>
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Tabel, geser untuk melihat semua kolom"
        >
          <table className="table" data-testid="ai-usage-table">
            <thead>
              <tr>
                <th scope="col">Tanggal</th>
                <th scope="col" className="num-cell">
                  Panggilan
                </th>
                <th scope="col" className="num-cell">
                  Token input
                </th>
                <th scope="col" className="num-cell">
                  Token output
                </th>
                <th scope="col" className="num-cell">
                  Token thinking
                </th>
                <th scope="col" className="num-cell">
                  Estimasi biaya
                </th>
                <th scope="col" className="num-cell">
                  Tingkat error
                </th>
                <th scope="col" className="num-cell">
                  Latensi rata-rata
                </th>
              </tr>
            </thead>
            <tbody>
              {r?.perDay.length === 0 && (
                <tr>
                  <td colSpan={8}>{copy.admin.empty}</td>
                </tr>
              )}
              {r?.perDay.map((d) => (
                <tr key={d.day}>
                  <td>{d.day}</td>
                  <td className="num-cell">{d.calls}</td>
                  <td className="num-cell">{d.inputTokens}</td>
                  <td className="num-cell">{d.outputTokens}</td>
                  <td className="num-cell">{d.thinkingTokens}</td>
                  <td className="num-cell">{usd.format(d.costUsd)}</td>
                  <td className="num-cell">
                    {d.calls ? `${((d.errors / d.calls) * 100).toFixed(1)}%` : '0%'}
                  </td>
                  <td className="num-cell">{Math.round(d.avgLatencyMs)} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h2 className="title-md" style={{ fontSize: 18, marginTop: 16 }}>
          Per model
        </h2>
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Provider</th>
              <th scope="col">Model</th>
              <th scope="col">Prompt</th>
              <th scope="col" className="num-cell">
                Panggilan
              </th>
              <th scope="col" className="num-cell">
                Biaya
              </th>
            </tr>
          </thead>
          <tbody>
            {r?.perModel.map((m) => (
              <tr key={`${m.provider}-${m.model}-${m.promptVersion}`}>
                <td>{m.provider}</td>
                <td>{m.model}</td>
                <td>{m.promptVersion}</td>
                <td className="num-cell">{m.calls}</td>
                <td className="num-cell">{usd.format(m.costUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

/* ---------- deletion ---------- */

export function Deletion() {
  const [ref, setRef] = useState('');
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const isUuid = /^[0-9a-f-]{36}$/i.test(ref.trim());
  const del = async () => {
    try {
      if (isUuid) await api(`/api/admin/consultations/${ref.trim()}`, { method: 'DELETE' });
      else await api('/api/admin/consultations/by-code', { body: { code: ref.trim() } });
      setMsg({ text: copy.admin.deleted });
      setRef('');
    } catch (e) {
      setMsg({
        text: e instanceof ApiClientError ? (copy.errors[e.code] ?? e.code) : copy.errors.INTERNAL!,
        error: true,
      });
    } finally {
      setConfirming(false);
    }
  };
  return (
    <section className="card">
      <h1 className="title-md">{copy.admin.nav.deletion}</h1>
      <p className="muted">
        Menghapus konsultasi, jawaban, analisis, hasil, dan catatan hasil. Bukti persetujuan disimpan dalam
        bentuk minimal dan ditandai ditarik. Tindakan ini tercatat di audit log dan tidak dapat dibatalkan.
      </p>
      <div className="field" style={{ maxWidth: 420 }}>
        <label htmlFor="del-ref">{copy.admin.deleteByCode}</label>
        <input
          id="del-ref"
          value={ref}
          onChange={(e) => setRef(e.target.value)}
          autoComplete="off"
          data-testid="delete-ref"
        />
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        {!confirming ? (
          <button
            className="btn btn-danger"
            disabled={ref.trim().length < 8}
            onClick={() => setConfirming(true)}
            data-testid="delete-start"
          >
            {copy.admin.deleteConfirm}
          </button>
        ) : (
          <>
            <button className="btn btn-danger" onClick={() => void del()} data-testid="delete-confirm">
              Ya, hapus permanen
            </button>
            <button className="btn btn-secondary" onClick={() => setConfirming(false)}>
              Batal
            </button>
          </>
        )}
      </div>
      <Msg text={msg?.text ?? null} error={msg?.error} />
    </section>
  );
}

/* ---------- audit ---------- */

type AuditRow = {
  id: number;
  at: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  detail: unknown;
  actor: string | null;
};

export function Audit() {
  const a = useLoad<{ entries: AuditRow[] }>('/api/admin/audit');
  return (
    <section className="card">
      <h1 className="title-md">{copy.admin.nav.audit}</h1>
      <Msg text={a.error} error />
      <div
        className="table-wrap"
        tabIndex={0}
        role="region"
        aria-label="Tabel, geser untuk melihat semua kolom"
      >
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Waktu</th>
              <th scope="col">Pelaku</th>
              <th scope="col">Aksi</th>
              <th scope="col">Target</th>
              <th scope="col">Detail</th>
            </tr>
          </thead>
          <tbody>
            {a.data?.entries.map((e) => (
              <tr key={e.id}>
                <td>{dt.format(new Date(e.at))}</td>
                <td>{e.actor ?? 'sistem'}</td>
                <td>{e.action}</td>
                <td className="small">{[e.targetType, e.targetId].filter(Boolean).join(' ')}</td>
                <td className="small">
                  <code>{JSON.stringify(e.detail)}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
