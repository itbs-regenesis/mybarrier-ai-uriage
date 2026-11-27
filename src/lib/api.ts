'use client';

/** Browser API client: JSON, CSRF header, stable error codes, and a distinct NETWORK error for connection problems. */
export class ApiClientError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
  ) {
    super(code);
  }
  get isNetwork(): boolean {
    return this.code === 'NETWORK' || this.status >= 500;
  }
}

type Opts = {
  method?: string;
  body?: unknown;
  form?: FormData;
  headers?: Record<string, string>;
  signal?: AbortSignal;
};

export async function api<T = unknown>(path: string, opts: Opts = {}): Promise<T> {
  const headers: Record<string, string> = { 'x-requested-with': 'skinbarrier', ...(opts.headers ?? {}) };
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method ?? (body ? 'POST' : 'GET'),
      headers,
      body,
      signal: opts.signal,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw new ApiClientError('TIMEOUT', 0);
    throw new ApiClientError('NETWORK', 0);
  }
  if (!res.ok) {
    let code = res.status >= 500 ? 'INTERNAL' : 'VALIDATION';
    try {
      const j = (await res.json()) as { error?: { code?: string } };
      if (j.error?.code) code = j.error.code;
    } catch {
      /* not JSON */
    }
    throw new ApiClientError(code, res.status);
  }
  const ct = res.headers.get('content-type') ?? '';
  return (ct.includes('application/json') ? await res.json() : await res.text()) as T;
}
