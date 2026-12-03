import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import postgres from 'postgres';
import { uuidv7 } from '@/domain/uuid';
import { EXPORT_COLUMNS } from '@/domain/csv';
import { DA_NAMES, GUARDIAN_STORES } from '@/domain/event';
import { Client, resetDatabase, startServer, urls } from '../support/testServer';

/**
 * API tests against the real production build and a real PostgreSQL (mock AI and mock email).
 * Event edition: no login for the consultation; admin behind ADMIN_PASSWORD.
 * Requires `npm run build` and the dev database (`npm run db:dev:up`).
 */
const PORT = 3101;
const DB = 'skinbarrier_test';
const BASE = `http://localhost:${PORT}`;
let server: ChildProcess;
let sql: postgres.Sql;
let consentVersionId: string;
const JPEG = readFileSync('public/assets/product-hyseac3.jpg');
const PDF = Buffer.from('%PDF-1.7\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

const count = async (table: string) =>
  Number((await sql.unsafe(`select count(*)::int as n from ${table}`))[0]!.n);
const client = () => new Client(BASE);

async function newConsultation(c = client()) {
  const id = uuidv7();
  const r = await c.req('/api/consultations', {
    body: { id, ageRange: '25-34', consent: { consentVersionId, a: true, b: true } },
  });
  expect(r.status, r.text).toBe(200);
  return id;
}

async function completed(answers = [1, 1, 1, 1, 1, 0]) {
  const c = client();
  const id = await newConsultation(c);
  await c.req(`/api/consultations/${id}/answers`, { method: 'PUT', body: { answers } });
  const r = await c.req(`/api/consultations/${id}/result`, { body: {} });
  expect(r.status, r.text).toBe(200);
  return { c, id, result: r.json.result };
}

function photoForm(
  angle: string,
  opts: { scenario?: string; image?: Buffer; type?: string; quality?: boolean } = {},
) {
  const f = new FormData();
  f.set('angle', angle);
  f.set('clientQualityPassed', String(opts.quality ?? true));
  f.set(
    'image',
    new Blob([new Uint8Array(opts.image ?? JPEG)], { type: opts.type ?? 'image/jpeg' }),
    `${angle}.jpg`,
  );
  if (opts.scenario) f.set('mockScenario', opts.scenario);
  return f;
}

function emailForm(
  opts: { email?: string; consent?: string; pdf?: Buffer; extra?: Record<string, string> } = {},
) {
  const f = new FormData();
  for (const [k, v] of Object.entries(opts.extra ?? {})) f.set(k, v);
  f.set('email', opts.email ?? 'pelanggan@contoh.co.id');
  f.set('consent', opts.consent ?? 'true');
  f.set('pdf', new Blob([new Uint8Array(opts.pdf ?? PDF)], { type: 'application/pdf' }), 'hasil.pdf');
  return f;
}

const outcomeBody = (extra: Record<string, unknown> = {}) => ({
  storeName: GUARDIAN_STORES[6],
  daName: DA_NAMES[2],
  purchase: true,
  skuCount: 2,
  basketIdr: 455000,
  reward: 'SAMPLE',
  notes: 'Suka teksturnya',
  ...extra,
});

beforeAll(async () => {
  await resetDatabase(DB);
  sql = postgres(urls(DB).migrator, { max: 2, onnotice: () => {} });
  consentVersionId = (await sql`select id from consent_versions limit 1`)[0]!.id as string;
  server = await startServer(PORT, DB, {
    AI_MAX_ATTEMPTS_PER_CONSULTATION: '6',
    EMAIL_MAX_PER_CONSULTATION: '3',
  });
}, 120_000);

afterAll(async () => {
  server?.kill();
  await sql?.end();
});

describe('event edition schema', () => {
  it('has no user, session, or store tables', async () => {
    const t = await sql`select table_name from information_schema.tables where table_schema = 'public'`;
    const names = t.map((x) => x.table_name as string);
    for (const gone of ['users', 'sessions', 'stores', 'user_stores']) expect(names).not.toContain(gone);
    expect(names).toEqual(
      expect.arrayContaining(['consultations', 'consent_records', 'outcomes', 'results']),
    );
  });
});

describe('public consultation flow (no login)', () => {
  it('runs questionnaire to result without any account', async () => {
    const { result } = await completed();
    expect(result).toMatchObject({
      questionnaireScore: 5,
      finalProfile: 'stressed',
      basis: 'questionnaire',
      recommendation: { keys: ['thermal', 'serum', 'gel'] },
    });
  });

  it('stores nothing without both consents, refuses minors, unknown fields, and unknown consent versions', async () => {
    const c = client();
    const before = [await count('consultations'), await count('consent_records')];
    for (const consent of [
      { consentVersionId, a: false, b: true },
      { consentVersionId, a: true, b: false },
    ]) {
      expect((await c.req('/api/consultations', { body: { ageRange: '25-34', consent } })).status).toBe(400);
    }
    expect(
      (
        await c.req('/api/consultations', {
          body: { ageRange: 'under18', consent: { consentVersionId, a: true, b: true } },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await c.req('/api/consultations', {
          body: { ageRange: '25-34', name: 'Budi', consent: { consentVersionId, a: true, b: true } },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await c.req('/api/consultations', {
          body: { ageRange: '25-34', consent: { consentVersionId: uuidv7(), a: true, b: true } },
        })
      ).status,
    ).toBe(400);
    expect([await count('consultations'), await count('consent_records')]).toEqual(before);
  });

  it('creates the consultation and its consent evidence together, idempotently', async () => {
    const c = client();
    const id = await newConsultation(c);
    const again = await c.req('/api/consultations', {
      body: { id, ageRange: '25-34', consent: { consentVersionId, a: true, b: true } },
    });
    expect(again.json.created).toBe(false);
    const rec =
      await sql`select consent_a, consent_b, b_given_at, user_agent_hash from consent_records where consultation_id = ${id}`;
    expect(rec).toHaveLength(1);
    expect(rec[0]).toMatchObject({ consent_a: true, consent_b: true });
    expect(rec[0]!.b_given_at).not.toBeNull();
    expect(String(rec[0]!.user_agent_hash)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('refuses writes without the CSRF header or from another origin', async () => {
    const body = { ageRange: '25-34', consent: { consentVersionId, a: true, b: true } };
    expect((await client().req('/api/consultations', { body, csrf: false })).json.error.code).toBe('CSRF');
    expect(
      (await client().req('/api/consultations', { body, origin: 'https://evil.example' })).json.error.code,
    ).toBe('CSRF');
  });

  it('unknown consultation ids are 404', async () => {
    expect(
      (
        await client().req(`/api/consultations/${uuidv7()}/answers`, {
          method: 'PUT',
          body: { answers: [0, 0, 0, 0, 0, 0] },
        })
      ).status,
    ).toBe(404);
    expect((await client().req('/api/consultations/not-a-uuid/result', { body: {} })).status).toBe(404);
  });
});

describe('photo analysis (mock provider)', () => {
  it('analyses three angles and lets a severe photo raise the profile by one level', async () => {
    const c = client();
    const id = await newConsultation(c);
    await c.req(`/api/consultations/${id}/answers`, { method: 'PUT', body: { answers: [0, 0, 0, 0, 0, 0] } });
    for (const a of ['front', 'left', 'right']) {
      const r = await c.req(`/api/consultations/${id}/photos/analyze`, {
        form: photoForm(a, { scenario: 'severe' }),
      });
      expect(r.status, r.text).toBe(200);
    }
    const r = await c.req(`/api/consultations/${id}/result`, { body: {} });
    expect(r.json.result).toMatchObject({
      questionnaireProfile: 'stable',
      finalProfile: 'stressed',
      basis: 'questionnaire_and_photo',
      raisedByPhoto: true,
    });
    expect(await count(`photo_analyses where consultation_id = '${id}'`)).toBe(3);
    const stored = JSON.stringify(
      (await sql`select observation from photo_analyses where consultation_id = ${id}`).map(
        (x) => x.observation,
      ),
    );
    expect(stored).not.toContain(JPEG.subarray(0, 24).toString('base64'));
  });

  it('falls back on invalid JSON and errors (with one retry each) and ignores low confidence', async () => {
    const c = client();
    const id = await newConsultation(c);
    await c.req(`/api/consultations/${id}/answers`, { method: 'PUT', body: { answers: [0, 0, 0, 0, 0, 0] } });
    expect(
      (
        await c.req(`/api/consultations/${id}/photos/analyze`, {
          form: photoForm('front', { scenario: 'invalid_json' }),
        })
      ).json.error.code,
    ).toBe('AI_FAILED');
    expect(
      (
        await c.req(`/api/consultations/${id}/photos/analyze`, {
          form: photoForm('left', { scenario: 'error' }),
        })
      ).json.error.code,
    ).toBe('AI_FAILED');
    expect(
      (
        await c.req(`/api/consultations/${id}/photos/analyze`, {
          form: photoForm('front', { scenario: 'low_confidence' }),
        })
      ).status,
    ).toBe(200);
    const r = await c.req(`/api/consultations/${id}/result`, { body: {} });
    expect(r.json.result).toMatchObject({ finalProfile: 'stable', basis: 'questionnaire' });
    const statuses = (await sql`select status from ai_usage where consultation_id = ${id}`).map(
      (x) => x.status,
    );
    expect(statuses.filter((s) => s === 'invalid_json')).toHaveLength(2);
    expect(statuses.filter((s) => s === 'error')).toHaveLength(2);
  });

  it('caps attempts per consultation and checks type, magic bytes, and size', async () => {
    const c = client();
    const id = await newConsultation(c);
    expect(
      (
        await c.req(`/api/consultations/${id}/photos/analyze`, {
          form: photoForm('front', { type: 'image/png' }),
        })
      ).status,
    ).toBe(415);
    expect(
      (
        await c.req(`/api/consultations/${id}/photos/analyze`, {
          form: photoForm('front', { image: Buffer.from('not a jpeg') }),
        })
      ).status,
    ).toBe(415);
    expect(
      (
        await c.req(`/api/consultations/${id}/photos/analyze`, {
          form: photoForm('front', { image: Buffer.concat([JPEG, Buffer.alloc(3.2 * 1024 * 1024)]) }),
        })
      ).status,
    ).toBe(413);
    for (let i = 0; i < 6; i++)
      expect(
        (
          await c.req(`/api/consultations/${id}/photos/analyze`, {
            form: photoForm('front', { scenario: 'clear' }),
          })
        ).status,
      ).toBe(200);
    expect(
      (
        await c.req(`/api/consultations/${id}/photos/analyze`, {
          form: photoForm('front', { scenario: 'clear' }),
        })
      ).json.error.code,
    ).toBe('PHOTO_LIMIT');
  });
});

describe('outcome with Guardian store and DA from the event lists', () => {
  it('records idempotently and validates the store, the DA, and the reward', async () => {
    const { c, id } = await completed([2, 2, 2, 2, 2, 1]);
    expect((await c.req(`/api/consultations/${id}/outcome`, { body: outcomeBody() })).status).toBe(400);
    expect(
      (
        await c.req(`/api/consultations/${id}/outcome`, {
          body: outcomeBody({ storeName: 'GUARDIAN LAIN' }),
          headers: { 'idempotency-key': uuidv7() },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await c.req(`/api/consultations/${id}/outcome`, {
          body: outcomeBody({ daName: 'BUDI' }),
          headers: { 'idempotency-key': uuidv7() },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await c.req(`/api/consultations/${id}/outcome`, {
          body: outcomeBody({ reward: 'CASHBACK' }),
          headers: { 'idempotency-key': uuidv7() },
        })
      ).status,
    ).toBe(400);
    const key = uuidv7();
    expect(
      (
        await c.req(`/api/consultations/${id}/outcome`, {
          body: outcomeBody(),
          headers: { 'idempotency-key': key },
        })
      ).json,
    ).toEqual({ ok: true, replayed: false });
    expect(
      (
        await c.req(`/api/consultations/${id}/outcome`, {
          body: outcomeBody(),
          headers: { 'idempotency-key': key },
        })
      ).json,
    ).toEqual({ ok: true, replayed: true });
    expect(
      (
        await c.req(`/api/consultations/${id}/outcome`, {
          body: outcomeBody(),
          headers: { 'idempotency-key': uuidv7() },
        })
      ).status,
    ).toBe(409);
    const row = await sql`select store_name, da_name, basket_idr from outcomes where consultation_id = ${id}`;
    expect(row[0]).toEqual({ store_name: GUARDIAN_STORES[6], da_name: DA_NAMES[2], basket_idr: 455000 });
  });

  it('needs a finalised result first', async () => {
    const c = client();
    const id = await newConsultation(c);
    expect(
      (
        await c.req(`/api/consultations/${id}/outcome`, {
          body: outcomeBody(),
          headers: { 'idempotency-key': uuidv7() },
        })
      ).json.error.code,
    ).toBe('CONFLICT');
  });
});

describe('email the analysis (mock email provider)', () => {
  it('sends a PDF, keeps the address only in the leads table, and audits only the event', async () => {
    const { c, id } = await completed();
    const r = await c.req(`/api/consultations/${id}/email`, { form: emailForm() });
    expect(r.status, r.text).toBe(200);
    const dump =
      JSON.stringify(await sql`select * from audit_log where target_id = ${id}`) +
      JSON.stringify(await sql`select * from consultations where id = ${id}`);
    expect(dump).not.toContain('pelanggan@contoh.co.id');
    expect(dump).toContain('email.sent');
    const [lead] = await sql`select * from leads where consultation_id = ${id}`;
    expect(lead).toMatchObject({ email: 'pelanggan@contoh.co.id', name: '', marketing_opt_in: false });
    expect(lead!.email_sent_at).not.toBeNull();
    expect((await sql`select email_sends from consultations where id = ${id}`)[0]!.email_sends).toBe(1);
  });

  it('validates address, consent, file type, and the per-consultation cap', async () => {
    const { c, id } = await completed();
    expect(
      (await c.req(`/api/consultations/${id}/email`, { form: emailForm({ email: 'bukan-email' }) })).status,
    ).toBe(400);
    expect(
      (await c.req(`/api/consultations/${id}/email`, { form: emailForm({ consent: 'false' }) })).status,
    ).toBe(400);
    expect(
      (await c.req(`/api/consultations/${id}/email`, { form: emailForm({ pdf: Buffer.from('<html>') }) }))
        .status,
    ).toBe(415);
    for (let i = 0; i < 3; i++)
      expect((await c.req(`/api/consultations/${id}/email`, { form: emailForm() })).status).toBe(200);
    expect((await c.req(`/api/consultations/${id}/email`, { form: emailForm() })).json.error.code).toBe(
      'EMAIL_LIMIT',
    );
  });

  it('refuses a consultation without a result', async () => {
    const c = client();
    const id = await newConsultation(c);
    expect((await c.req(`/api/consultations/${id}/email`, { form: emailForm() })).status).toBe(404);
  });
});

describe('customer leads (D115, D117)', () => {
  const lead = {
    name: '  Sari   Dewi ',
    phone: '+62 812-3456-7890',
    email: 'sari@contoh.co.id',
    consent: true,
    marketing: true,
  };
  const LEAD_STORE = GUARDIAN_STORES[20];
  const record = (id: string, c: Client, body: Record<string, unknown>) =>
    c.req(`/api/consultations/${id}/outcome`, { body, headers: { 'idempotency-key': uuidv7() } });
  const leadsOf = (id: string) => sql`select * from leads where consultation_id = ${id}`;

  it('stores the optional contact data with the outcome, and nothing when the fields are empty', async () => {
    const a = await completed();
    expect((await record(a.id, a.c, outcomeBody({ storeName: LEAD_STORE }))).status).toBe(200);
    expect(await leadsOf(a.id)).toHaveLength(0);

    const b = await completed();
    const r = await record(b.id, b.c, outcomeBody({ storeName: LEAD_STORE, lead }));
    expect(r.status, r.text).toBe(200);
    const [row] = await leadsOf(b.id);
    expect(row).toMatchObject({
      name: 'Sari Dewi',
      phone: '081234567890',
      email: 'sari@contoh.co.id',
      marketing_opt_in: true,
      consent_version: '0.3-draft',
      email_sent_at: null,
    });

    const name = await completed();
    expect(
      (
        await record(
          name.id,
          name.c,
          outcomeBody({ storeName: LEAD_STORE, lead: { name: 'Budi', consent: true } }),
        )
      ).status,
    ).toBe(200);
    expect((await leadsOf(name.id))[0]).toMatchObject({ name: 'Budi', phone: '', email: '' });
  });

  it('saves the outcome and the lead for every Dermo Advisor on the list (D120)', async () => {
    const store = GUARDIAN_STORES[25];
    for (const daName of DA_NAMES) {
      const { c, id } = await completed();
      const r = await record(id, c, outcomeBody({ storeName: store, daName, lead }));
      expect(r.status, `${daName}: ${r.text}`).toBe(200);
      expect((await sql`select da_name from outcomes where consultation_id = ${id}`)[0]!.da_name).toBe(
        daName,
      );
      expect(await leadsOf(id)).toHaveLength(1);
    }
    const admin = client();
    await admin.adminLogin();
    const list = await admin.req(`/api/admin/leads?store=${encodeURIComponent(store)}&da=YATI`);
    expect(list.status, list.text).toBe(200);
    expect(list.json.total).toBe(1);
  });

  it('refuses contact data without consent or with a bad field, and records no outcome', async () => {
    const { c, id } = await completed();
    for (const bad of [
      { ...lead, consent: false },
      { ...lead, phone: '12' },
      { ...lead, email: 'bukan-email' },
      { consent: true },
      { ...lead, address: 'Jalan Contoh' },
    ]) {
      expect(
        (await record(id, c, outcomeBody({ storeName: LEAD_STORE, lead: bad }))).status,
        JSON.stringify(bad),
      ).toBe(400);
    }
    expect(await leadsOf(id)).toHaveLength(0);
    expect(await sql`select 1 from outcomes where consultation_id = ${id}`).toHaveLength(0);
  });

  it('keeps one lead from email and outcome, lists it with the transaction, exports it, and erases it', async () => {
    const { c, id } = await completed();
    const sent = await c.req(`/api/consultations/${id}/email`, {
      form: emailForm({ extra: { name: 'Rina', phone: '081299998888', marketing: 'false' } }),
    });
    expect(sent.status, sent.text).toBe(200);
    expect((await leadsOf(id))[0]).toMatchObject({ name: 'Rina', phone: '081299998888' });
    const same = { ...lead, name: '=Rina', email: 'pelanggan@contoh.co.id' };
    expect((await record(id, c, outcomeBody({ storeName: LEAD_STORE, lead: same }))).status).toBe(200);
    const [row] = await leadsOf(id);
    expect(await leadsOf(id)).toHaveLength(1);
    expect(row!.email_sent_at).not.toBeNull();

    const admin = client();
    await admin.adminLogin();
    const list = await admin.req('/api/admin/leads');
    expect(list.status, list.text).toBe(200);
    const found = list.json.rows.find((x: { id: string }) => x.id === id);
    expect(found).toMatchObject({
      name: '=Rina',
      phone: '0812-3456-7890',
      email: 'pelanggan@contoh.co.id',
      marketing: true,
      emailed: true,
      storeName: LEAD_STORE,
      purchase: true,
      basketIdr: 455000,
    });
    expect(found.products.length).toBeGreaterThan(0);

    const csv = await admin.req(`/api/admin/leads.csv?store=${encodeURIComponent(LEAD_STORE)}`);
    expect(csv.status).toBe(200);
    expect(csv.headers.get('content-disposition')).toContain('Leads_');
    expect(csv.text).toContain('"timestamp_wib","name","phone","email"');
    expect(csv.text).toContain(`"'=Rina","0812-3456-7890","pelanggan@contoh.co.id","yes","yes"`);

    // Nothing personal reaches the audit log.
    const audit = JSON.stringify(await sql`select * from audit_log`);
    expect(audit).toContain('export.leads');
    for (const secret of ['Rina', 'pelanggan@contoh.co.id', '0812']) expect(audit).not.toContain(secret);

    expect((await admin.req(`/api/admin/consultations/${id}`, { method: 'DELETE' })).status).toBe(200);
    expect(await leadsOf(id)).toHaveLength(0);
  });

  it('purges old consultations together with their leads', async () => {
    const { c, id } = await completed();
    expect((await record(id, c, outcomeBody({ storeName: LEAD_STORE, lead }))).status).toBe(200);
    await sql`update consultations set started_at = now() - interval '30 months' where id = ${id}`;
    const out = execFileSync(process.execPath, ['--import', 'tsx', 'scripts/purge.ts', '--apply'], {
      env: { ...process.env, MIGRATOR_DATABASE_URL: urls(DB).migrator, RETENTION_MONTHS: '24' },
      encoding: 'utf8',
    });
    expect(out).toContain('"mode":"apply"');
    expect(await leadsOf(id)).toHaveLength(0);
    expect(await sql`select 1 from consultations where id = ${id}`).toHaveLength(0);
  });
});

describe('online only (D081)', () => {
  it('has no offline sync endpoint, and a retried create is idempotent', async () => {
    const c = client();
    const id = uuidv7();
    const now = new Date().toISOString();
    const bundle = {
      id,
      startedAt: now,
      finishedAt: now,
      ageRange: '35-44',
      consent: { consentVersionId, a: true, b: true },
      answers: [3, 3, 3, 3, 3, 3],
    };
    expect((await c.req('/api/consultations/offline-sync', { body: bundle })).status).toBe(404);
    const create = { id, ageRange: '35-44', consent: { consentVersionId, a: true, b: true } };
    expect((await c.req('/api/consultations', { body: create })).json).toEqual({ id, created: true });
    expect((await c.req('/api/consultations', { body: create })).json).toEqual({ id, created: false });
    const rows = await sql`select count(*)::int as n from consent_records where consultation_id = ${id}`;
    expect(rows[0]?.n).toBe(1);
  });
});

describe('admin (single password)', () => {
  it('locks every admin route without the admin cookie', async () => {
    const c = client();
    for (const p of [
      '/api/admin/outcomes',
      '/api/admin/summary',
      '/api/admin/export.csv',
      '/api/admin/leads',
      '/api/admin/leads.csv',
      '/api/admin/ai-usage',
      '/api/admin/settings',
      '/api/admin/audit',
      '/api/admin/products',
    ]) {
      expect((await c.req(p)).status, p).toBe(401);
    }
    expect((await c.req('/api/admin/settings', { body: { aiEnabled: false } })).status).toBe(401);
  });

  it('rejects a wrong password, accepts the right one, and logs out', async () => {
    const c = client();
    expect((await c.adminLogin('wrong-password')).status).toBe(401);
    const ok = await c.adminLogin();
    expect(ok.status).toBe(200);
    const cookie = ok.headers.getSetCookie().join(';').toLowerCase();
    expect(cookie).toContain('httponly');
    expect(cookie).toContain('samesite=strict');
    expect((await c.req('/api/admin/summary')).status).toBe(200);
    await c.req('/api/admin/logout', { body: {} });
    expect((await c.req('/api/admin/summary')).status).toBe(401);
    expect(
      (await c.req('/api/admin/summary', { headers: { cookie: 'sb_admin=9999999999999.forged' } })).status,
    ).toBe(401);
  });

  it('the kill switch disables photo analysis immediately', async () => {
    const admin = client();
    await admin.adminLogin();
    expect((await client().req('/api/ai/status')).json.available).toBe(true);
    await admin.req('/api/admin/settings', { body: { aiEnabled: false } });
    expect((await client().req('/api/ai/status')).json.available).toBe(false);
    const c = client();
    const id = await newConsultation(c);
    expect(
      (await c.req(`/api/consultations/${id}/photos/analyze`, { form: photoForm('front') })).json.error.code,
    ).toBe('AI_UNAVAILABLE');
    await admin.req('/api/admin/settings', { body: { aiEnabled: true } });
  });

  it('exports CSV with BOM and the agreed columns, filters by store and DA, and audits the export', async () => {
    const admin = client();
    await admin.adminLogin();
    const r = await admin.req('/api/admin/export.csv');
    const raw = new Uint8Array(
      await (
        await fetch(`${BASE}/api/admin/export.csv`, { headers: { cookie: admin.cookie } })
      ).arrayBuffer(),
    );
    expect([...raw.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(r.text.split('\r\n')[0]).toBe(EXPORT_COLUMNS.map((c) => `"${c}"`).join(','));
    expect(r.text).toContain(`"${GUARDIAN_STORES[6]}"`);
    const s = await admin.req(
      `/api/admin/summary?store=${encodeURIComponent(GUARDIAN_STORES[6])}&da=${DA_NAMES[2]}`,
    );
    expect(s.json.consultations).toBe(1);
    expect(s.json.perStore[0].name).toBe(GUARDIAN_STORES[6]);
    expect((await admin.req('/api/admin/summary?store=UNKNOWN')).status).toBe(400);
    expect(await count("audit_log where action = 'export.csv'")).toBeGreaterThan(0);
  });

  it('deletes by id with a full cascade and keeps a withdrawn consent record', async () => {
    const admin = client();
    await admin.adminLogin();
    const { c, id } = await completed();
    await c.req(`/api/consultations/${id}/outcome`, {
      body: outcomeBody(),
      headers: { 'idempotency-key': uuidv7() },
    });
    expect((await admin.req(`/api/admin/consultations/${id}`, { method: 'DELETE' })).json).toEqual({
      deleted: true,
      id,
    });
    for (const t of [
      'consultations where id',
      'answers where consultation_id',
      'results where consultation_id',
      'outcomes where consultation_id',
    ]) {
      expect(Number((await sql.unsafe(`select count(*)::int as n from ${t} = $1`, [id]))[0]!.n), t).toBe(0);
    }
    expect(
      (await sql`select withdrawn_at from consent_records where consultation_id = ${id}`)[0]!.withdrawn_at,
    ).not.toBeNull();
    expect(await count(`audit_log where action = 'consultation.delete' and target_id = '${id}'`)).toBe(1);
  });

  it('product deactivation removes the product from recommendations', async () => {
    const admin = client();
    await admin.adminLogin();
    expect(
      (await admin.req('/api/admin/products/serum', { method: 'PATCH', body: { active: false } })).status,
    ).toBe(200);
    const { result } = await completed();
    expect(result.recommendation.keys).toEqual(['thermal', 'gel']);
    await admin.req('/api/admin/products/serum', { method: 'PATCH', body: { active: true } });
  });

  it('the audit log and consent evidence are protected from the application role', async () => {
    const app = postgres(urls(DB).app, { max: 1, onnotice: () => {} });
    await expect(app`update audit_log set action = 'x'`).rejects.toThrow(/permission denied/);
    await expect(app`delete from consent_records`).rejects.toThrow(/permission denied/);
    await expect(app`update consent_records set consent_a = false`).rejects.toThrow(/permission denied/);
    await app.end();
  });
});

describe('attack payloads (D095)', () => {
  const SQLI = "x' OR '1'='1'; DROP TABLE consultations;--";

  it('treats SQL injection payloads as data or refuses them, never as SQL', async () => {
    const before = await count('consultations');
    expect(
      (await client().req(`/api/consultations/${encodeURIComponent(SQLI)}/result`, { body: {} })).status,
    ).toBe(404);
    const { c, id } = await completed([1, 2, 1, 2, 1, 0]);
    const r = await c.req(`/api/consultations/${id}/outcome`, {
      body: outcomeBody({ notes: SQLI }),
      headers: { 'idempotency-key': uuidv7() },
    });
    expect(r.status, r.text).toBe(200);
    const stored = await sql`select notes from outcomes where consultation_id = ${id}`;
    expect(stored[0]!.notes).toBe(SQLI);
    expect(await count('consultations')).toBe(before + 1);
    const admin = client();
    await admin.adminLogin();
    expect((await admin.req(`/api/admin/summary?store=${encodeURIComponent(SQLI)}`)).status).toBe(400);
    expect(
      (await admin.req(`/api/admin/consultations/${encodeURIComponent(SQLI)}`, { method: 'DELETE' })).status,
    ).toBe(404);
  });

  it('refuses email header injection and a forged admin cookie', async () => {
    const { c, id } = await completed();
    const r = await c.req(`/api/consultations/${id}/email`, {
      form: emailForm({ email: 'a@contoh.co.id' + String.fromCharCode(13, 10) + 'Bcc: korban@contoh.co.id' }),
    });
    expect(r.status).toBe(400);
    const forged = await fetch(`${BASE}/api/admin/summary`, {
      headers: { cookie: `sb_admin=${Date.now() + 3600_000}.forged-signature` },
    });
    expect(forged.status).toBe(401);
  });
});

describe('browser error reports (D112)', () => {
  const report = {
    kind: 'render',
    message: 'TypeError: x is undefined (pelanggan@contoh.co.id)',
    stack: 'at a (page.js:1:2)\nat b (page.js:3:4)',
    where: 'section:face',
    path: '/',
    viewport: '810x1080@2',
    ua: 'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X)',
  };

  it('accepts a report with the CSRF header and stores nothing in the database', async () => {
    const before = await count('consultations');
    const r = await client().req('/api/client-errors', { body: report });
    expect(r.status, r.text).toBe(204);
    expect(await count('consultations')).toBe(before);
  });

  it('refuses a report without the CSRF header, with unknown fields, or too long', async () => {
    const plain = await fetch(`${BASE}/api/client-errors`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: BASE },
      body: JSON.stringify(report),
    });
    expect(plain.status).toBe(403);
    expect((await client().req('/api/client-errors', { body: { ...report, photo: 'x' } })).status).toBe(400);
    expect(
      (await client().req('/api/client-errors', { body: { ...report, message: 'x'.repeat(5000) } })).status,
    ).toBe(400);
  });
});

describe('pages and headers', () => {
  it('serves the analysis at the root without login, with strict security headers', async () => {
    const res = await fetch(`${BASE}/`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('AI-Based Skin Barrier Analysis');
    expect(res.headers.get('content-security-policy')).toMatch(
      /script-src 'self' 'nonce-[^']+' 'strict-dynamic'/,
    );
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('permissions-policy')).toContain('camera=(self)');
    expect((await fetch(`${BASE}/masuk`)).status).toBe(404);
    expect((await (await fetch(`${BASE}/api/health`)).json()).status).toBe('ok');
  });
});
