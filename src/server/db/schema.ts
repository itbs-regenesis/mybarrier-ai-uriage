import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { DA_NAMES, GUARDIAN_STORES } from '@/domain/event';

/*
 * Database schema (event edition, DECISIONS.md D067 to D070): no user, session, or store tables.
 * The database only keeps what the consultation produces at the end. Column names are snake_case
 * (drizzle `casing: 'snake_case'`), timestamps are timestamptz (UTC), ids are UUIDv7 from the app.
 * Customer name, phone, and email live only in `leads`, optional and with consent (D115). No table holds
 * a home address, raw IP, or any image.
 */

const ts = () => timestamp({ withTimezone: true });
const inList = (col: string, values: readonly string[]) =>
  sql.raw(`${col} IN (${values.map((v) => `'${v.replace(/'/g, "''")}'`).join(', ')})`);

export const consentVersions = pgTable(
  'consent_versions',
  {
    id: uuid().primaryKey(),
    version: text().notNull(),
    language: text().notNull().default('id'),
    fullText: text().notNull(),
    sha256: text().notNull(),
    status: text().notNull().default('draft'),
    effectiveDate: date(),
    createdAt: ts().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('consent_versions_version_lang_key').on(t.version, t.language),
    check('consent_versions_status_chk', inList('status', ['draft', 'approved'])),
  ],
);

export const consultations = pgTable(
  'consultations',
  {
    id: uuid().primaryKey(),
    ageRange: text().notNull(),
    status: text().notNull().default('started'),
    /** Created by the retired offline edition (always false since D081; kept for older rows). */
    offline: boolean().notNull().default(false),
    startedAt: ts().notNull().defaultNow(),
    finishedAt: ts(),
    scoringVersion: text(),
    photoAttempts: smallint().notNull().default(0),
    /** How many times the report was emailed (cap only; the address is in `leads`). */
    emailSends: smallint().notNull().default(0),
  },
  (t) => [
    index('consultations_started_idx').on(t.startedAt.desc()),
    check('consultations_age_chk', inList('age_range', ['18-24', '25-34', '35-44', '45-54', '55+'])),
    check('consultations_status_chk', inList('status', ['started', 'answered', 'completed'])),
  ],
);

/**
 * Consent evidence. Kept in minimal form after a deletion (legal accountability), so there is no
 * foreign key to consultations: the consultation row may be gone while this row remains.
 */
export const consentRecords = pgTable(
  'consent_records',
  {
    id: uuid().primaryKey(),
    consultationId: uuid().notNull(),
    consentVersionId: uuid()
      .notNull()
      .references(() => consentVersions.id),
    consentA: boolean().notNull(),
    consentB: boolean().notNull(),
    givenAt: ts().notNull().defaultNow(),
    bGivenAt: ts(),
    userAgentHash: text(),
    withdrawnAt: ts(),
  },
  (t) => [
    uniqueIndex('consent_records_consultation_key').on(t.consultationId),
    check('consent_records_a_chk', sql`consent_a = true`),
  ],
);

export const answers = pgTable(
  'answers',
  {
    consultationId: uuid()
      .notNull()
      .references(() => consultations.id, { onDelete: 'cascade' }),
    questionKey: text().notNull(),
    optionIndex: smallint().notNull(),
    score: smallint(),
    concern: text(),
  },
  (t) => [
    primaryKey({ columns: [t.consultationId, t.questionKey] }),
    check('answers_option_chk', sql`option_index BETWEEN 0 AND 3`),
  ],
);

export const photoAnalyses = pgTable(
  'photo_analyses',
  {
    id: uuid().primaryKey(),
    consultationId: uuid()
      .notNull()
      .references(() => consultations.id, { onDelete: 'cascade' }),
    angle: text().notNull(),
    observation: jsonb().notNull(),
    provider: text().notNull(),
    model: text().notNull(),
    promptVersion: text().notNull(),
    qualityUsable: boolean().notNull(),
    clientQualityPassed: boolean().notNull(),
    sanitizeReport: jsonb(),
    createdAt: ts().notNull().defaultNow(),
  },
  (t) => [
    index('photo_analyses_consultation_idx').on(t.consultationId, t.createdAt.desc()),
    check('photo_analyses_angle_chk', inList('angle', ['front', 'left', 'right'])),
  ],
);

export const results = pgTable(
  'results',
  {
    consultationId: uuid()
      .primaryKey()
      .references(() => consultations.id, { onDelete: 'cascade' }),
    questionnaireScore: smallint().notNull(),
    questionnaireProfile: text().notNull(),
    photoSignal: jsonb().notNull(),
    finalProfile: text().notNull(),
    basis: text().notNull(),
    concern: text().notNull(),
    finding: text(),
    variant: text().notNull(),
    recommendedSkus: text().array().notNull(),
    doctorSuggested: boolean().notNull().default(false),
    scoringVersion: text().notNull(),
    createdAt: ts().notNull().defaultNow(),
  },
  (t) => [
    index('results_final_profile_idx').on(t.finalProfile),
    check('results_q_profile_chk', inList('questionnaire_profile', ['stable', 'stressed', 'fragile'])),
    check('results_final_profile_chk', inList('final_profile', ['stable', 'stressed', 'fragile'])),
    check('results_basis_chk', inList('basis', ['questionnaire', 'questionnaire_and_photo'])),
    check('results_concern_chk', inList('concern', ['barrier', 'blemish', 'darkspot', 'dry'])),
    check('results_score_chk', sql`questionnaire_score BETWEEN 0 AND 15`),
  ],
);

