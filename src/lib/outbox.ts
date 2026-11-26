'use client';

/**
 * Offline outbox in IndexedDB (prompt section 3 "Offline"). Finalised questionnaire-only consultations
 * and DA outcomes wait here until the network is back, then are sent in order. Every item carries an
 * idempotency key, so a lost response can never create a duplicate. Items are deleted once accepted.
 * Data held here is the same minimal data the server stores (no name, no contact, no photo).
 */

export type OutboxItem = {
  id: string;
  kind: 'consultation' | 'outcome';
  path: string;
  body: unknown;
  idempotencyKey?: string;
  createdAt: number;
  attempts: number;
  failed?: string;
};

const DB = 'skinbarrier';
const STORE = 'outbox';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => {
      db.close();
      resolve(r.result);
    };
    t.onerror = () => reject(t.error);
  });
}

export async function enqueue(item: Omit<OutboxItem, 'createdAt' | 'attempts'>): Promise<void> {
  await tx('readwrite', (s) => s.put({ ...item, createdAt: Date.now(), attempts: 0 }));
  notify();
  void flush();
}

export async function list(): Promise<OutboxItem[]> {
  const all = await tx<OutboxItem[]>('readonly', (s) => s.getAll() as IDBRequest<OutboxItem[]>);
  return all.sort((a, b) => a.createdAt - b.createdAt);
}

export async function pendingCount(): Promise<number> {
  try {
    return (await list()).filter((i) => !i.failed).length;
  } catch {
    return 0;
  }
}

const listeners = new Set<() => void>();
export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function notify() {
  for (const l of listeners) l();
}

let flushing: Promise<void> | null = null;

/** Sends pending items in order; stops at the first network or server error and retries later. */
export function flush(): Promise<void> {
  flushing ??= (async () => {
    try {
      for (const item of await list()) {
        if (item.failed) continue;
        let res: Response;
        try {
          res = await fetch(item.path, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-requested-with': 'skinbarrier',
              ...(item.idempotencyKey ? { 'idempotency-key': item.idempotencyKey } : {}),
            },
            body: JSON.stringify(item.body),
            credentials: 'same-origin',
          });
        } catch {
          break; // still offline
        }
        if (res.ok || res.status === 409) {
          await tx('readwrite', (s) => s.delete(item.id));
        } else if (res.status >= 500 || res.status === 429 || res.status === 401) {
          await tx('readwrite', (s) => s.put({ ...item, attempts: item.attempts + 1 }));
          break; // server busy or the DA must sign in again: keep the item
        } else {
          await tx('readwrite', (s) =>
            s.put({ ...item, attempts: item.attempts + 1, failed: `HTTP ${res.status}` }),
          );
        }
        notify();
      }
    } finally {
      flushing = null;
      notify();
    }
  })();
  return flushing;
}

let started = false;
/** Retries on reconnect, when the tab becomes visible, and every 15 seconds. */
export function startOutbox(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.addEventListener('online', () => void flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void flush();
  });
  setInterval(() => void flush(), 15_000);
  void flush();
}
