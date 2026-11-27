import { spawn, type ChildProcess } from 'node:child_process';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import * as schema from '../../src/server/db/schema';
import { seed } from '../../src/server/seed';
import { RESET_SQL } from '../../scripts/db-reset';

/**
 * Shared test environment: a clean database (dev Docker PostgreSQL, docker-compose.dev.yml) and the
 * production build started as a standalone server with the mock AI provider. No real AI call is possible.
 */

export const DB_HOST = process.env.TEST_DB_HOST ?? '127.0.0.1:5433';

export function urls(dbName: string) {
  return {
    migrator:
      process.env.TEST_MIGRATOR_URL ?? `postgres://skinbarrier_migrator:devmigrator@${DB_HOST}/${dbName}`,
    app: process.env.TEST_APP_URL ?? `postgres://skinbarrier_app:devapp@${DB_HOST}/${dbName}`,
  };
}

export const ADMIN_PASSWORD = 'admin-test-password-123';

/** Drops and recreates the schema, migrates, and seeds (no users or stores exist in the event edition). */
export async function resetDatabase(dbName: string) {
  const u = urls(dbName);
  const sql = postgres(u.migrator, { max: 1, onnotice: () => {} });
  await sql.unsafe(RESET_SQL);
  const db = drizzle(sql, { schema, casing: 'snake_case' });
  await migrate(db, { migrationsFolder: 'db/migrations' });
  await seed(db);
  await sql.end();
}

export async function startServer(
  port: number,
  dbName: string,
  extraEnv: Record<string, string> = {},
): Promise<ChildProcess> {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(port),
    HOSTNAME: '127.0.0.1',
    APP_URL: `http://localhost:${port}`,
    APP_SECRET: 'test-secret-0123456789abcdefghijklmnopqrstuvwxyz',
    DATABASE_URL: urls(dbName).app,
    AI_PROVIDER: 'mock',
    LOG_LEVEL: 'error',
    TRUSTED_PROXY: 'none',
    ADMIN_PASSWORD,
    EMAIL_PROVIDER: 'mock',
    ...extraEnv,
  } as NodeJS.ProcessEnv;
  const child = spawn(process.execPath, ['scripts/start-standalone.mjs'], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout?.on('data', (d: Buffer) => (log += d.toString()));
  child.stderr?.on('data', (d: Buffer) => (log += d.toString()));
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://localhost:${port}/api/health`);
      if (r.ok) return child;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  child.kill();
  throw new Error(`Server did not start: ${log.slice(-2000)}`);
}

/** Minimal HTTP client with a cookie jar, the CSRF header, and the right Origin. */
export class Client {
  cookie = '';
  constructor(readonly base: string) {}

  async req(
    path: string,
    init: {
      method?: string;
      body?: unknown;
      form?: FormData;
      headers?: Record<string, string>;
      csrf?: boolean;
      origin?: string;
    } = {},
  ) {
    const headers: Record<string, string> = { ...(init.headers ?? {}) };
    if (this.cookie) headers.cookie = this.cookie;
    const method = init.method ?? (init.body !== undefined || init.form ? 'POST' : 'GET');
    if (method !== 'GET') {
      headers.origin = init.origin ?? this.base;
      if (init.csrf !== false) headers['x-requested-with'] = 'skinbarrier';
    }
    let body: BodyInit | undefined;
    if (init.form) body = init.form;
    else if (init.body !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(init.body);
    }
    const res = await fetch(this.base + path, { method, headers, body, redirect: 'manual' });
    const set = res.headers.getSetCookie?.() ?? [];
    for (const c of set) {
      const [pair] = c.split(';');
      if (pair?.startsWith('sb_admin=')) this.cookie = pair.endsWith('=') ? '' : pair;
    }
    const text = await res.text();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, json, text, headers: res.headers };
  }

  async adminLogin(password = ADMIN_PASSWORD) {
    return this.req('/api/admin/login', { body: { password } });
  }
}
