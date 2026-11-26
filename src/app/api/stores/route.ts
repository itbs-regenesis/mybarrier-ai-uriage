import { route } from '@/server/http/route';
import { storesForUser } from '@/server/auth/sessions';

export const GET = route({ access: 'session' }, async ({ user }) => ({ stores: await storesForUser(user) }));
