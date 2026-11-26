import * as copy from '@/copy/id';
import { adminEnabled } from '@/server/auth/admin';
import { env } from '@/server/env';
import { isAdmin } from '@/server/auth/currentAdmin';
import { AppShell } from '@/components/AppShell';
import { AdminNav } from '@/components/admin/AdminNav';
import { AdminLogin } from '@/components/admin/AdminLogin';

/** Admin area behind the single ADMIN_PASSWORD (no user accounts, DECISIONS.md D068). */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!adminEnabled()) {
    return (
      <AppShell outbox={false}>
        <div className="shell narrow card">
          <h1 className="title-md">{copy.admin.title}</h1>
          <p>{copy.admin.disabled}</p>
        </div>
      </AppShell>
    );
  }
  if (!(await isAdmin())) {
    return (
      <AppShell outbox={false}>
        <div className="shell narrow">
          <AdminLogin />
        </div>
      </AppShell>
    );
  }
  return (
    <AppShell outbox={false}>
      {!env().CONSENT_APPROVED && (
        <p className="banner-draft shell" role="note">
          {copy.app.draftBanner}
        </p>
      )}
      <div className="shell admin">
        <AdminNav />
        <div className="stack">{children}</div>
      </div>
    </AppShell>
  );
}
