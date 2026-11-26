import { z } from 'zod';
import { ANGLES, ObservationSchema } from './observation';
import { AGE_RANGES, OPTIONS_PER_QUESTION, QUESTION_COUNT } from './questionnaire';
import { DA_NAMES, GUARDIAN_STORES } from './event';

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
    /** Client-generated UUIDv7, so a retried or offline-queued create is idempotent. */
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
  })
  .strict()
  .refine((o) => o.purchase || (o.skuCount === 0 && o.basketIdr === 0), {
    message: 'Without a purchase, SKU count and basket value must be 0',
    path: ['purchase'],
  });
export type OutcomeBody = z.infer<typeof OutcomeSchema>;

/** Offline bundle: a whole questionnaire-only consultation finalised without network. */
export const OfflineConsultationSchema = z
  .object({
    id: z.uuid(),
    startedAt: z.iso.datetime(),
    finishedAt: z.iso.datetime(),
    ageRange: z.enum(AGE_RANGES),
    consent: ConsentPayloadSchema,
    answers: AnswersSchema.shape.answers,
    safetyPositive: z.boolean().nullable().optional(),
  })
  .strict();
export type OfflineConsultationBody = z.infer<typeof OfflineConsultationSchema>;

/** Fields of the multipart "send my analysis by email" request (the PDF travels as a file part). */
export const EmailFieldsSchema = z.object({
  email: z.email().max(254),
  /** The customer ticked the specific consent for sending the report (with photos) by email. */
  consent: z.literal('true'),
});

export const AdminLoginSchema = z.object({ password: z.string().min(1).max(200) }).strict();

export const AnalyzeResponseSchema = z.object({
  analysisId: z.uuid(),
  angle: z.enum(ANGLES),
  observation: ObservationSchema,
  usable: z.boolean(),
});
export type AnalyzeResponse = z.infer<typeof AnalyzeResponseSchema>;

/** Error envelope returned by every API route. */
export type ApiError = { error: { code: string; message: string } };
