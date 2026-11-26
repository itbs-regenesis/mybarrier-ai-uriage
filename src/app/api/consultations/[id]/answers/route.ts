import { AnswersSchema } from '@/domain/api';
import { route } from '@/server/http/route';
import { saveAnswers } from '@/server/services/consultations';

export const PUT = route({ access: ['da', 'admin'], body: AnswersSchema }, async ({ user, body, params }) =>
  saveAnswers(params.id!, user, body),
);
