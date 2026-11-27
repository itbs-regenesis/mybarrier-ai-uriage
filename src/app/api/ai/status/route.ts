import { route } from '@/server/http/route';
import { aiAvailability } from '@/server/services/photo';

/** Whether photo analysis is available right now (kill switch, daily cap, monthly budget). */
export const GET = route({ access: 'public' }, async () => ({
  available: (await aiAvailability()).available,
}));
