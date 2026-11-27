import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../env';

/**
 * Admin access without user accounts (DECISIONS.md D068): one password from ADMIN_PASSWORD, and a
 * stateless signed cookie (HMAC-SHA256 keyed by APP_SECRET) that expires after ADMIN_SESSION_HOURS.
 * The customer-facing consultation needs no login at all. An empty ADMIN_PASSWORD disables admin.
 */

export const ADMIN_COOKIE = 'sb_admin';

function sign(payload: string): string {
  return createHmac('sha256', env().APP_SECRET).update(`admin\u0000${payload}`).digest('base64url');
}

function equal(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export function adminEnabled(): boolean {
  return env().ADMIN_PASSWORD.length > 0;
}

/** Compares in constant time by hashing both sides first (lengths never leak). */
export function checkAdminPassword(password: string): boolean {
  if (!adminEnabled()) return false;
  return equal(sign(`pw:${password}`), sign(`pw:${env().ADMIN_PASSWORD}`));
}

/**
 * The session MAC covers the current password, so changing ADMIN_PASSWORD (or APP_SECRET) logs every
 * open admin session out at once (D095).
 */
function sessionMac(exp: string): string {
  return sign(`session:${exp}:${env().ADMIN_PASSWORD}`);
}

export function issueAdminToken(now = Date.now()): { token: string; expires: Date } {
  const exp = now + env().ADMIN_SESSION_HOURS * 3600_000;
  return { token: `${exp}.${sessionMac(String(exp))}`, expires: new Date(exp) };
}

export function verifyAdminToken(token: string | undefined | null, now = Date.now()): boolean {
  if (!token || !adminEnabled()) return false;
  const [exp, mac] = token.split('.');
  if (!exp || !mac || !/^\d{13}$/.test(exp) || Number(exp) < now) return false;
  return equal(mac, sessionMac(exp));
}

export function adminCookieOptions(expires: Date) {
  return {
    httpOnly: true,
    secure: env().APP_URL.startsWith('https://'),
    sameSite: 'strict' as const,
    path: '/',
    expires,
  };
}
