'use client';

import { useEffect, useRef, useState } from 'react';
import * as copy from '@/copy/id';
import { fill } from '@/copy/id';
import { AGE_RANGES, type AgeRange } from '@/domain/questionnaire';
import { canStartConsultation, resolveConsentChoice, type ConsentState } from '@/domain/consent';
import { prefersReducedMotion, useParallax, useTilt } from '@/lib/effects';
import { Illustration } from '../Illustration';

/** Moves focus to the screen heading when a screen opens (screen reader and keyboard users). */
export function useFocusHeading<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  return ref;
}

export function Welcome({ onStart }: { onStart: () => void }) {
  const h = useFocusHeading<HTMLHeadingElement>();
  const hero = useParallax<HTMLElement>();
  return (
    <section className="hero page-enter" ref={hero} aria-labelledby="welcome-title">
      <div className="hero-shine" aria-hidden="true" />
      <div className="hero-drops" aria-hidden="true">
        {Array.from({ length: 9 }, (_, i) => (
          <i key={i} style={{ ['--i' as string]: i }} />
        ))}
      </div>
      <div className="hero-copy">
        <div className="eyebrow">{copy.welcome.eyebrow}</div>
        <h1 id="welcome-title" ref={h} tabIndex={-1}>
          <span className="hero-line">
            {copy.welcome.titleTop} <span className="hero-gradient">{copy.welcome.titleBottom}</span>
          </span>
        </h1>
        <p className="hero-lead">{copy.welcome.lead}</p>
        <div>
          <button className="btn btn-light btn-xl btn-shine" onClick={onStart} data-testid="start">
            {copy.welcome.start}
            <span aria-hidden="true" className="btn-arrow">
              →
            </span>
          </button>
        </div>
        <p className="hero-note">{copy.welcome.note}</p>
      </div>
      <div className="hero-products" aria-hidden="true">
        <div className="hero-glow" />
        <img className="hp hp-1" src="/assets/product-serum.png" alt="" />
        <img className="hp hp-2" src="/assets/product-gel.png" alt="" />
        <img className="hp hp-3" src="/assets/product-thermal.png" alt="" />
      </div>
    </section>
  );
}

const CONSENT_ICONS: Record<string, string> = {
  purpose: 'M9 12l2 2 4-4M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  data: 'M4 6h16M4 12h16M4 18h10',
  photo: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  retention: 'M12 7v5l3 3M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  controller: 'M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6',
  rights: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
};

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
  const ready = canStartConsultation(ticked);
  return (
    <section className="consent fit page-enter" aria-labelledby="consent-title">
      <header className="consent-head">
        <div className="consent-shield" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
            <path d="M9 12l2 2 4-4" />
          </svg>
        </div>
        <div>
          <div className="eyebrow">{c.eyebrow}</div>
          <h1 id="consent-title" ref={h} tabIndex={-1}>
            {c.title}
          </h1>
          <p>{c.intro}</p>
        </div>
      </header>
      <ul className="consent-items">
        {c.items.map((i) => (
          <li key={i.key}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={CONSENT_ICONS[i.key]} />
            </svg>
            <div>
              <strong>{i.title}</strong>
              <span>{fill(i.text, { contact, months: retentionMonths })}</span>
            </div>
          </li>
        ))}
      </ul>
      <div className="consent-checks">
        <label className={`check ${ticked.a ? 'on' : ''}`}>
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
        <label className={`check ${ticked.b ? 'on' : ''}`}>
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
      </div>
      <footer className="consent-foot">
        <a href="/privasi" target="_blank" rel="noopener" className="link">
          {c.privacyLink}
        </a>
        {!ready && (
          <span className="consent-need" id="need-both">
            {c.needBoth}
          </span>
        )}
        <div className="row">
          <button
            className="btn btn-ghost"
            onClick={() => onDone(resolveConsentChoice('decline', ticked))}
            data-testid="consent-decline"
          >
            {c.decline}
          </button>
          <button
            className="btn btn-primary btn-shine"
            disabled={!ready}
            aria-describedby={!ready ? 'need-both' : undefined}
            onClick={() => onDone(resolveConsentChoice('agree', ticked))}
            data-testid="consent-agree"
          >
            {c.agree}
          </button>
        </div>
      </footer>
    </section>
  );
}

