import { privacyNotice, fill } from '@/copy/id';
import { env } from '@/server/env';
import { AppShell } from '@/components/AppShell';

/** Public privacy notice, linked from the consent screen. */
export default function PrivacyPage() {
  const e = env();
  const values = { contact: e.PRIVACY_CONTACT, months: e.RETENTION_MONTHS };
  return (
    <AppShell>
      <article className="shell narrow card">
        <h1 className="title-lg">{privacyNotice.title}</h1>
        {!e.CONSENT_APPROVED && <p className="notice">{privacyNotice.status}</p>}
        {privacyNotice.sections.map((s) => (
          <section key={s.h} style={{ marginTop: 18 }}>
            <h2 className="title-md" style={{ fontSize: 20 }}>
              {s.h}
            </h2>
            <p>{fill(s.p, values)}</p>
          </section>
        ))}
      </article>
    </AppShell>
  );
}
