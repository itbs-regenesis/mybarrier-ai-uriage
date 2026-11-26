import { eq, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { users } from '../db/schema';
import { audit } from '../audit';
import { Errors, ApiError } from '../http/errors';
import { clear, exceeded, hit, LIMITS } from '../http/rateLimit';
import { dummyVerify, verifyPassword } from '../auth/passwords';
import { createSession, storesForUser } from '../auth/sessions';
import { sha256Hex } from '../crypto';

/**
 * Sign in with lockout per username and per client address. Failures are audited with a hash of the
 * attempted username only (no personal data, no password).
 */
export async function login(username: string, password: string, addressKey: string) {
  const userKey = sha256Hex(username.toLowerCase());
  if (exceeded(LIMITS.loginPerUser, userKey) || exceeded(LIMITS.loginPerAddress, addressKey)) {
    throw new ApiError(429, 'RATE_LIMITED');
  }
  const rows = await db()
    .select()
    .from(users)
    .where(sql`lower(${users.username}) = ${username.toLowerCase()}`)
    .limit(1);
  const u = rows[0];
  const ok = u
    ? u.active && (await verifyPassword(u.passwordHash, password))
    : (await dummyVerify(password), false);
  if (!u || !ok) {
    hit(LIMITS.loginPerUser, userKey);
    hit(LIMITS.loginPerAddress, addressKey);
    await audit(db(), {
      actorId: u?.id ?? null,
      action: 'auth.login_failed',
      detail: { user: userKey.slice(0, 12) },
    });
    throw new ApiError(401, 'INVALID_CREDENTIALS');
  }
  clear(LIMITS.loginPerUser, userKey);
  const myStores = await storesForUser({ id: u.id, role: u.role as 'admin' | 'da' });
  // A DA with exactly one store gets it preselected.
  const storeId = u.role === 'da' && myStores.length === 1 ? myStores[0]!.id : null;
  const session = await createSession(u.id, storeId);
  await db().update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, u.id));
  await audit(db(), { actorId: u.id, action: 'auth.login', targetType: 'user', targetId: u.id });
  return { session, user: { id: u.id, role: u.role, displayName: u.displayName }, storeId };
}

export { Errors };
