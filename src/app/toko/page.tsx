import { redirect } from 'next/navigation';
import { currentUser } from '@/server/auth/current';
import { storesForUser } from '@/server/auth/sessions';
import { env } from '@/server/env';
import { AppShell } from '@/components/AppShell';
import { StorePicker } from './StorePicker';

/** DA home: choose the store (remembered per device), then start a consultation. */
export default async function StorePage() {
  const user = await currentUser();
  if (!user) redirect('/masuk');
  const stores = await storesForUser(user);
  return (
    <AppShell
      user={{ displayName: user.displayName, role: user.role }}
      storeName={user.storeName}
      showDraftBanner={!env().CONSENT_APPROVED}
    >
      <div className="shell narrow">
        <StorePicker stores={stores} currentStoreId={user.storeId} displayName={user.displayName} />
      </div>
    </AppShell>
  );
}
