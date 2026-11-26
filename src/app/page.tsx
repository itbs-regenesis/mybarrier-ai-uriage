import { and, eq } from 'drizzle-orm';
import { consent } from '@/copy/id';
import { db } from '@/server/db/client';
import { consentVersions } from '@/server/db/schema';
import { publicConfig } from '@/server/env';
import { listProducts } from '@/server/services/catalog';
import { aiAvailability } from '@/server/services/photo';
import { AppShell } from '@/components/AppShell';
import { ConsultationApp } from '@/components/consult/ConsultationApp';

/** The analysis experience: open to everyone, no login (event edition, DECISIONS.md D067). */
export default async function HomePage() {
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
  return (
    <AppShell>
      <ConsultationApp
        config={publicConfig()}
        products={products}
        consentVersionId={version.id}
        aiAvailable={ai.available}
      />
    </AppShell>
  );
}
