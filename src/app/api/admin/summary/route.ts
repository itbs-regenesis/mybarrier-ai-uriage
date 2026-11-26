import { route } from '@/server/http/route';
import { OutcomeFilterSchema, summary } from '@/server/services/admin';

export const GET = route({ access: ['admin'], query: OutcomeFilterSchema }, async ({ query }) =>
  summary(query),
);
