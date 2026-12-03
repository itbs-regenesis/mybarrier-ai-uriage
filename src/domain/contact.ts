/**
 * Optional customer contact data on the outcome page (D115). No validation library here, so the client
 * bundle can use the same rules as the server without loading Zod.
 */

export const NAME_MAX = 100;
export const PHONE_MAX = 25;
export const EMAIL_MAX = 254;

/** The same pattern as the server's `z.email()`, so both sides always agree (a unit test compares them). */
const EMAIL_RE =
  /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;

export function isEmail(raw: string): boolean {
  const t = raw.trim();
  return t.length <= EMAIL_MAX && EMAIL_RE.test(t);
}

/** Removes control characters and doubled spaces. */
export function cleanName(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX);
}

/**
 * Returns '' for an empty field and null for an unusable number. Indonesian numbers typed with +62 or 62
 * are stored in the local form that starts with 0.
 */
export function normalizePhone(raw: string): string | null {
  const t = raw.trim();
  if (!t) return '';
  if (t.length > PHONE_MAX || !/^\+?[0-9 ().-]+$/.test(t)) return null;
  let d = t.replace(/[ ().-]/g, '');
  if (d.startsWith('+62')) d = `0${d.slice(3).replace(/^0/, '')}`;
  else if (d.startsWith('62') && d.length >= 10) d = `0${d.slice(2)}`;
  return /^\+?[0-9]{8,15}$/.test(d) ? d : null;
}

/**
 * Phone number for tables and CSV: grouped with hyphens, so a spreadsheet keeps it as text with its
 * leading zero instead of turning it into a number.
 */
export function formatPhone(phone: string): string {
  if (!phone) return '';
  if (phone.startsWith('+')) return `intl ${phone}`;
  return [phone.slice(0, 4), phone.slice(4, 8), phone.slice(8)].filter(Boolean).join('-');
}

export type CustomerDraft = {
  name: string;
  phone: string;
  email: string;
  /** The customer agreed that the contact data is stored (and the report emailed on request). */
  consent: boolean;
  /** The customer agreed to receive product information and promotions. */
  marketing: boolean;
  /** Address the report was sent to in this consultation, or ''. */
  sentTo: string;
};

export const EMPTY_CUSTOMER: CustomerDraft = {
  name: '',
  phone: '',
  email: '',
  consent: false,
  marketing: false,
  sentTo: '',
};

export function hasContact(c: Pick<CustomerDraft, 'name' | 'phone' | 'email'>): boolean {
  return Boolean(c.name.trim() || c.phone.trim() || c.email.trim());
}
