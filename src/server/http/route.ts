import { NextResponse, type NextRequest } from 'next/server';
import { z, ZodError, type ZodType } from 'zod';
import { env } from '../env';
import { logger } from '../logger';
import { readSession, sessionCookieName, type Role, type SessionUser } from '../auth/sessions';
import { clientAddressKey } from './clientAddress';
import { ApiError, Errors } from './errors';
import { hit, LIMITS, type Limit } from './rateLimit';

export const CSRF_HEADER = 'x-requested-with';
export const CSRF_VALUE = 'skinbarrier';
const MAX_JSON_BYTES = 64 * 1024;

type Access = 'public' | 'session' | Role[];

export type HandlerContext<B, Q> = {
  req: NextRequest;
  user: SessionUser;
  body: B;
  query: Q;
  params: Record<string, string>;
  addressKey: string;
};

type Options<B, Q> = {
  access: Access;
  body?: ZodType<B>;
  query?: ZodType<Q>;
  /** Extra limit per session (writes get perSessionWrite automatically). */
  limit?: Limit;
  /** The route needs a store chosen in the session. */
  needsStore?: boolean;
};

type RouteFn = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

export function errorResponse(status: number, code: string, message?: string): Response {
  return NextResponse.json(
    { error: { code, message: message ?? code } },
    { status, headers: { 'cache-control': 'no-store' } },
  );
}

/** Origin must match APP_URL and writes need the custom header (DECISIONS.md D009). */
export function checkCsrf(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  const expected = new URL(env().APP_URL).origin;
  if (origin !== expected) return false;
  return req.headers.get(CSRF_HEADER) === CSRF_VALUE;
}

/**
 * Wraps every API route: rate limit per address, CSRF on writes, session and role check,
 * store requirement, body and query validation (unknown fields refused by strict schemas),
 * and error mapping to stable codes. No business logic lives in route files.
 */
export function route<B = undefined, Q = undefined>(
  opts: Options<B, Q>,
  fn: (ctx: HandlerContext<B, Q>) => Promise<Response | unknown>,
): RouteFn {
  return async (req, routeCtx) => {
    const started = Date.now();
    try {
      const addressKey = clientAddressKey(req.headers);
      if (!hit(LIMITS.perAddress, addressKey)) throw Errors.rateLimited();
      const isWrite = !['GET', 'HEAD'].includes(req.method);
      if (isWrite && !checkCsrf(req)) throw Errors.csrf();

      let user: SessionUser | null = null;
      if (opts.access !== 'public') {
        user = await readSession(req.cookies.get(sessionCookieName())?.value);
        if (!user) throw Errors.unauthenticated();
        if (Array.isArray(opts.access) && !opts.access.includes(user.role)) throw Errors.forbidden();
        if (isWrite && !hit(LIMITS.perSessionWrite, user.tokenHash)) throw Errors.rateLimited();
        if (opts.limit && !hit(opts.limit, user.tokenHash)) throw Errors.rateLimited();
        if (opts.needsStore && !user.storeId) throw Errors.storeRequired();
      }

      let body = undefined as B;
      if (opts.body) {
        const len = Number(req.headers.get('content-length') ?? '0');
        if (len > MAX_JSON_BYTES) throw Errors.tooLarge();
        const text = await req.text();
        if (text.length > MAX_JSON_BYTES) throw Errors.tooLarge();
        let json: unknown;
        try {
          json = text ? JSON.parse(text) : {};
        } catch {
          throw Errors.validation('Invalid JSON');
        }
        body = opts.body.parse(json);
      }
      let query = undefined as Q;
      if (opts.query) query = opts.query.parse(Object.fromEntries(req.nextUrl.searchParams.entries()));
      const params = routeCtx?.params ? await routeCtx.params : {};
      if (params.id !== undefined && !z.uuid().safeParse(params.id).success) throw Errors.notFound();

      const out = await fn({ req, user: user as SessionUser, body, query, params, addressKey });
      if (out instanceof Response) return out;
      return NextResponse.json(out ?? { ok: true }, { headers: { 'cache-control': 'no-store' } });
    } catch (err) {
      if (err instanceof ApiError) return errorResponse(err.status, err.code, err.message);
      if (err instanceof ZodError) {
        return errorResponse(
          400,
          'VALIDATION',
          err.issues.map((i) => i.path.join('.') || i.message).join(', '),
        );
      }
      logger.error(
        {
          err: err instanceof Error ? { name: err.name, message: err.message } : 'unknown',
          path: req.nextUrl.pathname,
          ms: Date.now() - started,
        },
        'request failed',
      );
      return errorResponse(500, 'INTERNAL');
    }
  };
}
