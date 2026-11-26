import { CreateConsultationSchema } from '@/domain/api';
import { route } from '@/server/http/route';
import { createConsultation } from '@/server/services/consultations';

/** Creates the consultation and its consent record. Consent A is required by the schema. */
export const POST = route(
  { access: ['da', 'admin'], body: CreateConsultationSchema, needsStore: true },
  async ({ user, body, req }) => createConsultation(user, body, req.headers.get('user-agent') ?? ''),
);
