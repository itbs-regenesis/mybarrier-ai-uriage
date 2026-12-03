import { EmailFieldsSchema } from '@/domain/api';
import { route } from '@/server/http/route';
import { Errors } from '@/server/http/errors';
import { LIMITS } from '@/server/http/rateLimit';
import { MAX_PDF_BYTES, sendReport } from '@/server/services/email';

/**
 * Multipart: email, consent ("true"), pdf (application/pdf), and optionally name, phone, marketing.
 * Stores the contact data as a lead (D115) and sends the analysis to the address. The PDF is never
 * stored, and no contact data is logged.
 */
export const POST = route({ access: 'public', limit: LIMITS.emailPerAddress }, async ({ req, params }) => {
  const len = Number(req.headers.get('content-length') ?? '0');
  if (len > MAX_PDF_BYTES + 64 * 1024) throw Errors.tooLarge();
  if (!(req.headers.get('content-type') ?? '').startsWith('multipart/form-data'))
    throw Errors.unsupportedMedia();
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw Errors.validation('Invalid form data');
  }
  const text = (name: string) => form.get(name) ?? undefined;
  const fields = EmailFieldsSchema.parse({
    email: form.get('email'),
    consent: form.get('consent'),
    name: text('name'),
    phone: text('phone'),
    marketing: text('marketing'),
  });
  const file = form.get('pdf');
  if (!(file instanceof Blob)) throw Errors.validation('pdf is required');
  if (file.size > MAX_PDF_BYTES) throw Errors.tooLarge();
  const lead = {
    name: fields.name,
    phone: fields.phone,
    email: fields.email,
    consent: true as const,
    marketing: fields.marketing === 'true',
  };
  return sendReport(params.id!, lead, Buffer.from(await file.arrayBuffer()));
});
