import { redirect } from 'next/navigation';
import { and, eq } from 'drizzle-orm';
import { consent } from '@/copy/id';
import { currentUser } from '@/server/auth/current';
import { db } from '@/server/db/client';
import { consentVersions } from '@/server/db/schema';
import { publicConfig } from '@/server/env';
import { listProducts } from '@/server/services/catalog';
import { aiAvailability } from '@/server/services/photo';
import { AppShell } from '@/components/AppShell';
import { ConsultationApp } from '@/components/consult/ConsultationApp';

/** The customer-facing consultation. No draft banner here: it is shown to DAs and admins only. */
export default async function ConsultationPage() {
  const user = await currentUser();
  if (!user) redirect('/masuk');
  if (!user.storeId || !user.storeName) redirect('/toko');
  const [version] = await db()
    .select({ id: consentVersions.id })
    .from(consentVersions)
    .where(and(eq(consentVersions.version, consent.version), eq(consentVersions.language, 'id')))
    .limit(1);
  if (!version) throw new Error(`Consent version ${consent.version} is not seeded: run npm run db:seed`);
  const products = (await listProducts(true)).map((p) => ({
    key: p.key,
    name: p.name,
    description: p.description,
    image: p.image,
  }));
  const ai = await aiAvailability();
  const cfg = publicConfig();
  return (
    <AppShell user={{ displayName: user.displayName, role: user.role }} storeName={user.storeName}>
      <ConsultationApp
        config={cfg}
        products={products}
        consentVersionId={version.id}
        storeName={user.storeName}
        daName={user.displayName}
        aiAvailable={ai.available}
      />
    </AppShell>
  );
}
