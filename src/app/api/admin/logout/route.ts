import { NextResponse } from 'next/server';
import { z } from 'zod';
import { route } from '@/server/http/route';
import { ADMIN_COOKIE } from '@/server/auth/admin';

export const POST = route({ access: 'public', body: z.object({}).strict() }, async () => {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, '', { path: '/', maxAge: 0 });
  return res;
});
