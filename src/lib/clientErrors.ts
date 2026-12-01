/**
 * Browser errors reported to the server log (D112). A fault that only happens on one device (the iPad
 * report of 2026-12-01) cannot be seen otherwise: there is no developer console at the counter.
 * Sends only the error text, a short stack, the page path, the screen size, and the browser name;
 * never a photo, an answer, or anything typed. At most five distinct reports per page load.
 */
const MAX_REPORTS = 5;
const sent = new Set<string>();
let installed = false;

export type ClientErrorKind = 'error' | 'rejection' | 'render';

function text(v: unknown, max: number): string {
  return String(v ?? '').slice(0, max);
}

export function reportClientError(kind: ClientErrorKind, err: unknown, where = ''): void {
  try {
    const e = err instanceof Error ? err : null;
    const message = text(e ? `${e.name}: ${e.message}` : err, 300);
    const key = `${kind}|${message}|${where}`;
    if (sent.has(key) || sent.size >= MAX_REPORTS) return;
    sent.add(key);
    const body = JSON.stringify({
      kind,
      message,
      stack: text(e?.stack, 1500),
      where: text(where, 120),
      path: text(location.pathname, 120),
      viewport: `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio || 1}`,
      ua: text(navigator.userAgent, 240),
    });
    void fetch('/api/client-errors', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-requested-with': 'skinbarrier' },
      body,
      keepalive: true,
      credentials: 'same-origin',
    }).catch(() => {});
  } catch {
    // Reporting must never cause a second error.
  }
}

/** Reports uncaught errors and unhandled promise rejections of this page. */
export function installClientErrorReporting(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (ev) => {
    // Resource load errors (an image that failed) have no message and are not code faults.
    if (!ev.message && !ev.error) return;
    reportClientError('error', ev.error ?? ev.message, `${text(ev.filename, 80)}:${ev.lineno}:${ev.colno}`);
  });
  window.addEventListener('unhandledrejection', (ev) => reportClientError('rejection', ev.reason));
}
