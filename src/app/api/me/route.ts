import { route } from '@/server/http/route';

export const GET = route({ access: 'session' }, async ({ user }) => ({
  id: user.id,
  username: user.username,
  displayName: user.displayName,
  role: user.role,
  store: user.storeId ? { id: user.storeId, name: user.storeName } : null,
}));
