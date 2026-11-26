import { route } from '@/server/http/route';
import { deleteConsultation } from '@/server/services/consultations';

/** Erasure by consultation id (prompt 10.5). */
export const DELETE = route({ access: ['admin'] }, async ({ user, params }) =>
  deleteConsultation(user, { id: params.id! }),
);
