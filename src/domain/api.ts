import { z } from 'zod';
import { ANGLES, ObservationSchema } from './observation';
import { AGE_RANGES, OPTIONS_PER_QUESTION, QUESTION_COUNT } from './questionnaire';
import { DA_NAMES, GUARDIAN_STORES } from './event';
import { cleanName, EMAIL_MAX, NAME_MAX, normalizePhone, PHONE_MAX } from './contact';

/** Request and response schemas shared by client and server (DECISIONS.md D008). */

export const ConsentPayloadSchema = z
  .object({
    consentVersionId: z.uuid(),
    /** Consent A (questionnaire and profile) is required. */
    a: z.literal(true),
    /** Consent B (face photos and AI analysis) is required too: the photo step is mandatory (D067). */
    b: z.literal(true),
  })
  .strict();

export const CreateConsultationSchema = z
  .object({
    /** Client-generated UUIDv7, so a retried create is idempotent. */
    id: z.uuid().optional(),
    ageRange: z.enum(AGE_RANGES),
    consent: ConsentPayloadSchema,
  })
  .strict();
export type CreateConsultationBody = z.infer<typeof CreateConsultationSchema>;

export const AnswersSchema = z
  .object({
    answers: z
      .array(
        z
          .number()
          .int()
          .min(0)
          .max(OPTIONS_PER_QUESTION - 1),
      )
      .length(QUESTION_COUNT),
    safetyPositive: z.boolean().nullable().optional(),
  })
  .strict();
export type AnswersBody = z.infer<typeof AnswersSchema>;

export const AnalyzeFieldsSchema = z.object({
  angle: z.enum(ANGLES),
  clientQualityPassed: z.enum(['true', 'false']).transform((v) => v === 'true'),
});

const nameField = z.string().max(NAME_MAX).default('').transform(cleanName);
const phoneField = z
  .string()
  .max(PHONE_MAX)
  .default('')
  .transform((v, ctx) => {
    const phone = normalizePhone(v);
    if (phone === null) {
      ctx.addIssue({ code: 'custom', message: 'Invalid phone number' });
      return z.NEVER;
    }
    return phone;
  });

/** Optional customer data (D115). Sent only when at least one field is filled and consent was given. */
export const LeadSchema = z
  .object({
    name: nameField,
    phone: phoneField,
    email: z.union([z.literal(''), z.email().max(EMAIL_MAX)]).default(''),
    /** The customer agreed that this contact data is stored. */
    consent: z.literal(true),
    marketing: z.boolean().default(false),
  })
  .strict()
  .refine((l) => Boolean(l.name || l.phone || l.email), {
    message: 'At least one contact field is required',
    path: ['name'],
  });
export type LeadBody = z.infer<typeof LeadSchema>;

export const OutcomeSchema = z
  .object({
    storeName: z.enum(GUARDIAN_STORES),
    daName: z.enum(DA_NAMES),
    purchase: z.boolean(),
    skuCount: z.number().int().min(0).max(50),
    basketIdr: z.number().int().min(0).max(100_000_000),
    reward: z
      .string()
      .min(1)
      .max(32)
      .regex(/^[A-Z0-9_]+$/),
    notes: z.string().max(500).default(''),
    lead: LeadSchema.optional(),
  })
  .strict()
  .refine((o) => o.purchase || (o.skuCount === 0 && o.basketIdr === 0), {
    message: 'Without a purchase, SKU count and basket value must be 0',
    path: ['purchase'],
  });
export type OutcomeBody = z.infer<typeof OutcomeSchema>;

/** Fields of the multipart "send my analysis by email" request (the PDF travels as a file part). */
export const EmailFieldsSchema = z.object({
  email: z.email().max(EMAIL_MAX),
  /** The customer agreed that the contact data is stored and the report (with photos) is emailed. */
  consent: z.literal('true'),
  name: nameField,
  phone: phoneField,
  marketing: z.enum(['true', 'false']).default('false'),
});

export const AdminLoginSchema = z.object({ password: z.string().min(1).max(200) }).strict();

export const AnalyzeResponseSchema = z.object({
  analysisId: z.uuid(),
  angle: z.enum(ANGLES),
  observation: ObservationSchema,
  usable: z.boolean(),
  /** True with the mock provider: the result page labels the analysis as a simulation (D085). */
  simulated: z.boolean(),
});
export type AnalyzeResponse = z.infer<typeof AnalyzeResponseSchema>;

/** Error envelope returned by every API route. */
export type ApiError = { error: { code: string; message: string } };
