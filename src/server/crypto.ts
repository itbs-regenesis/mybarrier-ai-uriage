import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from './env';

export function sha256Hex(s: string | Buffer): string {
  return createHash('sha256').update(s).digest('hex');
}

/** Keyed hash with APP_SECRET and a purpose label, so hashes of different kinds never collide. */
export function hmacHex(purpose: string, value: string): string {
  return createHmac('sha256', env().APP_SECRET).update(`${purpose}\u0000${value}`).digest('hex');
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export function nodeRandomBytes(n: number): Uint8Array {
  return new Uint8Array(randomBytes(n));
}
