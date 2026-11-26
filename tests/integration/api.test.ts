import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import postgres from 'postgres';
import { uuidv7 } from '@/domain/uuid';
import { EXPORT_COLUMNS } from '@/domain/csv';
import { Client, PASSWORDS, resetDatabase, startServer, urls } from '../support/testServer';

/**
 * API tests against the real production build and a real PostgreSQL (mock AI provider).
 * Requires `npm run build` and the dev database (`npm run db:dev:up`).
 */
const PORT = 3101;
const DB = 'skinbarrier_test';
const BASE = `http://localhost:${PORT}`;
let server: ChildProcess;
let ids: Awaited<ReturnType<typeof resetDatabase>>;
let sql: postgres.Sql;
let consentVersionId: string;
const JPEG = readFileSync('public/assets/product-hyseac3.jpg');

async function asUser(name: 'admin' | 'da1' | 'da2', storeIndex?: number) {
  const c = new Client(BASE);
  const r = await c.login(name, PASSWORDS[name]);
  expect(r.status).toBe(200);
  if (storeIndex !== undefined)
    expect((await c.req('/api/me/store', { body: { storeId: ids.storeIds[storeIndex] } })).status).toBe(200);
  return c;
}

const count = async (table: string) =>
  Number((await sql.unsafe(`select count(*)::int as n from ${table}`))[0]!.n);