export function EndScreen({
  title,
  body,
  onBack,
  label,
  icon = 'check',
  secondary,
}: {
  title: string;
  body: string;
  onBack: () => void;
  label?: string;
  icon?: 'check' | 'info';
  secondary?: { label: string; onClick: () => void };
}) {
  const h = useFocusHeading<HTMLHeadingElement>();
  return (
    <section className="card end-card page-enter" aria-labelledby="end-title">
      <div className={`end-icon end-icon-${icon}`} aria-hidden="true">
        <svg viewBox="0 0 24 24">
          {icon === 'check' ? (
            <path pathLength={1} d="M20 6L9 17l-5-5" />
          ) : (
            <>
              <circle pathLength={1} cx="12" cy="12" r="9" />
              <path pathLength={1} d="M12 8v5" />
              <path pathLength={1} d="M12 16.5v.5" />
            </>
          )}
        </svg>
      </div>
      <h1 id="end-title" className="title-lg" ref={h} tabIndex={-1}>
        {title}
      </h1>
      {body && <p className="lead">{body}</p>}
      <div className="end-actions">
        {secondary && (
          <button className="btn btn-ghost" onClick={secondary.onClick} data-testid="end-secondary">
            {secondary.label}
          </button>
        )}
        <button className="btn btn-primary btn-shine" onClick={onBack} data-testid="back-to-start">
          {label ?? copy.consent.backToStart}
        </button>
      </div>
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
    <section className="card page-enter" aria-labelledby="age-title">
      <div className="eyebrow">{copy.age.eyebrow}</div>
      <h1 id="age-title" className="title-lg" ref={h} tabIndex={-1}>
        {copy.age.title}
      </h1>
      <p className="muted">{copy.age.subtitle}</p>
      <div className="choices" role="group" aria-labelledby="age-title">
        {AGE_RANGES.map((a, i) => (
          <button
            key={a}
            className="answer"
            style={{ ['--d' as string]: i }}
            onClick={() => onPick(a)}
            data-testid={`age-${a}`}
          >
            <span className="radio" aria-hidden="true" />
            {copy.age.ranges[a]}
          </button>
        ))}
        <button
          className="answer answer-muted"
          style={{ ['--d' as string]: AGE_RANGES.length }}
          onClick={onMinor}
          data-testid="age-under18"
        >
          <span className="radio" aria-hidden="true" />
          {copy.age.under18}
        </button>
      </div>
      <div className="row" style={{ marginTop: 18 }}>
        <button className="btn btn-ghost" onClick={onBack}>
          ← {copy.quiz.previous}
        </button>
      </div>
    </section>
  );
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
  const tilt = useTilt<HTMLDivElement>(10);
  useEffect(() => {
    h.current?.focus({ preventScroll: true });
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [index]);
  const pick = (i: number) => {
    setPicked(i);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => onAnswer(index, i), prefersReducedMotion() ? 250 : 480);
  };
  const total = copy.questions.length;
  return (
    <section className="quiz page-enter" aria-labelledby="q-title">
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
      <div className="card quiz-card">
        <div className="question">
          <div className="illus-wrap tilt" ref={tilt}>
            <Illustration name={q.illustration} label={q.alt} className="illus" />
          </div>
          <div>
            <div className="counter">{fill(copy.quiz.counter, { n: index + 1, total })}</div>
            <h1 id="q-title" ref={h} tabIndex={-1} className="q-text">
              {q.text}
            </h1>
          </div>
        </div>
        <div className="answers" role="group" aria-labelledby="q-title">
          {q.options.map((o, i) => (
            <button
              key={i}
              className="answer"
              style={{ ['--d' as string]: i }}
              aria-pressed={picked === i}
              onClick={() => pick(i)}
              data-testid={`opt-${i}`}
            >
              <span className="radio" aria-hidden="true" />
              {o}
            </button>
          ))}
        </div>
        <div className="navrow">
          <button className="btn btn-secondary" onClick={onBack} data-testid="quiz-back">
            ← {copy.quiz.previous}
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
    <section className="card page-enter" aria-labelledby="safety-title">
      <h1 id="safety-title" className="title-md" ref={h} tabIndex={-1}>
        {copy.safety.text}
      </h1>
      <div className="answers">
        <button className="answer" onClick={() => onAnswer(false)}>
          <span className="radio" aria-hidden="true" />
          {copy.safety.no}
        </button>
        <button className="answer" onClick={() => onAnswer(true)}>
          <span className="radio" aria-hidden="true" />
          {copy.safety.yes}
        </button>
      </div>
      <button className="btn btn-secondary" style={{ marginTop: 18 }} onClick={onBack}>
        ← {copy.quiz.previous}
      </button>
    </section>
  );
}

export function Analyzing() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % copy.analyzing.messages.length), 1800);
    return () => clearInterval(t);
  }, []);
  return (
    <section className="card analyzing page-enter" aria-live="polite" aria-busy="true">
      <div className="scanner" aria-hidden="true">
        <svg viewBox="0 0 120 150">
          <ellipse cx="60" cy="72" rx="42" ry="54" />
          <path d="M40 66q6-4 12 0M68 66q6-4 12 0M60 74q-3 9 2 11M48 98q12 8 24 0" />
        </svg>
        <i className="scan-line" />
        <span className="scan-ring r1" />
        <span className="scan-ring r2" />
      </div>
      <h1 className="title-md">{copy.analyzing.title}</h1>
      <p className="muted analyzing-msg" key={i}>
        {copy.analyzing.messages[i]}
      </p>
      <div className="dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
    </section>
  );
}
