import { SelectStoreSchema } from '@/domain/api';
import { route } from '@/server/http/route';
import { Errors } from '@/server/http/errors';
import { setSessionStore } from '@/server/auth/sessions';

export const POST = route({ access: 'session', body: SelectStoreSchema }, async ({ user, body }) => {
  if (!(await setSessionStore(user, body.storeId))) throw Errors.forbidden();
  return { ok: true };
});
