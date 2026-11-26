import { OfflineConsultationSchema } from '@/domain/api';
import { route } from '@/server/http/route';
import { syncOfflineConsultation } from '@/server/services/consultations';

/** Receives a questionnaire-only consultation finished offline (idempotent by consultation id). */
export const POST = route(
  { access: ['da', 'admin'], body: OfflineConsultationSchema, needsStore: true },
  async ({ user, body }) => syncOfflineConsultation(user, body),
);
