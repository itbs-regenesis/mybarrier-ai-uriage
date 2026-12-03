'use client';

import { usePathname, useRouter } from 'next/navigation';
import * as copy from '@/copy/id';
import { api } from '@/lib/api';

const LINKS: [string, string][] = [
  ['/admin', copy.admin.nav.dashboard],
  ['/admin/leads', copy.admin.nav.leads],
  ['/admin/produk', copy.admin.nav.products],
  ['/admin/ai', copy.admin.nav.ai],
  ['/admin/hapus', copy.admin.nav.deletion],
  ['/admin/audit', copy.admin.nav.audit],
  ['/', copy.admin.nav.back],
];

export function AdminNav() {
  const path = usePathname();
  const router = useRouter();
  const logout = async () => {
    try {
      await api('/api/admin/logout', { body: {} });
    } finally {
      router.refresh();
    }
  };
  return (
    <nav aria-label="Menu admin">
      {LINKS.map(([href, label]) => (
        <a key={href} href={href} aria-current={path === href ? 'page' : undefined}>
          {label}
        </a>
      ))}
      <button type="button" className="nav-logout" onClick={logout} data-testid="admin-logout">
        {copy.admin.logout}
      </button>
    </nav>
  );
}
