import { route } from '@/server/http/route';
import { StoreSchema, upsertStore } from '@/server/services/admin';

export const PATCH = route({ access: ['admin'], body: StoreSchema }, async ({ user, body, params }) =>
  upsertStore(user.id, params.id!, body),
);
