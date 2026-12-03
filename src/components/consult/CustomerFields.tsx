'use client';

import { useState } from 'react';
import * as copy from '@/copy/id';
import { fill } from '@/copy/id';
import { api, ApiClientError } from '@/lib/api';
import {
  EMAIL_MAX,
  hasContact,
  isEmail,
  NAME_MAX,
  normalizePhone,
  PHONE_MAX,
  type CustomerDraft,
} from '@/domain/contact';

type Phase = 'idle' | 'preparing' | 'sending';

/**
 * Optional customer data and "Kirim Analisis ke Email" on the outcome page (D115). Every field may stay
 * empty. As soon as one is filled the contact consent is required. The send button needs a valid email
 * address and that consent; the PDF is built in the browser from the result kept off screen.
 */
export function CustomerFields({
  consultationId,
  value,
  onChange,
  makePdf,
  onBusy,
}: {
  consultationId: string;
  value: CustomerDraft;
  onChange: (c: CustomerDraft) => void;
  makePdf: () => Promise<Blob>;
  /** True while the report is prepared or sent: the page must not be left. */
  onBusy: (busy: boolean) => void;
}) {
  const t = copy.customer;
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const busy = phase !== 'idle';
  const email = value.email.trim();
  const emailOk = isEmail(email);
  const phoneOk = normalizePhone(value.phone) !== null;
  const filled = hasContact(value);
  const ready = emailOk && phoneOk && value.consent && !busy;
  const sent = value.sentTo !== '' && value.sentTo === email;
  const set = (p: Partial<CustomerDraft>) => {
    setError(null);
    onChange({ ...value, ...p });
  };

  const send = async () => {
    if (!ready) return;
    if (!navigator.onLine) {
      setError(t.offline);
      return;
    }
    setError(null);
    onBusy(true);
    try {
      setPhase('preparing');
      const pdf = await makePdf();
      setPhase('sending');
      const form = new FormData();
      form.set('email', email);
      form.set('consent', 'true');
      form.set('name', value.name);
      form.set('phone', value.phone);
      form.set('marketing', String(value.marketing));
      form.set('pdf', pdf, copy.emailMessage.filename);
      await api(`/api/consultations/${consultationId}/email`, { form });
      onChange({ ...value, sentTo: email });
    } catch (err) {
      const code = err instanceof ApiClientError ? err.code : 'INTERNAL';
      setError(code === 'EMAIL_LIMIT' ? t.limit : code === 'VALIDATION' ? t.invalid : t.failed);
    } finally {
      setPhase('idle');
      onBusy(false);
    }
  };

  /** Enter in a customer field must not save the outcome; in the email field it sends the report. */
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (e.currentTarget.type === 'email') void send();
  };

  // A shared tablet: the browser must not suggest the previous customer's data.
  const common = { autoComplete: 'off', onKeyDown, disabled: busy } as const;

  return (
    <fieldset className="customer-block" data-testid="customer-block">
      <legend>
        {t.title} <span className="opt-tag">{t.optional}</span>
      </legend>
      <p className="small muted">{t.intro}</p>
      <div className="form-grid">
        <div className="field full">
          <label htmlFor="cu-name">{t.name}</label>
          <input
            id="cu-name"
            type="text"
            maxLength={NAME_MAX}
            value={value.name}
            onChange={(e) => set({ name: e.target.value })}
            data-testid="customer-name"
            {...common}
          />
        </div>
        <div className="field">
          <label htmlFor="cu-phone">{t.phone}</label>
          <input
            id="cu-phone"
            type="tel"
            inputMode="tel"
            maxLength={PHONE_MAX}
            placeholder={t.phonePlaceholder}
            value={value.phone}
            onChange={(e) => set({ phone: e.target.value })}
            aria-invalid={!phoneOk}
            data-testid="customer-phone"
            {...common}
          />
          {!phoneOk && <small className="error-text">{t.phoneInvalid}</small>}
        </div>
        <div className="field">
          <label htmlFor="cu-email">{t.email}</label>
          <input
            id="cu-email"
            type="email"
            inputMode="email"
            autoCapitalize="none"
            maxLength={EMAIL_MAX}
            placeholder={t.emailPlaceholder}
            value={value.email}
            onChange={(e) => set({ email: e.target.value })}
            aria-invalid={email.length > 0 && !emailOk}
            data-testid="customer-email"
            {...common}
          />
        </div>
      </div>

      {filled && (
        <div className="customer-consent">
          <label className={`check ${value.consent ? 'on' : ''}`}>
            <input
              type="checkbox"
              checked={value.consent}
              onChange={(e) => set({ consent: e.target.checked })}
              disabled={busy}
              data-testid="customer-consent"
            />
            <span>{copy.consent.contactText}</span>
          </label>
          <label className={`check ${value.marketing ? 'on' : ''}`}>
            <input
              type="checkbox"
              checked={value.marketing}
              onChange={(e) => set({ marketing: e.target.checked })}
              disabled={busy}
              data-testid="customer-marketing"
            />
            <span>{copy.consent.marketingText}</span>
          </label>
        </div>
      )}

      <div className="send-row">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => void send()}
          disabled={!ready}
          aria-describedby="cu-send-hint"
          data-testid="email-send"
        >
          ✉{' '}
          {phase === 'preparing'
            ? t.preparing
            : phase === 'sending'
              ? t.sending
              : sent
                ? t.sendAgain
                : t.send}
        </button>
        <span className="small muted" id="cu-send-hint">
          {!emailOk ? t.needEmail : !value.consent ? t.needConsent : ''}
        </span>
      </div>
      {sent && !busy && (
        <p className="send-ok" role="status" data-testid="email-sent">
          {fill(t.sent, { email })}
        </p>
      )}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}
