import { route } from '@/server/http/route';
import { getSettings, SettingsSchema, updateSettings } from '@/server/services/settings';

export const GET = route({ access: ['admin'] }, async () => getSettings());
export const POST = route(
  { access: ['admin'], body: SettingsSchema.partial().strict() },
  async ({ user, body }) => updateSettings(user.id, body),
);
