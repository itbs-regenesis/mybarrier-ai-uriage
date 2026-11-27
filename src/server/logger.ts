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
    ],
    censor: '[redacted]',
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});
