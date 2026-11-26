/**
 * Consent gating (prompt 10.1). Pure rules used by the client flow and the server services.
 */

export type ConsentState = { a: boolean; b: boolean };

/** Nothing can be created, stored, or captured without consent A. */
export function canCreateConsultation(c: ConsentState): boolean {
  return c.a === true;
}

/** Camera access and photo upload need both A and B. */
export function canUsePhoto(c: ConsentState): boolean {
  return c.a === true && c.b === true;
}

/** The consent screen's main button is enabled only when A is ticked. */
export function primaryButtonEnabled(c: ConsentState): boolean {
  return c.a === true;
}

export type ConsentChoice = 'agree' | 'agree_without_photo' | 'decline';

/** Resolves the consent screen into the state the flow continues with, or null when the session ends. */
export function resolveConsentChoice(choice: ConsentChoice, ticked: ConsentState): ConsentState | null {
  if (choice === 'decline') return null;
  if (!ticked.a) return null;
  if (choice === 'agree_without_photo') return { a: true, b: false };
  return { a: true, b: ticked.b };
}
