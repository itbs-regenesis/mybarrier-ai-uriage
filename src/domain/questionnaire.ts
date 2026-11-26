/**
 * Questionnaire structure ported from the prototype (`questions` array, see docs/REFERENCE_EXTRACT.md).
 * Customer-facing wording lives in src/copy/id.ts; this file holds only keys and scores.
 */

export const PROFILES = ['stable', 'stressed', 'fragile'] as const;
export type Profile = (typeof PROFILES)[number];

export const PROFILE_LETTER: Record<Profile, 'A' | 'B' | 'C'> = { stable: 'A', stressed: 'B', fragile: 'C' };

export const CONCERNS = ['barrier', 'blemish', 'darkspot', 'dry'] as const;
export type Concern = (typeof CONCERNS)[number];

export const AGE_RANGES = ['18-24', '25-34', '35-44', '45-54', '55+'] as const;
export type AgeRange = (typeof AGE_RANGES)[number];

/** The under-18 choice ends the flow on the client and is never accepted by the server. */
export const UNDER_18 = 'under18' as const;

export type ScoredQuestion = {
  key: string;
  kind: 'scored';
  scores: readonly [number, number, number, number];
};
export type ConcernQuestion = { key: string; kind: 'concern'; concerns: readonly Concern[] };
export type Question = ScoredQuestion | ConcernQuestion;

/** Order and scores are identical to the prototype. Option index i of a scored question scores i. */
export const QUESTIONS: readonly Question[] = [
  { key: 'q1_tight', kind: 'scored', scores: [0, 1, 2, 3] },
  { key: 'q2_reactive', kind: 'scored', scores: [0, 1, 2, 3] },
  { key: 'q3_sting', kind: 'scored', scores: [0, 1, 2, 3] },
  { key: 'q4_dry_flaky', kind: 'scored', scores: [0, 1, 2, 3] },
  { key: 'q5_recent_stress', kind: 'scored', scores: [0, 1, 2, 3] },
  { key: 'q6_concern', kind: 'concern', concerns: ['barrier', 'blemish', 'darkspot', 'dry'] },
] as const;

export const QUESTION_COUNT = QUESTIONS.length;
export const OPTIONS_PER_QUESTION = 4;

/** Answers are option indexes (0 to 3), one per question, in question order. */
export type AnswerIndexes = readonly number[];

export function isCompleteAnswerSet(answers: AnswerIndexes): boolean {
  return (
    answers.length === QUESTION_COUNT &&
    answers.every((a) => Number.isInteger(a) && a >= 0 && a < OPTIONS_PER_QUESTION)
  );
}

/** Score of a scored question by its zero-based index (0 to 4). */
export function questionScore(answers: AnswerIndexes, questionIndex: number): number {
  const q = QUESTIONS[questionIndex];
  const a = answers[questionIndex];
  if (!q || q.kind !== 'scored' || a === undefined)
    throw new Error(`Question ${questionIndex} is not scored`);
  const s = q.scores[a];
  if (s === undefined) throw new Error(`Invalid option ${a} for question ${questionIndex}`);
  return s;
}

export function nextProfile(p: Profile): Profile {
  return p === 'stable' ? 'stressed' : 'fragile';
}
