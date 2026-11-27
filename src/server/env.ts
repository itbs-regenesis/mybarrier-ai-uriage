import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => v === 'true' || v === '1');
const num = (def: number) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? def : Number(v)))
    .pipe(z.number().finite());

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  APP_URL: z.url().default('http://localhost:3100'),
  APP_SECRET: z.string().min(32, 'APP_SECRET must be at least 32 characters'),
  DATABASE_URL: z.string().min(1),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  TRUSTED_PROXY: z.enum(['cloudflare', 'caddy', 'none']).default('none'),
  /** Password for the admin pages (summary, CSV export, AI kill switch). Empty = admin pages disabled. */
  ADMIN_PASSWORD: z.string().default(''),
  ADMIN_SESSION_HOURS: num(8),

  AI_PROVIDER: z.enum(['mock', 'gemini']).default('mock'),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  GEMINI_MEDIA_RESOLUTION: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('HIGH'),
  GEMINI_THINKING_LEVEL: z.enum(['', 'MINIMAL', 'LOW', 'MEDIUM', 'HIGH']).default('LOW'),
  GEMINI_TEMPERATURE: z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? undefined : Number(v))),
  GEMINI_PAID_TIER_CONFIRMED: bool,
  AI_TIMEOUT_MS: num(25000),
  AI_DAILY_CALL_CAP: num(500),
  AI_MONTHLY_BUDGET_USD: num(25),
  AI_PRICE_INPUT_PER_MTOK_USD: num(0.3),
  AI_PRICE_OUTPUT_PER_MTOK_USD: num(2.5),
  AI_MAX_ATTEMPTS_PER_CONSULTATION: num(6),
  MOCK_AI_SCENARIO: z
    .enum([
      'auto',
      'clear',
      'mild',
      'severe',
      'unusable',
      'low_confidence',
      'invalid_json',
      'timeout',
      'error',
    ])
    .default('auto'),

  /** Email delivery of the PDF report: mock (logs only), resend (HTTPS API), or smtp. */
  EMAIL_PROVIDER: z.enum(['mock', 'resend', 'smtp']).default('mock'),
  EMAIL_FROM: z.string().default('URIAGE AI-Based Skin Barrier Analysis <no-reply@example.invalid>'),
  EMAIL_REPLY_TO: z.string().default(''),
  RESEND_API_KEY: z.string().default(''),
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: num(587),
  SMTP_SECURE: bool,
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  EMAIL_MAX_PER_CONSULTATION: num(3),
  EMAIL_DAILY_CAP: num(300),

  CONSENT_APPROVED: bool,
  /** Contact for privacy requests (owner, 2026-11-27): the PT Regenesis Indonesia website. */
  PRIVACY_CONTACT: z
    .string()
    .optional()
    .transform((v) => v?.trim() || 'regenesis.co.id'),
  RETENTION_MONTHS: num(24),
  INACTIVITY_TIMEOUT_SECONDS: num(90),
  SAFETY_QUESTION_ENABLED: bool,
  PHOTO_STORAGE_ENABLED: bool,
  REWARD_OPTIONS: z.string().default('NONE,SAMPLE,GWP,PWP'),
  PURGE_KEEP_AGGREGATES: bool,
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | null = null;

/** Parsed environment. Read lazily so a build without secrets still succeeds. */
export function env(): Env {
  if (cached) return cached;
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`Invalid environment configuration: ${fields}`);
  }
  const e = parsed.data;
  if (e.AI_PROVIDER === 'gemini') {
    if (!e.GEMINI_API_KEY) throw new Error('AI_PROVIDER=gemini requires GEMINI_API_KEY');
    if (!e.GEMINI_PAID_TIER_CONFIRMED) {
      throw new Error(
        'AI_PROVIDER=gemini requires GEMINI_PAID_TIER_CONFIRMED=true (paid tier only, DECISIONS.md D023)',
      );
    }
  }
  if (e.EMAIL_PROVIDER === 'resend' && !e.RESEND_API_KEY)
    throw new Error('EMAIL_PROVIDER=resend requires RESEND_API_KEY');
  if (e.EMAIL_PROVIDER === 'smtp' && !e.SMTP_HOST) throw new Error('EMAIL_PROVIDER=smtp requires SMTP_HOST');
  // A live HTTPS deployment needs a strong admin password (D095); local and test runs are exempt.
  if (e.APP_URL.startsWith('https://') && e.ADMIN_PASSWORD.length > 0 && e.ADMIN_PASSWORD.length < 12) {
    throw new Error('ADMIN_PASSWORD must be at least 12 characters on an https deployment');
  }
  if (e.PHOTO_STORAGE_ENABLED) {
    throw new Error(
      'PHOTO_STORAGE_ENABLED is a disabled stub: storing photos needs a new consent and legal review',
    );
  }
  cached = e;
  return e;
}

export function resetEnvCacheForTests(): void {
  cached = null;
}

export function rewardOptions(): string[] {
  return env()
    .REWARD_OPTIONS.split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^[A-Z0-9_]{1,32}$/.test(s));
}

/** Settings the client needs; never secrets. */
export function publicConfig() {
  const e = env();
  return {
    inactivitySeconds: e.INACTIVITY_TIMEOUT_SECONDS,
    safetyQuestionEnabled: e.SAFETY_QUESTION_ENABLED,
    privacyContact: e.PRIVACY_CONTACT,
    retentionMonths: e.RETENTION_MONTHS,
    consentApproved: e.CONSENT_APPROVED,
    rewardOptions: rewardOptions(),
  };
}
export type PublicConfig = ReturnType<typeof publicConfig>;
