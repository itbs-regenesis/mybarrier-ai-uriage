'use client';

import { useEffect, useSyncExternalStore, type ReactNode } from 'react';
import * as copy from '@/copy/id';
import { usePremiumEffects } from '@/lib/effects';

function subscribeOnline(cb: () => void) {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
}

/**
 * Page frame (owner request 2026-11-26): the header shows only the URIAGE logo and the product name,
 * the footer one line. The app is online only (D081): it removes any service worker and cache left by
 * the earlier offline edition, and shows a banner while the connection is lost.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );

  usePremiumEffects();

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker
        .getRegistrations()
        .then((rs) => Promise.all(rs.map((r) => r.unregister())))
        .catch(() => {});
    }
    if ('caches' in window) {
      void caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        .catch(() => {});
    }
    // Earlier offline edition: drop its IndexedDB outbox (it could only replay outdated requests).
    try {
      indexedDB.deleteDatabase('skinbarrier');
    } catch {
      /* not available */
    }
  }, []);

  return (
    <div className="app">
      <div className="bg-blobs" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </div>
      {/* Rising thermal-water bubbles: decorative only. */}
      <div className="bg-bubbles" aria-hidden="true">
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i} style={{ ['--i' as string]: i }} />
        ))}
      </div>
      <a href="#main" className="skip-link">
        {copy.app.skipToContent}
      </a>
      <header className="topbar">
        <span className="topbar-sweep" aria-hidden="true" />
        <img
          className="topbar-logo"
          src="/assets/logo-uriage.png"
          alt={copy.app.brand}
          width={107}
          height={40}
        />
        <span className="topbar-title">
          {copy.app.name.split(' ').map((w, i) => (
            <span key={i}>
              {i > 0 && ' '}
              <span className="tw" style={{ ['--i' as string]: i }}>
                {w}
              </span>
            </span>
          ))}
        </span>
      </header>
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
