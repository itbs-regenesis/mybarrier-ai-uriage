'use client';

import { useEffect, useRef, useState } from 'react';
import * as copy from '@/copy/id';
import { fill } from '@/copy/id';
import { AGE_RANGES, type AgeRange } from '@/domain/questionnaire';
import {
  primaryButtonEnabled,
  resolveConsentChoice,
  type ConsentChoice,
  type ConsentState,
} from '@/domain/consent';
import { Illustration } from '../Illustration';

/** Moves focus to the screen heading when a screen opens (screen reader and keyboard users). */
export function useFocusHeading<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return ref;
}

export function Welcome({
  onStart,
  tone,
  setTone,
}: {
  onStart: () => void;
  tone: number;
  setTone: (n: number) => void;
}) {
  const h = useFocusHeading<HTMLHeadingElement>();
  return (
    <section className="hero fade-in" aria-labelledby="welcome-title">
      <div className="hero-copy">
        <div className="eyebrow">{copy.welcome.eyebrow}</div>
        <h1 id="welcome-title" ref={h} tabIndex={-1}>
          Skin Barrier
          <br />
          Check
        </h1>
        <p>{copy.welcome.lead}</p>
        <p className="small" style={{ fontSize: 15 }}>
          {copy.welcome.duration}
        </p>
        <div>
          <button className="btn btn-light" onClick={onStart} data-testid="start">
            {copy.welcome.start}
          </button>
        </div>
        <div className="row" aria-label="Pilihan warna kulit ilustrasi" role="group">
          {[1, 2, 3].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={tone === n}
              aria-label={`Warna kulit ilustrasi ${n}`}
              onClick={() => setTone(n)}
              style={{
                width: 48,
                height: 48,
                borderRadius: '50%',
                border: tone === n ? '3px solid #fff' : '2px solid rgba(255,255,255,.4)',
                background: `var(--skin-${n})`,
              }}
            />
          ))}
        </div>
        <p className="note">{copy.welcome.note}</p>
      </div>
      <div className="hero-products" aria-hidden="true">
        <img src="/assets/product-serum.png" alt="" />
        <img src="/assets/product-gel.png" alt="" />
        <img src="/assets/product-thermal.png" alt="" />
      </div>
    </section>
  );
}

export function Consent({
  contact,
  retentionMonths,
  onDone,
}: {
  contact: string;
  retentionMonths: number;
  onDone: (state: ConsentState | null) => void;
}) {
  const [ticked, setTicked] = useState<ConsentState>({ a: false, b: false });
  const h = useFocusHeading<HTMLHeadingElement>();
  const c = copy.consent;
  const choose = (choice: ConsentChoice) => onDone(resolveConsentChoice(choice, ticked));
  return (
    <section className="card fade-in" aria-labelledby="consent-title">
      <div className="eyebrow">Langkah 1 · Privasi</div>
      <h1 id="consent-title" className="title-lg" ref={h} tabIndex={-1}>
        {c.title}
      </h1>
      <p className="lead">{c.intro}</p>
      <div className="consent-grid">
        <div className="card-soft">
          <h3>{c.purposeTitle}</h3>
          <p>{c.purpose}</p>
        </div>
        <div className="card-soft">
          <h3>{c.notCollectedTitle}</h3>
          <p>{c.notCollected}</p>
        </div>
        <div className="card-soft">
          <h3>{c.controllerTitle}</h3>
          <p>{fill(c.controller, { contact })}</p>
        </div>
        <div className="card-soft">
          <h3>{c.retentionTitle}</h3>
          <p>{fill(c.retention, { months: retentionMonths })}</p>
        </div>
        <div className="card-soft" style={{ gridColumn: '1 / -1' }}>
          <h3>{c.rightsTitle}</h3>
          <p>{c.rights}</p>
        </div>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={ticked.a}
          onChange={(e) => setTicked({ ...ticked, a: e.target.checked })}
          data-testid="consent-a"
        />
        <span>
          <strong>{c.aLabel}</strong>
          {c.aText}
        </span>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={ticked.b}
          onChange={(e) => setTicked({ ...ticked, b: e.target.checked })}
          data-testid="consent-b"
        />
        <span>
          <strong>{c.bLabel}</strong>
          {c.bText}
        </span>
      </label>
      <p className="small" style={{ marginTop: 12 }}>
        <a href="/privasi" target="_blank" rel="noopener">
          {c.privacyLink}
        </a>
      </p>
      {!ticked.a && (
        <p className="small muted" id="need-a">
          {c.needA}
        </p>
      )}
      <div className="row" style={{ marginTop: 16 }}>
        <button
          className="btn btn-primary"
          disabled={!primaryButtonEnabled(ticked)}
          aria-describedby={!ticked.a ? 'need-a' : undefined}
          onClick={() => choose('agree')}
          data-testid="consent-agree"
        >
          {c.agree}
        </button>
        <button
          className="btn btn-secondary"
          disabled={!ticked.a}
          onClick={() => choose('agree_without_photo')}
          data-testid="consent-no-photo"
        >
          {c.agreeWithoutPhoto}
        </button>
        <button className="btn btn-ghost" onClick={() => choose('decline')} data-testid="consent-decline">
          {c.decline}
        </button>
      </div>
    </section>
  );
}

