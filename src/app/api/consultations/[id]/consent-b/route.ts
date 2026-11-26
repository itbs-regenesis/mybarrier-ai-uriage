import { PhotoConsentSchema } from '@/domain/api';
import { route } from '@/server/http/route';
import { grantPhotoConsent } from '@/server/services/consultations';

/** Consent B given later, at the photo step. */
export const POST = route(
  { access: ['da', 'admin'], body: PhotoConsentSchema },
  async ({ user, body, params }) => grantPhotoConsent(params.id!, user, body.consentVersionId),
);
