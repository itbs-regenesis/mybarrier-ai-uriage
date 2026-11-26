/**
 * In-memory fixed-window rate limiter (one app container, DECISIONS.md D012). Keys are already hashed.
 * Limits reset when the process restarts; that is acceptable for abuse control at this scale.
 */
type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();
let lastSweep = 0;

export type Limit = { name: string; limit: number; windowMs: number };

export const LIMITS = {
  perAddress: { name: 'addr', limit: 600, windowMs: 60_000 },
  perSessionWrite: { name: 'write', limit: 120, windowMs: 60_000 },
  loginPerAddress: { name: 'login-addr', limit: 20, windowMs: 15 * 60_000 },
  loginPerUser: { name: 'login-user', limit: 5, windowMs: 15 * 60_000 },
  analyzePerSession: { name: 'analyze', limit: 12, windowMs: 60_000 },
  exportPerUser: { name: 'export', limit: 20, windowMs: 60 * 60_000 },
} as const satisfies Record<string, Limit>;

/** Counts one hit; returns false when the limit is exceeded. */
export function hit(limit: Limit, key: string, now = Date.now()): boolean {
  sweep(now);
  const k = `${limit.name}:${key}`;
  const b = buckets.get(k);
  if (!b || b.resetAt <= now) {
    buckets.set(k, { count: 1, resetAt: now + limit.windowMs });
    return true;
  }
  b.count++;
  return b.count <= limit.limit;
}

/** Reads without counting (used for login lockout before verifying a password). */
export function exceeded(limit: Limit, key: string, now = Date.now()): boolean {
  const b = buckets.get(`${limit.name}:${key}`);
  return Boolean(b && b.resetAt > now && b.count >= limit.limit);
}

export function clear(limit: Limit, key: string): void {
  buckets.delete(`${limit.name}:${key}`);
}

export function resetAllForTests(): void {
  buckets.clear();
}

function sweep(now: number) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
}
