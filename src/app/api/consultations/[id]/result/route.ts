import { z } from 'zod';
import { route } from '@/server/http/route';
import { finalizeResult } from '@/server/services/consultations';

/** The server computes the authoritative result from stored answers and analyses, and returns the deletion code. */
export const POST = route(
  { access: ['da', 'admin'], body: z.object({}).strict() },
  async ({ user, params }) => finalizeResult(params.id!, user),
);
