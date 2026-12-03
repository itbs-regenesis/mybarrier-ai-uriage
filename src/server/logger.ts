import pino from 'pino';

/**
 * Structured JSON logs without personal data. Redaction is a safety net; the rule is to never pass
 * images, answers, notes, passwords, tokens, or deletion codes to the logger in the first place.
 */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  base: { service: 'skin-barrier-check' },
  redact: {
    paths: [
      'password',
      '*.password',
      'token',
      '*.token',
      'cookie',
      '*.cookie',
      'authorization',
      '*.authorization',
      'image',
      '*.image',
      'deletionCode',
      '*.deletionCode',
      'notes',
      '*.notes',
      'apiKey',
      '*.apiKey',
      // Customer data (D115).
      'phone',
      '*.phone',
      'email',
      '*.email',
      'lead',
      '*.lead',
      'params',
      '*.params',
    ],
    censor: '[redacted]',
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});

/**
 * What may be logged about an unexpected error. A database error from Drizzle carries the failed query
 * with its parameters, which can hold customer data: only the database error code and constraint name
 * are kept for those (D115).
 */
export function describeError(err: unknown): { name: string; message: string; stack?: string } | 'unknown' {
  if (!(err instanceof Error)) return 'unknown';
  const e = err as Error & { query?: unknown; cause?: unknown };
  const cause = (e.cause ?? e) as { code?: unknown; constraint_name?: unknown };
  const isQuery = e.query !== undefined || e.message.startsWith('Failed query') || e.name === 'PostgresError';
  if (isQuery) {
    const code = typeof cause.code === 'string' ? cause.code : 'unknown';
    const constraint = typeof cause.constraint_name === 'string' ? ` ${cause.constraint_name}` : '';
    return { name: 'DatabaseError', message: `database query failed (${code}${constraint})` };
  }
  return {
    name: e.name,
    message: e.message,
    // The stack helps in development; production logs stay minimal.
    ...(process.env.NODE_ENV === 'production' ? {} : { stack: e.stack }),
  };
}
