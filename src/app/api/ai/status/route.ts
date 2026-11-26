import { route } from '@/server/http/route';
import { aiAvailability } from '@/server/services/photo';

/** Whether photo analysis is offered right now (kill switch, daily cap, monthly budget). */
export const GET = route({ access: 'session' }, async () => ({
  available: (await aiAvailability()).available,
}));
