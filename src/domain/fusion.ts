import type { PhotoSignal } from './photoSignal';
import { nextProfile, type Profile } from './questionnaire';

export type Basis = 'questionnaire' | 'questionnaire_and_photo';

export type FusionResult = {
  finalProfile: Profile;
  basis: Basis;
  raisedByPhoto: boolean;
};

/**
 * Conservative fusion (docs/ARCHITECTURE.md):
 * the photo is used only when the signal is usable; it can raise the profile by at most one level and
 * can never lower it. The language model never decides the profile.
 */
export function fuseWithPhoto(questionnaireProfile: Profile, signal: PhotoSignal | null): FusionResult {
  if (!signal || !signal.used) {
    return { finalProfile: questionnaireProfile, basis: 'questionnaire', raisedByPhoto: false };
  }
  if (signal.raise && questionnaireProfile !== 'fragile') {
    return {
      finalProfile: nextProfile(questionnaireProfile),
      basis: 'questionnaire_and_photo',
      raisedByPhoto: true,
    };
  }
  return { finalProfile: questionnaireProfile, basis: 'questionnaire_and_photo', raisedByPhoto: false };
}
