'use client';

import { useState } from 'react';
import * as copy from '@/copy/id';
import { ApiClientError } from '@/lib/api';
import type { OutcomeBody } from '@/domain/api';
import { DA_NAMES, GUARDIAN_STORES, type DaName, type GuardianStore } from '@/domain/event';
import { hasContact, isEmail, normalizePhone, type CustomerDraft } from '@/domain/contact';
import { CustomerFields } from './CustomerFields';
import { useFocusHeading } from './screens';

const fmt = new Intl.NumberFormat('id-ID');
const QUICK_SKU = [0, 1, 2, 3, 4, 5];

/**
 * "Catat Hasil Konsultasi" (prompt 11.3, event edition): optional customer data and the email of the
 * report (D115), then store and DA from the event lists and the purchase.
 */
export function OutcomeForm({
  consultationId,
  readCustomer,
  onCustomerChange,
  makePdf,
  rewardOptions,
  draft,
  onSubmit,
  onBack,
}: {
  consultationId: string;
  /** Kept by the caller, so the entries survive a look back at the result. */
  readCustomer: () => CustomerDraft;
  onCustomerChange: (c: CustomerDraft) => void;
  makePdf: () => Promise<Blob>;
  rewardOptions: string[];
  /** Shows the Legal DRAFT banner to the DA (never on customer screens). */
  draft: boolean;
  onSubmit: (o: OutcomeBody) => Promise<void>;
  onBack: () => void;
}) {
  const [customer, setCustomer] = useState<CustomerDraft>(readCustomer);
  const [sending, setSending] = useState(false);
  const updateCustomer = (c: CustomerDraft) => {
    setCustomer(c);
    onCustomerChange(c);
  };
  const [store, setStore] = useState<GuardianStore | ''>('');
  const [da, setDa] = useState<DaName | ''>('');
  const [purchase, setPurchase] = useState<boolean | null>(null);
  const [sku, setSku] = useState(0);
  const [basket, setBasket] = useState('');
  const [reward, setReward] = useState(rewardOptions[0] ?? 'NONE');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const h = useFocusHeading<HTMLHeadingElement>();
  const basketNum = Number(basket.replace(/\D/g, '') || '0');
  const bought = purchase === true;
  const complete = store !== '' && da !== '' && purchase !== null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!complete) {
      setError(copy.outcome.required);
      return;
    }
    const contact = hasContact(customer);
    if (contact) {
      const email = customer.email.trim();
      if ((email && !isEmail(email)) || normalizePhone(customer.phone) === null) {
        setError(copy.customer.invalid);
        return;
      }
      if (!customer.consent) {
        setError(copy.customer.consentRequired);
        return;
      }
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        storeName: store,
        daName: da,
        purchase: bought,
        skuCount: bought ? sku : 0,
        basketIdr: bought ? Math.min(basketNum, 100_000_000) : 0,
        reward,
        notes: notes.trim().slice(0, 500),
        ...(contact
          ? {
              lead: {
                name: customer.name,
                phone: customer.phone,
                email: customer.email.trim(),
                consent: true as const,
                marketing: customer.marketing,
              },
            }
          : {}),
      });
    } catch (e) {
      // Online only (D081): nothing is queued; the entries stay so the DA can retry.
      const network = !(e instanceof ApiClientError) || e.code === 'NETWORK' || !navigator.onLine;
      setError(network ? copy.errors.NETWORK! : copy.errors.INTERNAL!);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="card outcome page-enter"
      onSubmit={submit}
      aria-labelledby="oc-title"
      data-testid="outcome-form"
      noValidate
    >
      {draft && (
        <p className="banner-draft" role="note" data-testid="draft-banner">
          {copy.app.draftBanner}
        </p>
      )}
      <div className="eyebrow">{copy.outcome.eyebrow}</div>
      <h1 id="oc-title" className="title-lg" ref={h} tabIndex={-1}>
        {copy.outcome.title}
      </h1>
      <CustomerFields
        consultationId={consultationId}
        value={customer}
        onChange={updateCustomer}
        makePdf={makePdf}
        onBusy={setSending}
      />
      <div className="form-grid">
        <div className="field">
          <label htmlFor="oc-store">{copy.outcome.store}</label>
          <div className="select">
            <select
              id="oc-store"
              value={store}
              onChange={(e) => setStore(e.target.value as GuardianStore)}
              required
              data-testid="store"
            >
              <option value="" disabled>
                {copy.outcome.storePlaceholder}
              </option>
              {GUARDIAN_STORES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor="oc-da">{copy.outcome.da}</label>
          <div className="select">
            <select
              id="oc-da"
              value={da}
              onChange={(e) => setDa(e.target.value as DaName)}
              required
              data-testid="da"
            >
              <option value="" disabled>
                {copy.outcome.daPlaceholder}
              </option>
              {DA_NAMES.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="field full">
          <span className="label" id="purchase-l">
            {copy.outcome.purchase}
          </span>
          <div className="choice-pair" role="group" aria-labelledby="purchase-l">
            <button
              type="button"
              aria-pressed={purchase === true}
              onClick={() => setPurchase(true)}
              data-testid="purchase-yes"
            >
              <span aria-hidden="true">✓</span> {copy.outcome.yes}
            </button>
            <button
              type="button"
              aria-pressed={purchase === false}
              onClick={() => setPurchase(false)}
              data-testid="purchase-no"
            >
              <span aria-hidden="true">✕</span> {copy.outcome.no}
            </button>
          </div>
        </div>

        <div className={`field ${bought ? '' : 'is-disabled'}`}>
          <span className="label" id="sku-l">
            {copy.outcome.skuCount}
          </span>
          <div className="sku-box" role="group" aria-labelledby="sku-l">
            <div className="stepper">
              <button
                type="button"
                aria-label={copy.outcome.decrease}
                disabled={!bought || sku <= 0}
                onClick={() => setSku(Math.max(0, sku - 1))}
              >
                −
              </button>
              <output aria-live="polite" data-testid="sku-value">
                {bought ? sku : 0}
              </output>
              <button
                type="button"
                aria-label={copy.outcome.increase}
                disabled={!bought || sku >= 50}
                onClick={() => setSku(Math.min(50, sku + 1))}
              >
                +
              </button>
            </div>
            <div className="quick-chips">
              {QUICK_SKU.map((n) => (
                <button
                  type="button"
                  key={n}
                  aria-pressed={bought && sku === n}
                  disabled={!bought}
                  onClick={() => setSku(n)}
                  data-testid={`sku-${n}`}
                >
                  {n === 5 ? '5+' : n}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className={`field ${bought ? '' : 'is-disabled'}`}>
          <label htmlFor="basket">{copy.outcome.basket}</label>
          <div className="input-prefix">
            <span aria-hidden="true">Rp</span>
            <input
              id="basket"
              inputMode="numeric"
              autoComplete="off"
              disabled={!bought}
              value={basket ? fmt.format(basketNum) : ''}
              placeholder="0"
              onChange={(e) => setBasket(e.target.value.replace(/\D/g, '').slice(0, 9))}
              data-testid="basket"
            />
          </div>
        </div>

        <div className="field full">
          <span className="label" id="reward-l">
            {copy.outcome.reward}
          </span>
          <div className="quick-chips reward-chips" role="group" aria-labelledby="reward-l">
            {rewardOptions.map((r) => (
              <button
                type="button"
                key={r}
                aria-pressed={reward === r}
                onClick={() => setReward(r)}
                data-testid={`reward-${r}`}
              >
                {copy.outcome.rewards[r] ?? r}
              </button>
            ))}
          </div>
        </div>

        <div className="field full">
          <label htmlFor="notes">{copy.outcome.notes}</label>
          <textarea
            id="notes"
            rows={2}
            maxLength={500}
            value={notes}
            placeholder={copy.outcome.notesPlaceholder}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
      </div>
      {purchase === false && <p className="small muted">{copy.outcome.noPurchaseRule}</p>}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button className="btn btn-ghost" type="button" onClick={onBack} disabled={sending}>
          ← {copy.outcome.back}
        </button>
        <button
          className="btn btn-primary btn-lg btn-shine"
          type="submit"
          disabled={saving || sending}
          data-testid="outcome-save"
        >
          {saving ? copy.outcome.saving : copy.outcome.save}
        </button>
      </div>
    </form>
  );
}
