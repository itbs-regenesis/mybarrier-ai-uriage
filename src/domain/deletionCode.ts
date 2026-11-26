/**
 * Deletion code shown on every result (prompt 10.5): 8 characters from an unambiguous alphabet
 * (Crockford base32 without I, L, O, U). Only a keyed hash is stored on the server.
 */

export const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const CODE_LENGTH = 8;

/** `randomBytes` must return cryptographically secure bytes (crypto.getRandomValues on any platform). */
export function generateDeletionCode(randomBytes: (n: number) => Uint8Array): string {
  const bytes = randomBytes(CODE_LENGTH);
  let out = '';
  // 256 is a multiple of 32, so modulo introduces no bias.
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_ALPHABET[(bytes[i] ?? 0) % 32];
  return out;
}

/** Accepts what a person might type: lower case, spaces, hyphens, O for 0, I or L for 1. */
export function normalizeDeletionCode(input: string): string | null {
  const s = input
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  if (s.length !== CODE_LENGTH) return null;
  for (const ch of s) if (!CODE_ALPHABET.includes(ch)) return null;
  return s;
}

/** Display form "ABCD EFGH". */
export function formatDeletionCode(code: string): string {
  return `${code.slice(0, 4)} ${code.slice(4)}`;
}

export function browserRandomBytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  globalThis.crypto.getRandomValues(b);
  return b;
}