async function newConsultation(c: Client, b = false) {
  const id = uuidv7();
  const r = await c.req('/api/consultations', {
    body: { id, ageRange: '25-34', consent: { consentVersionId, a: true, b } },
  });
  expect(r.status, r.text).toBe(200);
  return id;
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

beforeAll(async () => {
  ids = await resetDatabase(DB);
  sql = postgres(urls(DB).migrator, { max: 2, onnotice: () => {} });
  consentVersionId = (await sql`select id from consent_versions limit 1`)[0]!.id as string;
  server = await startServer(PORT, DB, {
    AI_MAX_ATTEMPTS_PER_CONSULTATION: '6',
    REWARD_OPTIONS: 'NONE,SAMPLE,GWP,PWP',
  });
}, 120_000);

afterAll(async () => {
  server?.kill();
  await sql?.end();
});

describe('authentication and roles', () => {
  it('rejects anonymous calls and wrong passwords', async () => {
    const c = new Client(BASE);
    expect((await c.req('/api/me')).status).toBe(401);
    expect((await c.login('admin', 'wrong-password')).status).toBe(401);
    expect((await c.login('nobody', 'wrong-password')).json.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('sets an httpOnly SameSite session cookie and logs out', async () => {
    const c = new Client(BASE);
    const r = await c.login('da1', PASSWORDS.da1);
    const cookie = r.headers.getSetCookie().join(';').toLowerCase();
    expect(cookie).toContain('httponly');
    expect(cookie).toContain('samesite=lax');
    expect((await c.req('/api/me')).json.role).toBe('da');
    expect((await c.req('/api/auth/logout', { body: {} })).status).toBe(200);
    expect((await c.req('/api/me')).status).toBe(401);
  });

  it('enforces roles: a DA gets 403 on every admin route', async () => {
    const da = await asUser('da1', 0);
    for (const p of [
      '/api/admin/outcomes',
      '/api/admin/summary',
      '/api/admin/export.csv',
      '/api/admin/ai-usage',
      '/api/admin/settings',
      '/api/admin/users',
      '/api/admin/audit',
      '/api/admin/products',
    ]) {
      expect((await da.req(p)).status, p).toBe(403);
    }
    expect((await da.req('/api/admin/settings', { body: { aiEnabled: false } })).status).toBe(403);
    const admin = await asUser('admin');
    expect((await admin.req('/api/admin/summary')).status).toBe(200);
  });

  it('a DA can only choose an assigned store', async () => {
    const da = await asUser('da1');
    expect((await da.req('/api/me/store', { body: { storeId: ids.storeIds[1] } })).status).toBe(403);
    expect((await da.req('/api/me/store', { body: { storeId: ids.storeIds[0] } })).status).toBe(200);
  });

  it('locks a username after five failed logins', async () => {
    const c = new Client(BASE);
    for (let i = 0; i < 5; i++) expect((await c.login('ghost.user', 'nope-nope-nope')).status).toBe(401);
    expect((await c.login('ghost.user', 'nope-nope-nope')).status).toBe(429);
  });
});

describe('CSRF protection', () => {
  it('refuses writes without the custom header or from another origin', async () => {
    const da = await asUser('da1', 0);
    const body = { ageRange: '25-34', consent: { consentVersionId, a: true, b: false } };
    expect((await da.req('/api/consultations', { body, csrf: false })).json.error.code).toBe('CSRF');
    expect(
      (await da.req('/api/consultations', { body, origin: 'https://evil.example' })).json.error.code,
    ).toBe('CSRF');
  });
});

describe('consent gate', () => {
  it('stores nothing without consent A, and refuses minors and unknown fields', async () => {
    const da = await asUser('da1', 0);
    const before = await count('consultations');
    const recBefore = await count('consent_records');
    expect(
      (
        await da.req('/api/consultations', {
          body: { ageRange: '25-34', consent: { consentVersionId, a: false, b: true } },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await da.req('/api/consultations', {
          body: { ageRange: 'under18', consent: { consentVersionId, a: true, b: false } },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await da.req('/api/consultations', {
          body: { ageRange: '25-34', name: 'Budi', consent: { consentVersionId, a: true, b: false } },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await da.req('/api/consultations', {
          body: { ageRange: '25-34', consent: { consentVersionId: uuidv7(), a: true, b: false } },
        })
      ).status,
    ).toBe(400);
    expect(await count('consultations')).toBe(before);
    expect(await count('consent_records')).toBe(recBefore);
  });

  it('creates the consultation and its consent evidence together, idempotently', async () => {
    const da = await asUser('da1', 0);
    const id = await newConsultation(da);
    const again = await da.req('/api/consultations', {
      body: { id, ageRange: '25-34', consent: { consentVersionId, a: true, b: false } },
    });
    expect(again.json.created).toBe(false);
    const rec =
      await sql`select consent_a, consent_b, user_agent_hash, store_id from consent_records where consultation_id = ${id}`;
    expect(rec).toHaveLength(1);
    expect(rec[0]).toMatchObject({ consent_a: true, consent_b: false, store_id: ids.storeIds[0] });
    expect(String(rec[0]!.user_agent_hash)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('needs a chosen store', async () => {
    const admin = await asUser('admin');
    const r = await admin.req('/api/consultations', {
      body: { ageRange: '25-34', consent: { consentVersionId, a: true, b: false } },
    });
    expect(r.json.error.code).toBe('STORE_REQUIRED');
  });
});

describe('questionnaire, photo, result, outcome', () => {
  it('runs the questionnaire-only path and computes the result on the server', async () => {
    const da = await asUser('da1', 0);
    const id = await newConsultation(da);
    expect(
      (
        await da.req(`/api/consultations/${id}/answers`, {
          method: 'PUT',
          body: { answers: [1, 1, 1, 1, 1, 0] },
        })
      ).status,
    ).toBe(200);
    const r = await da.req(`/api/consultations/${id}/result`, { body: {} });
    expect(r.status).toBe(200);
    expect(r.json.result).toMatchObject({
      questionnaireScore: 5,
      finalProfile: 'stressed',
      basis: 'questionnaire',
      recommendation: { keys: ['thermal', 'serum', 'gel'] },
    });
    expect(r.json.deletionCode).toMatch(/^[0-9A-HJKMNP-TV-Z]{8}$/);
    const row = await sql`select deletion_code_hash, status from consultations where id = ${id}`;
    expect(row[0]!.status).toBe('completed');
    expect(row[0]!.deletion_code_hash).not.toContain(r.json.deletionCode);
  });

  it('refuses photo analysis without consent B, then analyses with the mock provider', async () => {
    const da = await asUser('da1', 0);
    const id = await newConsultation(da);
    await da.req(`/api/consultations/${id}/answers`, {
      method: 'PUT',
      body: { answers: [0, 0, 0, 0, 0, 0] },
    });
    expect(
      (
        await da.req(`/api/consultations/${id}/photos/analyze`, {
          form: photoForm('front', { scenario: 'severe' }),
        })
      ).json.error.code,
    ).toBe('PHOTO_CONSENT_REQUIRED');
    expect(
      (await da.req(`/api/consultations/${id}/consent-b`, { body: { consentVersionId, b: true } })).status,
    ).toBe(200);
    const a = await da.req(`/api/consultations/${id}/photos/analyze`, {
      form: photoForm('front', { scenario: 'severe' }),
    });
    expect(a.status, a.text).toBe(200);
    expect(a.json.usable).toBe(true);
    const r = await da.req(`/api/consultations/${id}/result`, { body: {} });
    // Questionnaire says Stable; a severe photo may raise by exactly one level.
    expect(r.json.result).toMatchObject({
      questionnaireProfile: 'stable',
      finalProfile: 'stressed',
      basis: 'questionnaire_and_photo',
      raisedByPhoto: true,
    });
    const usage =
      await sql`select provider, status, estimated_cost_usd from ai_usage where consultation_id = ${id}`;
    expect(usage[0]).toMatchObject({ provider: 'mock', status: 'ok' });
    // Only the structured observation is stored: no image bytes anywhere.
    const stored = JSON.stringify(
      (await sql`select observation from photo_analyses where consultation_id = ${id}`)[0]!.observation,
    );
    expect(stored).not.toContain(JEPG_PREFIX_B64);
  });

  it('ignores unusable photos and low confidence, and falls back on invalid JSON and errors', async () => {
    const da = await asUser('da1', 0);
    const id = await newConsultation(da, true);
    await da.req(`/api/consultations/${id}/answers`, {
      method: 'PUT',
      body: { answers: [0, 0, 0, 0, 0, 0] },
    });
    const bad = await da.req(`/api/consultations/${id}/photos/analyze`, {
      form: photoForm('front', { scenario: 'invalid_json' }),
    });
    expect(bad.json.error.code).toBe('AI_FAILED');
    const err = await da.req(`/api/consultations/${id}/photos/analyze`, {
      form: photoForm('left', { scenario: 'error' }),
    });
    expect(err.json.error.code).toBe('AI_FAILED');
    const low = await da.req(`/api/consultations/${id}/photos/analyze`, {
      form: photoForm('front', { scenario: 'low_confidence' }),
    });
    expect(low.status).toBe(200);
    const r = await da.req(`/api/consultations/${id}/result`, { body: {} });
    expect(r.json.result).toMatchObject({ finalProfile: 'stable', basis: 'questionnaire' });
    // Invalid JSON is retried once (two ledger rows); a transient error too.
    const statuses = (await sql`select status from ai_usage where consultation_id = ${id} order by at`).map(
      (x) => x.status,
    );
    expect(statuses.filter((s) => s === 'invalid_json')).toHaveLength(2);
    expect(statuses.filter((s) => s === 'error')).toHaveLength(2);
  });

  it('caps photo attempts per consultation and checks type, magic bytes, and size', async () => {
    const da = await asUser('da2', 1);
    const id = await newConsultation(da, true);
    expect(
      (
        await da.req(`/api/consultations/${id}/photos/analyze`, {
          form: photoForm('front', { type: 'image/png' }),
        })
      ).status,
    ).toBe(415);
    expect(
      (
        await da.req(`/api/consultations/${id}/photos/analyze`, {
          form: photoForm('front', { image: Buffer.from('not a jpeg at all') }),
        })
      ).status,
    ).toBe(415);
    expect(
      (
        await da.req(`/api/consultations/${id}/photos/analyze`, {
          form: photoForm('front', { image: Buffer.concat([JPEG, Buffer.alloc(3.2 * 1024 * 1024)]) }),
        })
      ).status,
    ).toBe(413);
    for (let i = 0; i < 6; i++)
      expect(
        (
          await da.req(`/api/consultations/${id}/photos/analyze`, {
            form: photoForm('front', { scenario: 'clear' }),
          })
        ).status,
      ).toBe(200);
    expect(
      (
        await da.req(`/api/consultations/${id}/photos/analyze`, {
          form: photoForm('front', { scenario: 'clear' }),
        })
      ).json.error.code,
    ).toBe('PHOTO_LIMIT');
  });

  it("hides another DA's consultation", async () => {
    const da1 = await asUser('da1', 0);
    const da2 = await asUser('da2', 1);
    const id = await newConsultation(da1);
    expect(
      (
        await da2.req(`/api/consultations/${id}/answers`, {
          method: 'PUT',
          body: { answers: [0, 0, 0, 0, 0, 0] },
        })
      ).status,
    ).toBe(404);
  });

  it('records the outcome idempotently and validates it', async () => {
    const da = await asUser('da1', 0);
    const id = await newConsultation(da);
    await da.req(`/api/consultations/${id}/answers`, {
      method: 'PUT',
      body: { answers: [2, 2, 2, 2, 2, 1] },
    });
    const body = {
      purchase: true,
      skuCount: 2,
      basketIdr: 455000,
      reward: 'SAMPLE',
      notes: 'Suka teksturnya',
    };
    expect(
      (await da.req(`/api/consultations/${id}/outcome`, { body, headers: { 'idempotency-key': uuidv7() } }))
        .json.error.code,
    ).toBe('CONFLICT');
    await da.req(`/api/consultations/${id}/result`, { body: {} });
    expect((await da.req(`/api/consultations/${id}/outcome`, { body })).status).toBe(400);
    expect(
      (
        await da.req(`/api/consultations/${id}/outcome`, {
          body: { ...body, reward: 'CASHBACK' },
          headers: { 'idempotency-key': uuidv7() },
        })
      ).status,
    ).toBe(400);
    const key = uuidv7();
    const first = await da.req(`/api/consultations/${id}/outcome`, {
      body,
      headers: { 'idempotency-key': key },
    });
    expect(first.json).toEqual({ ok: true, replayed: false });
    const replay = await da.req(`/api/consultations/${id}/outcome`, {
      body,
      headers: { 'idempotency-key': key },
    });
    expect(replay.json).toEqual({ ok: true, replayed: true });
    expect(
      (await da.req(`/api/consultations/${id}/outcome`, { body, headers: { 'idempotency-key': uuidv7() } }))
        .status,
    ).toBe(409);
    expect(
      Number((await sql`select count(*)::int as n from outcomes where consultation_id = ${id}`)[0]!.n),
    ).toBe(1);
  });
});

describe('offline sync', () => {
  it('stores an offline questionnaire-only consultation once and recomputes the result', async () => {
    const da = await asUser('da1', 0);
    const id = uuidv7();
    const now = new Date().toISOString();
    const bundle = {
      id,
      startedAt: now,
      finishedAt: now,
      ageRange: '35-44',
      consent: { consentVersionId, a: true, b: false },
      answers: [3, 3, 3, 3, 3, 3],
      deletionCode: 'ABCD2345',
    };
    expect((await da.req('/api/consultations/offline-sync', { body: bundle })).json).toEqual({
      id,
      created: true,
    });
    expect((await da.req('/api/consultations/offline-sync', { body: bundle })).json).toEqual({
      id,
      created: false,
    });
    const r = await sql`select final_profile, recommended_skus from results where consultation_id = ${id}`;
    expect(r[0]).toMatchObject({
      final_profile: 'fragile',
      recommended_skus: ['xemose', 'thermal', 'bariederm'],
    });
    expect((await sql`select offline from consultations where id = ${id}`)[0]!.offline).toBe(true);
    const key = uuidv7();
    expect(
      (
        await da.req(`/api/consultations/${id}/outcome`, {
          body: { purchase: false, skuCount: 0, basketIdr: 0, reward: 'NONE', notes: '' },
          headers: { 'idempotency-key': key },
        })
      ).status,
    ).toBe(200);
  });

  it('finishes a consultation that was created online before the network dropped', async () => {
    const da = await asUser('da1', 0);
    const id = await newConsultation(da);
    const now = new Date().toISOString();
    const bundle = {
      id,
      startedAt: now,
      finishedAt: now,
      ageRange: '25-34',
      consent: { consentVersionId, a: true, b: false },
      answers: [0, 0, 0, 0, 0, 1],
      deletionCode: 'WXYZ6789',
    };
    expect((await da.req('/api/consultations/offline-sync', { body: bundle })).json.created).toBe(false);
    expect(
      (await sql`select final_profile from results where consultation_id = ${id}`)[0]!.final_profile,
    ).toBe('stable');
  });
});

describe('admin: kill switch, export, deletion, audit', () => {
  it('the kill switch disables photo analysis immediately', async () => {
    const admin = await asUser('admin');
    const da = await asUser('da1', 0);
    expect((await da.req('/api/ai/status')).json.available).toBe(true);
    expect((await admin.req('/api/admin/settings', { body: { aiEnabled: false } })).status).toBe(200);
    expect((await da.req('/api/ai/status')).json.available).toBe(false);
    const id = await newConsultation(da, true);
    expect(
      (await da.req(`/api/consultations/${id}/photos/analyze`, { form: photoForm('front') })).json.error.code,
    ).toBe('AI_UNAVAILABLE');
    await admin.req('/api/admin/settings', { body: { aiEnabled: true } });
    expect((await da.req('/api/ai/status')).json.available).toBe(true);
  });

  it('exports CSV with BOM and the agreed columns, and audits the export', async () => {
    const admin = await asUser('admin');
    const r = await admin.req('/api/admin/export.csv');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toContain('text/csv');
    // fetch().text() strips a leading BOM when decoding, so check the raw bytes for EF BB BF.
    const raw = new Uint8Array(
      await (
        await fetch(`${BASE}/api/admin/export.csv`, { headers: { cookie: admin.cookie } })
      ).arrayBuffer(),
    );
    expect([...raw.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(r.text.split('\r\n')[0]).toBe(EXPORT_COLUMNS.map((c) => `"${c}"`).join(','));
    expect(r.text).toContain('"SAMPLE"');
    expect(
      Number((await sql`select count(*)::int as n from audit_log where action = 'export.csv'`)[0]!.n),
    ).toBeGreaterThan(0);
  });

  it('summary and paginated outcomes filter by profile', async () => {
    const admin = await asUser('admin');
    const s = await admin.req('/api/admin/summary?profile=fragile');
    expect(s.json.consultations).toBeGreaterThan(0);
    expect(s.json.perProfile.stable).toBe(0);
    const list = await admin.req('/api/admin/outcomes?profile=fragile&page=1');
    expect(list.json.rows.every((r: { profile: string }) => r.profile === 'fragile')).toBe(true);
    expect((await admin.req('/api/admin/outcomes?bogus=1')).status).toBe(400);
  });

  it('deletes by deletion code with a full cascade and keeps a withdrawn consent record', async () => {
    const da = await asUser('da1', 0);
    const admin = await asUser('admin');
    const id = await newConsultation(da, true);
    await da.req(`/api/consultations/${id}/answers`, {
      method: 'PUT',
      body: { answers: [1, 2, 1, 2, 1, 0] },
    });
    await da.req(`/api/consultations/${id}/photos/analyze`, {
      form: photoForm('front', { scenario: 'mild' }),
    });
    const code = (await da.req(`/api/consultations/${id}/result`, { body: {} })).json.deletionCode as string;
    await da.req(`/api/consultations/${id}/outcome`, {
      body: { purchase: true, skuCount: 1, basketIdr: 100000, reward: 'NONE', notes: '' },
      headers: { 'idempotency-key': uuidv7() },
    });
    const del = await admin.req('/api/admin/consultations/by-code', {
      body: { code: `${code.slice(0, 4)} ${code.slice(4).toLowerCase()}` },
    });
    expect(del.json).toEqual({ deleted: true, id });
    for (const t of [
      'consultations where id',
      'answers where consultation_id',
      'photo_analyses where consultation_id',
      'results where consultation_id',
      'outcomes where consultation_id',
    ]) {
      expect(Number((await sql.unsafe(`select count(*)::int as n from ${t} = $1`, [id]))[0]!.n), t).toBe(0);
    }
    const rec = await sql`select withdrawn_at from consent_records where consultation_id = ${id}`;
    expect(rec[0]!.withdrawn_at).not.toBeNull();
    expect(
      Number(
        (
          await sql`select count(*)::int as n from audit_log where action = 'consultation.delete' and target_id = ${id}`
        )[0]!.n,
      ),
    ).toBe(1);
    expect((await admin.req('/api/admin/consultations/by-code', { body: { code } })).status).toBe(404);
  });

  it('deletes by id', async () => {
    const da = await asUser('da1', 0);
    const admin = await asUser('admin');
    const id = await newConsultation(da);
    expect((await admin.req(`/api/admin/consultations/${id}`, { method: 'DELETE' })).json.deleted).toBe(true);
  });

  it('the audit log is append only for the application role', async () => {
    const app = postgres(urls(DB).app, { max: 1, onnotice: () => {} });
    await expect(app`update audit_log set action = 'x'`).rejects.toThrow(/permission denied/);
    await expect(app`delete from consent_records`).rejects.toThrow(/permission denied/);
    await expect(app`update consent_records set consent_a = false`).rejects.toThrow(/permission denied/);
    await app.end();
  });

  it('admin can deactivate a product, and recommendations then exclude it', async () => {
    const admin = await asUser('admin');
    const da = await asUser('da1', 0);
    expect(
      (await admin.req('/api/admin/products/serum', { method: 'PATCH', body: { active: false } })).status,
    ).toBe(200);
    const id = await newConsultation(da);
    await da.req(`/api/consultations/${id}/answers`, {
      method: 'PUT',
      body: { answers: [1, 1, 1, 1, 1, 0] },
    });
    const r = await da.req(`/api/consultations/${id}/result`, { body: {} });
    expect(r.json.result.recommendation.keys).toEqual(['thermal', 'gel']);
    await admin.req('/api/admin/products/serum', { method: 'PATCH', body: { active: true } });
  });

  it('serves security headers and a health check', async () => {
    const res = await fetch(`${BASE}/masuk`);
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(res.headers.get('content-security-policy')).toMatch(
      /script-src 'self' 'nonce-[^']+' 'strict-dynamic'/,
    );
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('permissions-policy')).toContain('camera=(self)');
    expect((await (await fetch(`${BASE}/api/health`)).json()).status).toBe('ok');
  });
});

const JEPG_PREFIX_B64 = JPEG.subarray(0, 24).toString('base64');
