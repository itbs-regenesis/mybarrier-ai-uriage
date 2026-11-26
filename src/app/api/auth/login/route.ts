import { NextResponse } from 'next/server';
import { LoginSchema } from '@/domain/api';
import { route } from '@/server/http/route';
import { login } from '@/server/services/auth';
import { sessionCookieName, sessionCookieOptions } from '@/server/auth/sessions';

export const POST = route({ access: 'public', body: LoginSchema }, async ({ body, addressKey }) => {
  const r = await login(body.username, body.password, addressKey);
  const res = NextResponse.json(
    { role: r.user.role, storeId: r.storeId },
    { headers: { 'cache-control': 'no-store' } },
  );
  res.cookies.set(sessionCookieName(), r.session.token, sessionCookieOptions(r.session.expiresAt));
  return res;
});
