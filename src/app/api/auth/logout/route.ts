import { NextResponse } from 'next/server';
import { z } from 'zod';
import { route } from '@/server/http/route';
import { destroySession, sessionCookieName } from '@/server/auth/sessions';
import { audit } from '@/server/audit';
import { db } from '@/server/db/client';

export const POST = route({ access: 'session', body: z.object({}).strict() }, async ({ user }) => {
  await destroySession(user.tokenHash);
  await audit(db(), { actorId: user.id, action: 'auth.logout', targetType: 'user', targetId: user.id });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(sessionCookieName(), '', { path: '/', maxAge: 0 });
  return res;
});
