import { SCORING_CONFIG, type ScoringConfig } from './config';
import { fuseWithPhoto, type Basis } from './fusion';
import { computePhotoSignal, type AngleAnalysis, type PhotoSignal } from './photoSignal';
import { questionScore, type AnswerIndexes, type Concern, type Profile } from './questionnaire';
import { onlyActive, recommend, type ProductKey, type RecommendationVariant } from './recommendation';
import { buildRoutine, type Routine } from './routine';
import { scoreQuestionnaire } from './scoring';

export type ResultInput = {
  answers: AnswerIndexes;
  /** Optional safety screening answer (feature flag); true = pain, bleeding, swelling or spreading rash. */
  safetyPositive?: boolean | null;
  analyses: readonly AngleAnalysis[];
  activeProducts: ReadonlySet<string>;
};

export type ResultPayload = {
  scoringVersion: string;
  questionnaireScore: number;
  questionnaireProfile: Profile;
  concern: Concern;
  photo: PhotoSignal;
  finalProfile: Profile;
  basis: Basis;
  raisedByPhoto: boolean;
  recommendation: { keys: ProductKey[]; variant: RecommendationVariant; baseVariant: RecommendationVariant };
  routine: Routine;
  safetyPositive: boolean;
  /** Show the gentle "consult a doctor" notice. */
  doctorSuggested: boolean;
};

/**
 * The authoritative result. Pure: the server runs it on stored data, the client runs the same code
 * only in tests and previews (the server computes the stored result).
 */
export function computeResult(input: ResultInput, cfg: ScoringConfig = SCORING_CONFIG): ResultPayload {
  const q = scoreQuestionnaire(input.answers, cfg);
  const photo = computePhotoSignal(input.analyses, cfg);
  const fusion = fuseWithPhoto(q.questionnaireProfile, photo);
  const rec = recommend(fusion.finalProfile, q.concern, {
    q2Score: questionScore(input.answers, 1),
    q3Score: questionScore(input.answers, 2),
    photoFinding: photo.used ? photo.finding : null,
  });
  const keys = onlyActive(rec.keys, input.activeProducts);
  const safetyPositive = input.safetyPositive === true;
  return {
    scoringVersion: cfg.version,
    questionnaireScore: q.total,
    questionnaireProfile: q.questionnaireProfile,
    concern: q.concern,
    photo,
    finalProfile: fusion.finalProfile,
    basis: fusion.basis,
    raisedByPhoto: fusion.raisedByPhoto,
    recommendation: { keys, variant: rec.variant, baseVariant: rec.baseVariant },
    routine: buildRoutine(keys, fusion.finalProfile, q.concern, input.activeProducts),
    safetyPositive,
    doctorSuggested: safetyPositive || (fusion.finalProfile === 'fragile' && photo.doctorSuggested),
  };
}
