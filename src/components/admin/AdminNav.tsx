'use client';

import { usePathname } from 'next/navigation';
import * as copy from '@/copy/id';

const LINKS: [string, string][] = [
  ['/admin', copy.admin.nav.dashboard],
  ['/admin/pengguna', copy.admin.nav.users],
  ['/admin/toko', copy.admin.nav.stores],
  ['/admin/produk', copy.admin.nav.products],
  ['/admin/ai', copy.admin.nav.ai],
  ['/admin/hapus', copy.admin.nav.deletion],
  ['/admin/audit', copy.admin.nav.audit],
  ['/toko', copy.admin.nav.back],
];

export function AdminNav() {
  const path = usePathname();
  return (
    <nav aria-label="Menu admin">
      {LINKS.map(([href, label]) => (
        <a key={href} href={href} aria-current={path === href ? 'page' : undefined}>
          {label}
        </a>
      ))}
    </nav>
  );
}