export function EndScreen({ title, body, onBack }: { title: string; body: string; onBack: () => void }) {
  const h = useFocusHeading<HTMLHeadingElement>();
  return (
    <section className="card fade-in" aria-labelledby="end-title" style={{ textAlign: 'center' }}>
      <h1 id="end-title" className="title-lg" ref={h} tabIndex={-1}>
        {title}
      </h1>
      <p className="lead">{body}</p>
      <button className="btn btn-primary" onClick={onBack} data-testid="back-to-start">
        {copy.consent.backToStart}
      </button>
    </section>
  );
}

export function AgeStep({
  onPick,
  onMinor,
  onBack,
}: {
  onPick: (a: AgeRange) => void;
  onMinor: () => void;
  onBack: () => void;
}) {
  const h = useFocusHeading<HTMLHeadingElement>();
  return (
    <section className="card fade-in" aria-labelledby="age-title">
      <div className="eyebrow">Langkah 2 · Usia</div>
      <h1 id="age-title" className="title-lg" ref={h} tabIndex={-1}>
        {copy.age.title}
      </h1>
      <p className="muted">{copy.age.subtitle}</p>
      <div className="choices" role="group" aria-labelledby="age-title">
        <button className="answer" onClick={onMinor} data-testid="age-under18">
          {copy.age.under18}
        </button>
        {AGE_RANGES.map((a) => (
          <button key={a} className="answer" onClick={() => onPick(a)} data-testid={`age-${a}`}>
            {copy.age.ranges[a]}
          </button>
        ))}
      </div>
      <div className="row" style={{ marginTop: 18 }}>
        <button className="btn btn-ghost" onClick={onBack}>
          {copy.quiz.previous}
        </button>
      </div>
    </section>
  );
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function Quiz({
  index,
  answers,
  onAnswer,
  onBack,
}: {
  index: number;
  answers: readonly number[];
  onAnswer: (index: number, option: number) => void;
  onBack: () => void;
}) {
  const q = copy.questions[index]!;
  const [picked, setPicked] = useState<number | undefined>(answers[index]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const h = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    h.current?.focus();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [index, answers]);
  const pick = (i: number) => {
    setPicked(i);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => onAnswer(index, i), prefersReducedMotion() ? 250 : 450);
  };
  const total = copy.questions.length;
  return (
    <section className="fade-in" key={index} aria-labelledby="q-title">
      <div
        className="progress"
        role="progressbar"
        aria-label={copy.quiz.progressLabel}
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={index + 1}
      >
        {copy.questions.map((_, i) => (
          <span key={i} className={i < index ? 'done' : i === index ? 'current' : ''} />
        ))}
      </div>
      <div className="card">
        <div className="question">
          <Illustration name={q.illustration} label={q.alt} className="illus float" />
          <div>
            <div className="eyebrow">{fill(copy.quiz.counter, { n: index + 1, total })}</div>
            <h1
              id="q-title"
              ref={h}
              tabIndex={-1}
              style={{ fontSize: 'clamp(22px, 3vw, 32px)', marginTop: 6 }}
            >
              {q.text}
            </h1>
          </div>
        </div>
        <div className="answers" role="group" aria-labelledby="q-title">
          {q.options.map((o, i) => (
            <button
              key={i}
              className="answer"
              aria-pressed={picked === i}
              onClick={() => pick(i)}
              data-testid={`opt-${i}`}
            >
              <span className="radio" aria-hidden="true" />
              {o}
            </button>
          ))}
        </div>
        <div className="row" style={{ marginTop: 22 }}>
          <button className="btn btn-secondary" onClick={onBack} data-testid="quiz-back">
            {copy.quiz.previous}
          </button>
        </div>
      </div>
    </section>
  );
}

