import { route } from '@/server/http/route';
import { createUser, CreateUserSchema, listUsers } from '@/server/services/admin';

export const GET = route({ access: ['admin'] }, async () => ({ users: await listUsers() }));
export const POST = route({ access: ['admin'], body: CreateUserSchema }, async ({ user, body }) =>
  createUser(user.id, body),
);
