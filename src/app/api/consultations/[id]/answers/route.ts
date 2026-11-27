import { AnswersSchema } from '@/domain/api';
import { route } from '@/server/http/route';
import { saveAnswers } from '@/server/services/consultations';

export const PUT = route({ access: 'public', body: AnswersSchema }, async ({ body, params }) =>
  saveAnswers(params.id!, body),
);
