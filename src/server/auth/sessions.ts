import { and, eq, gt, lt } from 'drizzle-orm';
import { db } from '../db/client';
import { sessions, stores, userStores, users } from '../db/schema';
import { randomToken, sha256Hex } from '../crypto';
import { env } from '../env';

export type Role = 'admin' | 'da';

export type SessionUser = {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  storeId: string | null;
  storeName: string | null;
  tokenHash: string;
};

export function sessionCookieName(): string {
  return env().APP_URL.startsWith('https://') ? '__Host-sb_session' : 'sb_session';
}

export function sessionCookieOptions(expires: Date) {
  return {
    httpOnly: true,
    secure: env().APP_URL.startsWith('https://'),
    sameSite: 'lax' as const,
    path: '/',
    expires,
  };
}

export async function createSession(
  userId: string,
  storeId: string | null = null,
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + env().SESSION_TTL_HOURS * 3600_000);
  await db()
    .insert(sessions)
    .values({ tokenHash: sha256Hex(token), userId, storeId, expiresAt });
  // Opportunistic cleanup of expired sessions.
  await db().delete(sessions).where(lt(sessions.expiresAt, new Date()));
  return { token, expiresAt };
}

export async function readSession(token: string | undefined | null): Promise<SessionUser | null> {
  if (!token || token.length > 100) return null;
  const tokenHash = sha256Hex(token);
  const rows = await db()
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      role: users.role,
      active: users.active,
      storeId: sessions.storeId,
      storeName: stores.name,
      lastSeenAt: sessions.lastSeenAt,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(stores, eq(stores.id, sessions.storeId))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())))
    .limit(1);
  const r = rows[0];
  if (!r || !r.active) return null;
  if (Date.now() - r.lastSeenAt.getTime() > 5 * 60_000) {
    await db().update(sessions).set({ lastSeenAt: new Date() }).where(eq(sessions.tokenHash, tokenHash));
  }
  return {
    id: r.id,
    username: r.username,
    displayName: r.displayName,
    role: r.role as Role,
    storeId: r.storeId,
    storeName: r.storeName,
    tokenHash,
  };
}

export async function destroySession(tokenHash: string): Promise<void> {
  await db().delete(sessions).where(eq(sessions.tokenHash, tokenHash));
}

/** Stores a user may work in: assigned stores for a DA, every active store for an admin. */
export async function storesForUser(user: Pick<SessionUser, 'id' | 'role'>) {
  if (user.role === 'admin') {
    return db()
      .select({ id: stores.id, name: stores.name, city: stores.city })
      .from(stores)
      .where(eq(stores.active, true))
      .orderBy(stores.name);
  }
  return db()
    .select({ id: stores.id, name: stores.name, city: stores.city })
    .from(userStores)
    .innerJoin(stores, eq(stores.id, userStores.storeId))
    .where(and(eq(userStores.userId, user.id), eq(stores.active, true)))
    .orderBy(stores.name);
}

export async function setSessionStore(user: SessionUser, storeId: string): Promise<boolean> {
  const allowed = await storesForUser(user);
  if (!allowed.some((s) => s.id === storeId)) return false;
  await db().update(sessions).set({ storeId }).where(eq(sessions.tokenHash, user.tokenHash));
  return true;
}
