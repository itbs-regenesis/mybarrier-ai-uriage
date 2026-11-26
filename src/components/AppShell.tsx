'use client';

import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as copy from '@/copy/id';
import { fill } from '@/copy/id';
import { pendingCount, startOutbox, subscribe } from '@/lib/outbox';
import { api } from '@/lib/api';

type Props = {
  children: ReactNode;
  user?: { displayName: string; role: 'admin' | 'da' } | null;
  storeName?: string | null;
  /** Shown to DAs and admins only, never on customer-facing content (prompt 10.1). */
  showDraftBanner?: boolean;
  wide?: boolean;
};

/** Top bar, draft banner, offline banner, pending sync count, and service worker registration. */
function subscribeOnline(cb: () => void) {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
}

export function AppShell({ children, user, storeName, showDraftBanner }: Props) {
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  const [pending, setPending] = useState(0);
  const router = useRouter();

  useEffect(() => {
    if (user) {
      startOutbox();
      const refresh = () => void pendingCount().then(setPending);
      refresh();
      const unsub = subscribe(refresh);
      if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
        navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
      }
      return unsub;
    }
  }, [user]);

  const logout = async () => {
    try {
      await api('/api/auth/logout', { body: {} });
    } finally {
      router.replace('/masuk');
      router.refresh();
    }
  };

  return (
    <div className="app">
      <a href="#main" className="skip-link">
        {copy.app.skipToContent}
      </a>
      <header className="topbar">
        <Link href="/" aria-label={`${copy.app.brand}, beranda`}>
          <img src="/assets/logo-uriage.png" alt={copy.app.brand} width={107} height={40} />
        </Link>
        <div className="meta">
          <span>{copy.app.topMeta}</span>
          {storeName && <span className="chip">{storeName}</span>}
          {pending > 0 && (
            <span className="chip warn" role="status" data-testid="pending-sync">
              {fill(copy.app.pendingSync, { count: pending })}
            </span>
          )}
          {user && (
            <span className="row" style={{ gap: 6 }}>
              {user.role === 'admin' && (
                <a className="btn btn-sm btn-ghost" href="/admin">
                  {copy.auth.adminArea}
                </a>
              )}
              <button className="btn btn-sm btn-ghost" onClick={logout} data-testid="logout">
                {copy.auth.logout}
              </button>
            </span>
          )}
        </div>
      </header>
      {showDraftBanner && (
        <div className="banner-draft" role="note" data-testid="draft-banner">
          {copy.app.draftBanner}
        </div>
      )}
      {!online && (
        <div className="banner-offline" role="status">
          {copy.app.offline}
        </div>
      )}
      <main id="main" className="screen">
        {children}
      </main>
      <footer className="site">{copy.app.footer}</footer>
    </div>
  );
}
