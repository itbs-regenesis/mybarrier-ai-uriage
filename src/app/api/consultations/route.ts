import { CreateConsultationSchema } from '@/domain/api';
import { route } from '@/server/http/route';
import { LIMITS } from '@/server/http/rateLimit';
import { createConsultation } from '@/server/services/consultations';

/** Creates the consultation and its consent record. Both consents are required by the schema. */
export const POST = route(
  { access: 'public', body: CreateConsultationSchema, limit: LIMITS.consultationsPerAddress },
  async ({ body, req }) => createConsultation(body, req.headers.get('user-agent') ?? ''),
);
