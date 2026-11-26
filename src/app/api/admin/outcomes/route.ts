import { route } from '@/server/http/route';
import { listOutcomes, OutcomeFilterSchema } from '@/server/services/admin';

export const GET = route({ access: ['admin'], query: OutcomeFilterSchema }, async ({ query }) =>
  listOutcomes(query),
);
