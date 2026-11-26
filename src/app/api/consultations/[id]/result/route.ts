import { z } from 'zod';
import { route } from '@/server/http/route';
import { finalizeResult } from '@/server/services/consultations';

/** The server computes the authoritative result from stored answers and analyses. */
export const POST = route({ access: 'public', body: z.object({}).strict() }, async ({ params }) =>
  finalizeResult(params.id!),
);
