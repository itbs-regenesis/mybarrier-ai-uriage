import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { db } from '@/server/db/client';

/** Liveness and readiness: the process answers and the database responds. No personal data, no auth. */
export async function GET() {
  const started = Date.now();
  try {
    await db().execute(sql`select 1`);
    return NextResponse.json(
      { status: 'ok', db: 'ok', ms: Date.now() - started },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch {
    return NextResponse.json(
      { status: 'degraded', db: 'down' },
      { status: 503, headers: { 'cache-control': 'no-store' } },
    );
  }
}
