import { z } from 'zod';
import { route } from '@/server/http/route';
import { deleteConsultation } from '@/server/services/consultations';

/** Erasure by the customer's deletion code. */
export const POST = route(
  { access: ['admin'], body: z.object({ code: z.string().min(8).max(16) }).strict() },
  async ({ user, body }) => deleteConsultation(user, { code: body.code }),
);
