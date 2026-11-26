/**
 * Consent gating. Pure rules used by the client flow and the server.
 * Since the photo step became mandatory (DECISIONS.md D067), both consents are required to continue:
 * A covers the questionnaire and the profile, B covers the face photos and their AI analysis.
 */

export type ConsentState = { a: boolean; b: boolean };

/** Nothing can be created, stored, or captured without both consents. */
export function canStartConsultation(c: ConsentState): boolean {
  return c.a === true && c.b === true;
}

/** Camera access and photo upload need both A and B. */
export function canUsePhoto(c: ConsentState): boolean {
  return c.a === true && c.b === true;
}

export type ConsentChoice = 'agree' | 'decline';

/** Resolves the consent screen into the state the flow continues with, or null when the session ends. */
export function resolveConsentChoice(choice: ConsentChoice, ticked: ConsentState): ConsentState | null {
  if (choice === 'decline') return null;
  return canStartConsultation(ticked) ? { a: true, b: true } : null;
}
