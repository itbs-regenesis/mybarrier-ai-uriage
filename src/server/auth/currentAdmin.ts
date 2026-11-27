import { cookies } from 'next/headers';
import { ADMIN_COOKIE, verifyAdminToken } from './admin';

/** True when the current request carries a valid admin cookie (server components). */
export async function isAdmin(): Promise<boolean> {
  const jar = await cookies();
  return verifyAdminToken(jar.get(ADMIN_COOKIE)?.value);
}
