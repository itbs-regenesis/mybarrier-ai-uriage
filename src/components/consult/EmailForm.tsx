'use client';

import { useState } from 'react';
import * as copy from '@/copy/id';
import { api, ApiClientError } from '@/lib/api';
import { useFocusHeading } from './screens';

type Phase = 'form' | 'preparing' | 'sending' | 'sent';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * "Kirim Analisis ke Email": builds the PDF of the analysis in the browser, then sends it with the
 * address to the server, which forwards it through the configured email provider. Neither the address
 * nor the PDF is stored (D071).
 */
export function EmailForm({
  consultationId,
  makePdf,
  onBack,
}: {
  consultationId: string;
  makePdf: () => Promise<Blob>;
  onBack: () => void;
}) {
  const [email, setEmail] = useState('');
  const [agree, setAgree] = useState(false);
  const [phase, setPhase] = useState<Phase>('form');
  const [error, setError] = useState<string | null>(null);
  const h = useFocusHeading<HTMLHeadingElement>();
  const valid = EMAIL_RE.test(email.trim());

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) {
      setError(copy.emailPage.invalid);
      return;
    }
    if (!navigator.onLine) {
      setError(copy.emailPage.offline);
      return;
    }
    setError(null);
    try {
      setPhase('preparing');
      const pdf = await makePdf();
      setPhase('sending');
      const form = new FormData();
      form.set('email', email.trim());
      form.set('consent', 'true');
      form.set('pdf', pdf, copy.emailMessage.filename);
      await api(`/api/consultations/${consultationId}/email`, { form });
      setPhase('sent');
    } catch (err) {
      const code = err instanceof ApiClientError ? err.code : 'INTERNAL';
      setError(
        code === 'EMAIL_LIMIT'
          ? copy.emailPage.limit
          : code === 'VALIDATION'
            ? copy.emailPage.invalid
            : copy.emailPage.failed,
      );
      setPhase('form');
    }
  };

  if (phase === 'sent') {
    return (
      <section className="card email-card end-card page-enter" aria-live="polite">
        <div className="end-icon sent" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M22 2L11 13M22 2l-7 20-4-9-9-4z" />
          </svg>
        </div>
        <h1 className="title-lg" ref={h} tabIndex={-1} data-testid="email-sent">
          {copy.emailPage.sentTitle}
        </h1>
        <p className="lead">{copy.emailPage.sentBody}</p>
        <button className="btn btn-primary btn-shine" onClick={onBack}>
          ← {copy.emailPage.back}
        </button>
      </section>
    );
  }

  const busy = phase === 'preparing' || phase === 'sending';
  return (
    <form
      className="card email-card page-enter"
      onSubmit={send}
      aria-labelledby="em-title"
      data-testid="email-form"
      noValidate
    >
      <div className="email-art" aria-hidden="true">
        <span className="env" />
        <span className="paper" />
      </div>
      <div className="eyebrow">{copy.emailPage.eyebrow}</div>
      <h1 id="em-title" className="title-lg" ref={h} tabIndex={-1}>
        {copy.emailPage.title}
      </h1>
      <p className="muted">{copy.emailPage.subtitle}</p>
      <div className="field" style={{ marginTop: 16 }}>
        <label htmlFor="em-input">{copy.emailPage.label}</label>
        <input
          id="em-input"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder={copy.emailPage.placeholder}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={email.length > 0 && !valid}
          data-testid="email-input"
          disabled={busy}
        />
      </div>
      <label className={`check ${agree ? 'on' : ''}`} style={{ marginTop: 14 }}>
        <input
          type="checkbox"
          checked={agree}
          onChange={(e) => setAgree(e.target.checked)}
          data-testid="email-consent"
          disabled={busy}
        />
        <span>{copy.emailPage.consent}</span>
      </label>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={onBack} disabled={busy}>
          ← {copy.emailPage.back}
        </button>
        <button
          type="submit"
          className="btn btn-primary btn-lg btn-shine"
          disabled={!agree || !email || busy}
          data-testid="email-send"
        >
          {phase === 'preparing'
            ? copy.emailPage.preparing
            : phase === 'sending'
              ? copy.emailPage.sending
              : copy.emailPage.send}
        </button>
      </div>
    </form>
  );
}
