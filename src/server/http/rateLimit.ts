/**
 * In-memory fixed-window rate limiter (one app container, DECISIONS.md D012). Keys are already hashed.
 * Limits reset when the process restarts; that is acceptable for abuse control at this scale.
 */
type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();
let lastSweep = 0;

export type Limit = { name: string; limit: number; windowMs: number };

export const LIMITS = {
  // There is no login, and at an event every tablet may share one public address, so limits are per
  // address and generous; the hard cost guards are the per-consultation and daily AI and email caps.
  perAddress: { name: 'addr', limit: 600, windowMs: 60_000 },
  writesPerAddress: { name: 'write', limit: 240, windowMs: 60_000 },
  consultationsPerAddress: { name: 'consult', limit: 200, windowMs: 60 * 60_000 },
  analyzePerAddress: { name: 'analyze', limit: 60, windowMs: 60_000 },
  // About 50 customers an hour from one address (one store's Wi-Fi): far above a real counter, but a
  // script cannot drain the daily AI cap or the AI credit from one address in minutes (D095).
  analyzeHourlyPerAddress: { name: 'analyze-hour', limit: 150, windowMs: 60 * 60_000 },
  // One event venue may send every tablet through one address; EMAIL_DAILY_CAP is the real bound (D096).
  emailPerAddress: { name: 'email', limit: 60, windowMs: 60 * 60_000 },
  adminLoginPerAddress: { name: 'admin-login', limit: 10, windowMs: 15 * 60_000 },
  exportPerAddress: { name: 'export', limit: 30, windowMs: 60 * 60_000 },
  // Browser error reports (D112): each page sends at most five; this bounds a misbehaving client.
  clientErrorsPerAddress: { name: 'client-error', limit: 60, windowMs: 10 * 60_000 },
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
