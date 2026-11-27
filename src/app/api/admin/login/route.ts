import { NextResponse } from 'next/server';
import { AdminLoginSchema } from '@/domain/api';
import { route } from '@/server/http/route';
import { Errors } from '@/server/http/errors';
import { hit, LIMITS } from '@/server/http/rateLimit';
import {
  ADMIN_COOKIE,
  adminCookieOptions,
  adminEnabled,
  checkAdminPassword,
  issueAdminToken,
} from '@/server/auth/admin';
import { audit } from '@/server/audit';
import { db } from '@/server/db/client';

/** Admin sign in with the single ADMIN_PASSWORD (no user accounts). */
export const POST = route({ access: 'public', body: AdminLoginSchema }, async ({ body, addressKey }) => {
  if (!adminEnabled()) throw Errors.notFound();
  if (!hit(LIMITS.adminLoginPerAddress, addressKey)) throw Errors.rateLimited();
  if (!checkAdminPassword(body.password)) {
    await audit(db(), { actor: 'public', action: 'admin.login_failed' });
    throw Errors.unauthenticated();
  }
  const { token, expires } = issueAdminToken();
  await audit(db(), { actor: 'admin', action: 'admin.login' });
  const res = NextResponse.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
  res.cookies.set(ADMIN_COOKIE, token, adminCookieOptions(expires));
  return res;
});
