import { route } from '@/server/http/route';
import { updateUser, UpdateUserSchema } from '@/server/services/admin';

export const PATCH = route({ access: ['admin'], body: UpdateUserSchema }, async ({ user, body, params }) =>
  updateUser(user.id, params.id!, body),
);
