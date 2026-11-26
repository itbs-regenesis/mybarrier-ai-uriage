import { route } from '@/server/http/route';
import { listStores, StoreSchema, upsertStore } from '@/server/services/admin';

export const GET = route({ access: ['admin'] }, async () => ({ stores: await listStores() }));
export const POST = route({ access: ['admin'], body: StoreSchema }, async ({ user, body }) =>
  upsertStore(user.id, null, body),
);
