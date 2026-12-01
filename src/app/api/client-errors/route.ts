import { z } from 'zod';
import { route } from '@/server/http/route';
import { LIMITS } from '@/server/http/rateLimit';
import { logger } from '@/server/logger';
import { maskEmails } from '@/server/services/email';

/**
 * Browser error reports (D112): written to the server log as `client.error`, never stored in the
 * database. Every text is cut short and any e-mail address in it is masked.
 */
const Body = z
  .object({
    kind: z.enum(['error', 'rejection', 'render']),
    message: z.string().max(400),
    stack: z.string().max(2000).default(''),
    where: z.string().max(160).default(''),
    path: z.string().max(160).default(''),
    viewport: z.string().max(40).default(''),
    ua: z.string().max(300).default(''),
  })
  .strict();

const clean = (s: string, max: number) => maskEmails(s.replace(/[\r\n]+/g, ' | '), []).slice(0, max);

export const POST = route(
  { access: 'public', body: Body, limit: LIMITS.clientErrorsPerAddress },
  async ({ body }) => {
    logger.warn(
      {
        event: 'client.error',
        kind: body.kind,
        message: clean(body.message, 300),
        stack: body.stack
          .split(/\r?\n/)
          .slice(0, 8)
          .map((l) => clean(l, 200))
          .join(' | '),
        where: clean(body.where, 160),
        path: clean(body.path, 160),
        viewport: clean(body.viewport, 40),
        ua: clean(body.ua, 300),
      },
      'browser error',
    );
    return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
  },
);
