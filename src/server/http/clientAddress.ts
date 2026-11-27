import { createHmac } from 'node:crypto';
import { env } from '../env';

/**
 * The client address is read only from the header written by the configured proxy (DECISIONS.md D013),
 * and immediately turned into a keyed hash with a daily rotating salt. The raw address is never stored.
 */
export function clientAddressKey(headers: Headers, now = new Date()): string {
  const e = env();
  let addr = 'unknown';
  if (e.TRUSTED_PROXY === 'cloudflare') addr = headers.get('cf-connecting-ip') ?? 'unknown';
  else if (e.TRUSTED_PROXY === 'caddy')
    addr = (headers.get('x-forwarded-for') ?? 'unknown').split(',')[0]!.trim();
  const day = now.toISOString().slice(0, 10);
  return createHmac('sha256', e.APP_SECRET)
    .update(`addr\u0000${day}\u0000${addr}`)
    .digest('base64url')
    .slice(0, 22);
}
