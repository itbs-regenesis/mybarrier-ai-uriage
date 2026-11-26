import { redirect } from 'next/navigation';
import { currentUser } from '@/server/auth/current';
import { env } from '@/server/env';
import { AppShell } from '@/components/AppShell';
import { AdminNav } from '@/components/admin/AdminNav';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect('/masuk');
  if (user.role !== 'admin') redirect('/toko');
  return (
    <AppShell
      user={{ displayName: user.displayName, role: user.role }}
      storeName={user.storeName}
      showDraftBanner={!env().CONSENT_APPROVED}
    >
      <div className="shell admin">
        <AdminNav />
        <div className="stack">{children}</div>
      </div>
    </AppShell>
  );
}
