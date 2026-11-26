import { SCORING_CONFIG, type ScoringConfig } from './config';
import {
  isCompleteAnswerSet,
  QUESTIONS,
  questionScore,
  type AnswerIndexes,
  type Concern,
  type Profile,
} from './questionnaire';

export type QuestionnaireScore = {
  total: number;
  questionnaireProfile: Profile;
  concern: Concern;
};

export function profileFromScore(total: number, cfg: ScoringConfig = SCORING_CONFIG): Profile {
  if (total <= cfg.questionnaire.stableMax) return 'stable';
  if (total <= cfg.questionnaire.stressedMax) return 'stressed';
  return 'fragile';
}

/** Sum of the five scored questions (0 to 15), the profile, and the concern from question six. */
export function scoreQuestionnaire(
  answers: AnswerIndexes,
  cfg: ScoringConfig = SCORING_CONFIG,
): QuestionnaireScore {
  if (!isCompleteAnswerSet(answers)) throw new Error('Answer set is incomplete or invalid');
  let total = 0;
  for (let i = 0; i < 5; i++) total += questionScore(answers, i);
  const q6 = QUESTIONS[5];
  if (!q6 || q6.kind !== 'concern') throw new Error('Question six must be the concern question');
  const concern = q6.concerns[answers[5] as number];
  if (!concern) throw new Error('Invalid concern option');
  return { total, questionnaireProfile: profileFromScore(total, cfg), concern };
}

/** Prototype score meter width in percent: max(15, min(100, score / 15 * 100)). */
export function scoreMeterPercent(total: number): number {
  return Math.max(15, Math.min(100, (total / 15) * 100));
}
