'use client';

import { useState } from 'react';
import * as copy from '@/copy/id';
import type { OutcomeBody } from '@/domain/api';
import { useFocusHeading } from './screens';

const fmt = new Intl.NumberFormat('id-ID');

/** "Catat Hasil Konsultasi" (prompt 11.3). Store and DA come from the session and are shown read-only. */
export function OutcomeForm({
  storeName,
  daName,
  rewardOptions,
  onSubmit,
  onBack,
}: {
  storeName: string;
  daName: string;
  rewardOptions: string[];
  onSubmit: (o: OutcomeBody) => Promise<void>;
  onBack: () => void;
}) {
  const [purchase, setPurchase] = useState(false);
  const [sku, setSku] = useState(0);
  const [basket, setBasket] = useState('');
  const [reward, setReward] = useState(rewardOptions[0] ?? 'NONE');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const h = useFocusHeading<HTMLHeadingElement>();
  const basketNum = Number(basket.replace(/\D/g, '') || '0');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        purchase,
        skuCount: purchase ? sku : 0,
        basketIdr: purchase ? Math.min(basketNum, 100_000_000) : 0,
        reward,
        notes: notes.trim().slice(0, 500),
      });
    } catch {
      setError(copy.errors.INTERNAL!);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="card fade-in" onSubmit={submit} aria-labelledby="oc-title" data-testid="outcome-form">
      <div className="eyebrow">Dermo Advisor</div>
      <h1 id="oc-title" className="title-lg" ref={h} tabIndex={-1}>
        {copy.outcome.title}
      </h1>
      <div className="form-grid">
        <div className="field">
          <span className="label">{copy.outcome.store}</span>
          <div className="card-soft">{storeName}</div>
        </div>
        <div className="field">
          <span className="label">{copy.outcome.da}</span>
          <div className="card-soft">{daName}</div>
        </div>
        <div className="field">
          <span className="label" id="purchase-l">
            {copy.outcome.purchase}
          </span>
          <div className="segmented" role="group" aria-labelledby="purchase-l">
            <button
              type="button"
              aria-pressed={purchase}
              onClick={() => setPurchase(true)}
              data-testid="purchase-yes"
            >
              {copy.outcome.yes}
            </button>
            <button
              type="button"
              aria-pressed={!purchase}
              onClick={() => setPurchase(false)}
              data-testid="purchase-no"
            >
              {copy.outcome.no}
            </button>
          </div>
        </div>
        <div className="field">
          <span className="label" id="sku-l">
            {copy.outcome.skuCount}
          </span>
          <div className="segmented" role="group" aria-labelledby="sku-l">
            {[0, 1, 2, 3, 4].map((n) => (
              <button
                type="button"
                key={n}
                aria-pressed={sku === n}
                disabled={!purchase}
                onClick={() => setSku(n)}
                data-testid={`sku-${n}`}
              >
                {n}
              </button>
            ))}
            <button
              type="button"
              aria-label="Kurangi"
              disabled={!purchase || sku <= 0}
              onClick={() => setSku(Math.max(0, sku - 1))}
            >
              −
            </button>
            <span
              aria-live="polite"
              style={{ alignSelf: 'center', minWidth: 28, textAlign: 'center', fontWeight: 700 }}
            >
              {sku}
            </span>
            <button
              type="button"
              aria-label="Tambah"
              disabled={!purchase || sku >= 50}
              onClick={() => setSku(Math.min(50, sku + 1))}
            >
              +
            </button>
          </div>
        </div>
        <div className="field">
          <label htmlFor="basket">{copy.outcome.basket}</label>
          <input
            id="basket"
            inputMode="numeric"
            autoComplete="off"
            disabled={!purchase}
            value={basket ? `Rp ${fmt.format(basketNum)}` : ''}
            placeholder="Rp 0"
            onChange={(e) => setBasket(e.target.value.replace(/\D/g, '').slice(0, 9))}
            data-testid="basket"
          />
        </div>
        <div className="field">
          <label htmlFor="reward">{copy.outcome.reward}</label>
          <select id="reward" value={reward} onChange={(e) => setReward(e.target.value)} data-testid="reward">
            {rewardOptions.map((r) => (
              <option key={r} value={r}>
                {copy.outcome.rewards[r] ?? r}
              </option>
            ))}
          </select>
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
      {!purchase && <p className="small muted">{copy.outcome.noPurchaseRule}</p>}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn btn-primary" type="submit" disabled={saving} data-testid="outcome-save">
          {saving ? copy.outcome.saving : copy.outcome.save}
        </button>
        <button className="btn btn-secondary" type="button" onClick={onBack}>
          {copy.outcome.back}
        </button>
      </div>
    </form>
  );
}
