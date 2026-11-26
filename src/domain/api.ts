import { z } from 'zod';
import { ANGLES, ObservationSchema } from './observation';
import { AGE_RANGES, OPTIONS_PER_QUESTION, QUESTION_COUNT } from './questionnaire';
import { CODE_ALPHABET, CODE_LENGTH } from './deletionCode';

/** Request and response schemas shared by client and server (DECISIONS.md D008). */

export const ConsentPayloadSchema = z
  .object({
    consentVersionId: z.uuid(),
    /** Consent A is required to create anything at all. */
    a: z.literal(true),
    /** Consent B (photo analysis) may be given now or later at the photo step. */
    b: z.boolean(),
  })
  .strict();

export const CreateConsultationSchema = z
  .object({
    /** Optional client-generated UUIDv7, so a retried or offline-queued create is idempotent. */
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

export const PhotoConsentSchema = z.object({ consentVersionId: z.uuid(), b: z.literal(true) }).strict();

export const AnalyzeFieldsSchema = z.object({
  angle: z.enum(ANGLES),
  clientQualityPassed: z.enum(['true', 'false']).transform((v) => v === 'true'),
});

export const OutcomeSchema = z
  .object({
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

const codeChars = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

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
    deletionCode: z.string().regex(codeChars),
  })
  .strict();
export type OfflineConsultationBody = z.infer<typeof OfflineConsultationSchema>;

export const LoginSchema = z
  .object({
    username: z
      .string()
      .min(3)
      .max(64)
      .regex(/^[a-zA-Z0-9._-]+$/),
    password: z.string().min(1).max(200),
  })
  .strict();

export const SelectStoreSchema = z.object({ storeId: z.uuid() }).strict();

export const AnalyzeResponseSchema = z.object({
  analysisId: z.uuid(),
  angle: z.enum(ANGLES),
  observation: ObservationSchema,
  usable: z.boolean(),
});
export type AnalyzeResponse = z.infer<typeof AnalyzeResponseSchema>;

/** Error envelope returned by every API route. */
export type ApiError = { error: { code: string; message: string } };
