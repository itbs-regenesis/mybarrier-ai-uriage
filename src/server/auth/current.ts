import { cookies } from 'next/headers';
import { readSession, sessionCookieName, type SessionUser } from './sessions';

/** Session of the current request, for server components and pages. */
export async function currentUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  return readSession(jar.get(sessionCookieName())?.value);
}
