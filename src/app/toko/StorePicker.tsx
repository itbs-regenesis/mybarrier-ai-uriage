'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import * as copy from '@/copy/id';
import { fill } from '@/copy/id';
import { api } from '@/lib/api';

type Store = { id: string; name: string; city: string };

export function StorePicker({
  stores,
  currentStoreId,
  displayName,
}: {
  stores: Store[];
  currentStoreId: string | null;
  displayName: string;
}) {
  const [selected, setSelected] = useState<string | null>(currentStoreId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  // The store is remembered per device and preselected next time.
  useEffect(() => {
    if (currentStoreId) return;
    const remembered = localStorage.getItem('sb.store');
    // localStorage exists only in the browser, so the remembered store is applied after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (remembered && stores.some((s) => s.id === remembered)) setSelected(remembered);
  }, [currentStoreId, stores]);

  const start = async () => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      if (selected !== currentStoreId) await api('/api/me/store', { body: { storeId: selected } });
      localStorage.setItem('sb.store', selected);
      router.push('/konsultasi');
    } catch {
      setError(copy.errors.INTERNAL!);
      setBusy(false);
    }
  };

  return (
    <section className="card fade-in" aria-labelledby="store-title">
      <div className="eyebrow">{fill(copy.auth.signedInAs, { name: displayName })}</div>
      <h1 id="store-title" className="title-lg">
        {copy.auth.storeTitle}
      </h1>
      <p className="muted">{copy.auth.storeSubtitle}</p>
      {stores.length === 0 ? (
        <p className="notice">{copy.auth.noStores}</p>
      ) : (
        <div className="choices" role="group" aria-labelledby="store-title">
          {stores.map((s) => (
            <button
              key={s.id}
              className="answer"
              aria-pressed={selected === s.id}
              onClick={() => setSelected(s.id)}
              data-testid="store-option"
            >
              <span className="radio" aria-hidden="true" />
              <span>
                {s.name}
                {s.city && (
                  <span className="small muted" style={{ display: 'block', fontWeight: 400 }}>
                    {s.city}
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
      )}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <button
        className="btn btn-primary"
        style={{ marginTop: 18, width: '100%' }}
        disabled={!selected || busy}
        onClick={start}
        data-testid="start-consultation"
      >
        {copy.auth.startConsultation}
      </button>
    </section>
  );
}