export const products = pgTable('products', {
  key: text().primaryKey(),
  skuCode: text().notNull(),
  name: text().notNull(),
  category: text().notNull(),
  descriptionId: text().notNull(),
  image: text().notNull(),
  active: boolean().notNull().default(true),
  sortOrder: integer().notNull().default(0),
  updatedAt: ts().notNull().defaultNow(),
});

/** The DA's outcome record. Store and DA are chosen from the event lists (src/domain/event.ts). */
export const outcomes = pgTable(
  'outcomes',
  {
    consultationId: uuid()
      .primaryKey()
      .references(() => consultations.id, { onDelete: 'cascade' }),
    storeName: text().notNull(),
    daName: text().notNull(),
    purchase: boolean().notNull(),
    skuCount: smallint().notNull(),
    basketIdr: integer().notNull(),
    reward: text().notNull(),
    notes: text().notNull().default(''),
    recordedAt: ts().notNull().defaultNow(),
    idempotencyKey: text().notNull(),
  },
  (t) => [
    uniqueIndex('outcomes_idempotency_key').on(t.idempotencyKey),
    index('outcomes_recorded_idx').on(t.recordedAt.desc()),
    index('outcomes_store_idx').on(t.storeName),
    check('outcomes_store_chk', inList('store_name', GUARDIAN_STORES)),
    check('outcomes_da_chk', inList('da_name', DA_NAMES)),
    check('outcomes_sku_chk', sql`sku_count BETWEEN 0 AND 50`),
    check('outcomes_basket_chk', sql`basket_idr BETWEEN 0 AND 100000000`),
  ],
);

/**
 * Optional contact data the customer chose to give on the outcome page (D115). One row per consultation;
 * it goes with the consultation on erasure and on the retention purge (cascade). Personal data: never logged.
 */
export const leads = pgTable(
  'leads',
  {
    consultationId: uuid()
      .primaryKey()
      .references(() => consultations.id, { onDelete: 'cascade' }),
    name: text().notNull().default(''),
    phone: text().notNull().default(''),
    email: text().notNull().default(''),
    /** Separate, optional consent to receive product information and promotions. */
    marketingOptIn: boolean().notNull().default(false),
    /** Version of the consent text that held the contact consent the customer gave. */
    consentVersion: text().notNull(),
    consentedAt: ts().notNull().defaultNow(),
    /** Set when the report was sent to `email`; cleared when the address changes. */
    emailSentAt: ts(),
    createdAt: ts().notNull().defaultNow(),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [
    index('leads_created_idx').on(t.createdAt.desc()),
    check('leads_contact_chk', sql`name <> '' OR phone <> '' OR email <> ''`),
    check('leads_length_chk', sql`length(name) <= 100 AND length(phone) <= 25 AND length(email) <= 254`),
  ],
);

/** AI cost tracking. Kept after a consultation is deleted (no foreign key); never holds image content. */
export const aiUsage = pgTable(
  'ai_usage',
  {
    id: uuid().primaryKey(),
    at: ts().notNull().defaultNow(),
    consultationId: uuid(),
    angle: text(),
    provider: text().notNull(),
    model: text().notNull(),
    promptVersion: text().notNull(),
    inputTokens: integer().notNull().default(0),
    outputTokens: integer().notNull().default(0),
    thinkingTokens: integer().notNull().default(0),
    latencyMs: integer().notNull().default(0),
    status: text().notNull(),
    estimatedCostUsd: numeric({ precision: 12, scale: 6 }).notNull().default('0'),
  },
  (t) => [
    index('ai_usage_at_idx').on(t.at.desc()),
    check(
      'ai_usage_status_chk',
      inList('status', ['ok', 'invalid_json', 'timeout', 'error', 'unusable', 'blocked']),
    ),
  ],
);

export const appSettings = pgTable('app_settings', {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedAt: ts().notNull().defaultNow(),
});

/**
 * Anonymised monthly aggregates kept by scripts/purge.ts when PURGE_KEEP_AGGREGATES=true.
 * No consultation id, no free text: counts only.
 */
export const consultationAggregates = pgTable(
  'consultation_aggregates',
  {
    month: date().notNull(),
    storeName: text().notNull(),
    finalProfile: text().notNull(),
    concern: text().notNull(),
    basis: text().notNull(),
    consultations: integer().notNull(),
    purchases: integer().notNull(),
    basketIdrSum: bigint({ mode: 'number' }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.month, t.storeName, t.finalProfile, t.concern, t.basis] })],
);

/** Append only: the application role has INSERT and SELECT only (migration 0001). */
export const auditLog = pgTable(
  'audit_log',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    at: ts().notNull().defaultNow(),
    /** 'admin', 'system', or 'public' (there are no user accounts). */
    actor: text().notNull(),
    action: text().notNull(),
    targetType: text(),
    targetId: text(),
    detail: jsonb()
      .notNull()
      .default(sql`'{}'::jsonb`),
  },
  (t) => [index('audit_log_at_idx').on(t.at.desc()), index('audit_log_action_idx').on(t.action)],
);
