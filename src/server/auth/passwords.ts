import { hash, verify } from '@node-rs/argon2';

/** argon2id (library default) with OWASP-recommended parameters: 19 MiB memory, 2 iterations. */
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export const MIN_PASSWORD_LENGTH = 10;

export async function hashPassword(pw: string): Promise<string> {
  if (pw.length < MIN_PASSWORD_LENGTH)
    throw new Error(`Password must have at least ${MIN_PASSWORD_LENGTH} characters`);
  return hash(pw, OPTIONS);
}

export async function verifyPassword(stored: string, pw: string): Promise<boolean> {
  try {
    return await verify(stored, pw);
  } catch {
    return false;
  }
}

/** A fixed hash used to spend the same time when the username does not exist. */
let dummy: string | null = null;
export async function dummyVerify(pw: string): Promise<void> {
  dummy ??= await hash('dummy-password-for-timing', OPTIONS);
  await verifyPassword(dummy, pw);
}
