import { OfflineConsultationSchema } from '@/domain/api';
import { route } from '@/server/http/route';
import { LIMITS } from '@/server/http/rateLimit';
import { syncOfflineConsultation } from '@/server/services/consultations';

/** Receives a questionnaire-only consultation finished offline (idempotent by consultation id). */
export const POST = route(
  { access: 'public', body: OfflineConsultationSchema, limit: LIMITS.consultationsPerAddress },
  async ({ body }) => syncOfflineConsultation(body),
);
