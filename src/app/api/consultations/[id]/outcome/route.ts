import { OutcomeSchema } from '@/domain/api';
import { route } from '@/server/http/route';
import { Errors } from '@/server/http/errors';
import { recordOutcome } from '@/server/services/consultations';

/** Idempotent: send the same Idempotency-Key to retry safely (offline queue). */
export const POST = route(
  { access: ['da', 'admin'], body: OutcomeSchema },
  async ({ user, body, params, req }) => {
    const key = req.headers.get('idempotency-key') ?? '';
    if (!/^[A-Za-z0-9-]{8,80}$/.test(key)) throw Errors.validation('Idempotency-Key header is required');
    return recordOutcome(params.id!, user, body, key);
  },
);