export function SafetyStep({
  onAnswer,
  onBack,
}: {
  onAnswer: (positive: boolean) => void;
  onBack: () => void;
}) {
  const h = useFocusHeading<HTMLHeadingElement>();
  return (
    <section className="card fade-in" aria-labelledby="safety-title">
      <h1 id="safety-title" className="title-md" ref={h} tabIndex={-1}>
        {copy.safety.text}
      </h1>
      <div className="answers">
        <button className="answer" onClick={() => onAnswer(false)}>
          {copy.safety.no}
        </button>
        <button className="answer" onClick={() => onAnswer(true)}>
          {copy.safety.yes}
        </button>
      </div>
      <button className="btn btn-secondary" style={{ marginTop: 18 }} onClick={onBack}>
        {copy.quiz.previous}
      </button>
    </section>
  );
}

export function PhotoChoice({
  available,
  reason,
  onPhoto,
  onSkip,
}: {
  available: boolean;
  reason: 'offline' | 'ai' | null;
  onPhoto: () => void;
  onSkip: () => void;
}) {
  const h = useFocusHeading<HTMLHeadingElement>();
  return (
    <section className="card fade-in" aria-labelledby="pc-title">
      <div className="eyebrow">Foto opsional</div>
      <h1 id="pc-title" className="title-lg" ref={h} tabIndex={-1}>
        {copy.photo.choiceTitle}
      </h1>
      <p className="lead">{copy.photo.choiceBody}</p>
      {!available && (
        <p className="notice info" role="status">
          {reason === 'offline' ? copy.photo.unavailableOffline : copy.photo.unavailableAi}
        </p>
      )}
      <div className="row" style={{ marginTop: 18 }}>
        {available && (
          <button className="btn btn-primary" onClick={onPhoto} data-testid="photo-add">
            {copy.photo.addPhoto}
          </button>
        )}
        <button
          className={available ? 'btn btn-secondary' : 'btn btn-primary'}
          onClick={onSkip}
          data-testid="photo-skip"
        >
          {copy.photo.skipPhoto}
        </button>
      </div>
    </section>
  );
}

export function PhotoConsent({ onAgree, onSkip }: { onAgree: () => void; onSkip: () => void }) {
  const [ok, setOk] = useState(false);
  const h = useFocusHeading<HTMLHeadingElement>();
  return (
    <section className="card fade-in" aria-labelledby="pb-title">
      <h1 id="pb-title" className="title-md" ref={h} tabIndex={-1}>
        {copy.photo.consentBTitle}
      </h1>
      <label className="check">
        <input
          type="checkbox"
          checked={ok}
          onChange={(e) => setOk(e.target.checked)}
          data-testid="photo-consent-b"
        />
        <span>
          <strong>{copy.consent.bLabel}</strong>
          {copy.consent.bText}
        </span>
      </label>
      <div className="row" style={{ marginTop: 16 }}>
        <button
          className="btn btn-primary"
          disabled={!ok}
          onClick={onAgree}
          data-testid="photo-consent-agree"
        >
          {copy.photo.consentBConfirm}
        </button>
        <button className="btn btn-secondary" onClick={onSkip}>
          {copy.photo.skipPhoto}
        </button>
      </div>
    </section>
  );
}

export function Analyzing() {
  return (
    <section className="card fade-in" aria-live="polite" aria-busy="true" style={{ textAlign: 'center' }}>
      <div className="pulse" aria-hidden="true" />
      <h1 className="title-md">{copy.analyzing.title}</h1>
      <p className="muted">{copy.analyzing.body}</p>
    </section>
  );
}
