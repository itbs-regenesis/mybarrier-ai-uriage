'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import * as copy from '@/copy/id';
import { fill } from '@/copy/id';
import type { ConsentState } from '@/domain/consent';
import { ANGLES, type Angle } from '@/domain/taxonomy';
import type { Observation } from '@/domain/observation';
import { QUESTION_COUNT, type AgeRange } from '@/domain/questionnaire';
import type { ResultPayload } from '@/domain/result';
import { uuidv7 } from '@/domain/uuid';
import { EMPTY_CUSTOMER, type CustomerDraft } from '@/domain/contact';
import type { AnalyzeResponse, OutcomeBody } from '@/domain/api';
import { api, ApiClientError } from '@/lib/api';
import type { Capture } from '@/lib/image';
import { buildAnalysisPdf } from '@/lib/pdf';
import { withViewTransition } from '@/lib/effects';
import { installClientErrorReporting } from '@/lib/clientErrors';
import { useInactivity } from '../useInactivity';
import { AgeStep, Analyzing, Consent, EndScreen, Quiz, SafetyStep, Welcome } from './screens';
import { CaptureFlow } from './CaptureFlow';
import { ResultView, type ProductInfo } from './ResultView';
import { OutcomeForm } from './OutcomeForm';

type Step =
  | 'welcome'
  | 'consent'
  | 'declined'
  | 'age'
  | 'minor'
  | 'quiz'
  | 'safety'
  | 'photoBlocked'
  | 'problem'
  | 'capture'
  | 'analyzing'
  | 'result'
  | 'outcome'
  | 'saved';

export type ConsultationProps = {
  config: {
    inactivitySeconds: number;
    safetyQuestionEnabled: boolean;
    privacyContact: string;
    retentionMonths: number;
    rewardOptions: string[];
    consentApproved: boolean;
  };
  products: ProductInfo[];
  consentVersionId: string;
  aiAvailable: boolean;
};

type Analyses = Partial<Record<Angle, { observation: Observation; usable: boolean; simulated: boolean }>>;

type State = {
  step: Step;
  consent: ConsentState;
  ageRange: AgeRange | null;
  answers: number[];
  qIndex: number;
  safety: boolean | null;
  id: string;
  startedAt: string;
  /** The consultation row exists on the server. */
  serverCreated: boolean;
  /**
   * Online only (owner decision 2026-11-26, D081): a failed request stops on a "problem" screen that
   * retries the failed step. `network` tells a lost connection from a server error.
   */
  problem: { network: boolean; retry: 'questions' | 'result' } | null;
  captures: Partial<Record<Angle, Capture>>;
  analyses: Analyses;
  photoNotice: 'fallback' | 'partial' | null;
  result: ResultPayload | null;
  outcomeKey: string;
};

const fresh = (): State => ({
  step: 'welcome',
  consent: { a: false, b: false },
  ageRange: null,
  answers: [],
  qIndex: 0,
  safety: null,
  id: '',
  startedAt: '',
  serverCreated: false,
  problem: null,
  captures: {},
  analyses: {},
  photoNotice: null,
  result: null,
  outcomeKey: '',
});

/**
 * Hard client-side limit for the whole photo analysis step (prompt 4.1 step 7). It is the server AI deadline
 * (AI_TIMEOUT_MS, 25 s) plus 10 s for the upload on slow event Wi-Fi, so an answer the server already paid for
 * is not dropped (D093). A normal analysis takes about 3.5 s.
 */
const ANALYZE_TIMEOUT_MS = 35_000;
const PROGRESS_STEPS: Step[] = ['consent', 'age', 'quiz', 'capture', 'result'];

export function ConsultationApp(props: ConsultationProps) {
  const [s, setS] = useState<State>(fresh);
  // The ref is the single source of truth: every update writes it first, then renders it. (Syncing the
  // ref from rendered state would undo a screen change still waiting for its View Transition.)
  const stateRef = useRef(s);
  const createRef = useRef<Promise<void> | null>(null);
  const docRef = useRef<HTMLDivElement>(null);
  /** Customer data typed on the outcome page: memory only, wiped with everything else. A ref, so typing
   * does not render the off-screen result again. */
  const customerRef = useRef<CustomerDraft>(EMPTY_CUSTOMER);
  // Browser faults reach the server log (D112): a device-only fault is otherwise invisible.
  useEffect(() => installClientErrorReporting(), []);
  const patch = useCallback((p: Partial<State>) => {
    const prev = stateRef.current;
    stateRef.current = { ...prev, ...p };
    const screenChanges =
      (p.step !== undefined && p.step !== prev.step) || (p.qIndex !== undefined && p.qIndex !== prev.qIndex);
    if (!screenChanges) {
      setS(stateRef.current);
      return;
    }
    // A new screen: a short cross-fade (D103). The callback commits the latest state and jumps to the top
    // at once, so the new screen is captured and shown from its top; a smooth scroll running during the
    // fade made the screen jump twice.
    withViewTransition(() => {
      flushSync(() => setS(stateRef.current));
      window.scrollTo(0, 0);
    });
  }, []);
  const productMap = useMemo(
    () => Object.fromEntries(props.products.map((p) => [p.key, p])),
    [props.products],
  );

  /** Wipes every piece of customer state: memory, object URLs, canvases (unmounted), camera (unmounted). */
  const wipe = useCallback(() => {
    for (const c of Object.values(stateRef.current.captures)) if (c) URL.revokeObjectURL(c.url);
    createRef.current = null;
    customerRef.current = EMPTY_CUSTOMER;
    const f = fresh();
    stateRef.current = f;
    setS(f);
    window.scrollTo(0, 0);
  }, []);

  // Inactivity: 90 s (configurable) on consent and result screens, twice that elsewhere in the flow.
  const timed = !['welcome', 'analyzing', 'capture'].includes(s.step);
  const strict = ['consent', 'result', 'declined', 'minor', 'saved'].includes(s.step);
  const inactivity = useInactivity(
    timed,
    strict ? props.config.inactivitySeconds : props.config.inactivitySeconds * 2,
    wipe,
  );

  /** A lost connection (as opposed to an error answered by the server). */
  const isNetworkError = (e: unknown) =>
    !(e instanceof ApiClientError) || e.code === 'NETWORK' || !navigator.onLine;

  /** Resolves to the error of the last attempt, or null when the consultation exists on the server. */
  const createOnServer = async (ageRange: AgeRange, id: string): Promise<unknown> => {
    try {
      await api('/api/consultations', {
        body: { id, ageRange, consent: { consentVersionId: props.consentVersionId, a: true, b: true } },
      });
      patch({ serverCreated: true });
      return null;
    } catch (e) {
      return e;
    }
  };

  const startServerConsultation = (ageRange: AgeRange, id: string) => {
    createRef.current = createOnServer(ageRange, id).then(() => undefined);
  };

  const onAge = (ageRange: AgeRange) => {
    const id = uuidv7();
    patch({ ageRange, id, startedAt: new Date().toISOString(), step: 'quiz', qIndex: 0 });
    startServerConsultation(ageRange, id);
  };

  /** After the last question the photo step follows at once (photos are mandatory, D067). */
  const afterQuestions = async (answers: number[], safety: boolean | null) => {
    patch({ answers, safety });
    const fail = (e: unknown) =>
      patch({ problem: { network: isNetworkError(e), retry: 'questions' }, step: 'problem' });
    await createRef.current;
    const cur = stateRef.current;
    if (!cur.serverCreated && cur.ageRange) {
      // The first attempt failed (or a retry): try again now.
      const e = await createOnServer(cur.ageRange, cur.id);
      // 409: an earlier attempt did reach the server.
      if (e && !(e instanceof ApiClientError && e.status === 409)) return fail(e);
      if (e) patch({ serverCreated: true });
    }
    try {
      await api(`/api/consultations/${cur.id}/answers`, {
        method: 'PUT',
        body: { answers, safetyPositive: safety },
      });
      const ai = (await api<{ available: boolean }>('/api/ai/status')).available;

      patch({ problem: null, step: ai ? 'capture' : 'photoBlocked' });
    } catch (e) {
      fail(e);
    }
  };

  const onAnswer = (index: number, option: number) => {
    const answers = [...stateRef.current.answers];
    answers[index] = option;
    if (index + 1 < QUESTION_COUNT) {
      patch({ answers, qIndex: index + 1 });
      return;
    }
    if (props.config.safetyQuestionEnabled) {
      patch({ answers, step: 'safety' });
      return;
    }
    patch({ answers });
    void afterQuestions(answers, null);
  };

  /** The server computes and stores the result from the stored answers and photo analyses. */
  const finalize = async (analysesDone: Analyses, photoNotice: State['photoNotice']) => {
    patch({ analyses: analysesDone, photoNotice });
    const cur = stateRef.current;
    try {
      const r = await api<{ result: ResultPayload }>(`/api/consultations/${cur.id}/result`, {
        method: 'POST',
        body: {},
      });
      patch({ result: r.result, problem: null, step: 'result', outcomeKey: uuidv7() });
    } catch (e) {
      patch({ problem: { network: isNetworkError(e), retry: 'result' }, step: 'problem' });
    }
  };

  const retryProblem = () => {
    const cur = stateRef.current;
    if (cur.problem?.retry === 'result') {
      patch({ step: 'analyzing' });
      void finalize(cur.analyses, cur.photoNotice);
    } else {
      void afterQuestions(cur.answers, cur.safety);
    }
  };

  const onCaptured = async (captures: Partial<Record<Angle, Capture>>) => {
    patch({ captures, step: 'analyzing' });
    const cur = stateRef.current;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ANALYZE_TIMEOUT_MS);
    const done: Analyses = {};
    let failures = 0;
    await Promise.all(
      ANGLES.filter((a) => captures[a]).map(async (a) => {
        const c = captures[a]!;
        const form = new FormData();
        form.set('angle', a);
        form.set('clientQualityPassed', String(c.report.passed));
        form.set('image', c.blob, `${a}.jpg`);
        const mock = sessionStorage.getItem('sb.mockScenario');
        if (mock) form.set('mockScenario', mock);
        try {
          const r = await api<AnalyzeResponse>(`/api/consultations/${cur.id}/photos/analyze`, {
            form,
            signal: controller.signal,
          });
          done[a] = { observation: r.observation, usable: r.usable, simulated: r.simulated };
        } catch {
          failures++;
        }
      }),
    );
    clearTimeout(timer);
    const notice = Object.keys(done).length === 0 ? 'fallback' : failures > 0 ? 'partial' : null;
    await finalize(done, notice);
  };

  /** Online only: a failure throws, the form shows the error and keeps the entries for a retry. */
  const onOutcome = async (o: OutcomeBody) => {
    const cur = stateRef.current;
    await api(`/api/consultations/${cur.id}/outcome`, {
      body: o,
      headers: { 'idempotency-key': cur.outcomeKey },
    });
    patch({ step: 'saved' });
  };

  const makePdf = useCallback(async () => {
    const root = docRef.current;
    if (!root) throw new Error('result not rendered');
    const dateText = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'Asia/Jakarta' }).format(
      new Date(),
    );
    return buildAnalysisPdf(root, { title: copy.app.name, dateText, footer: copy.app.footer });
  }, []);

  const progressIndex = PROGRESS_STEPS.indexOf(
    s.step === 'quiz' || s.step === 'safety'
      ? 'quiz'
      : s.step === 'analyzing' || s.step === 'photoBlocked' || s.step === 'problem'
        ? 'capture'
        : s.step,
  );
  // The result stays mounted off screen on the outcome page: the emailed PDF is built from it.
  const showResult = (s.step === 'result' || s.step === 'outcome') && s.result;

  return (
    <div className="flow" data-step={s.step}>
      {inactivity.left !== null && (
        <div className="notice info toast" role="alert">
          <span>{fill(copy.inactivity.warning, { seconds: inactivity.left })}</span>
          <button className="btn btn-sm btn-primary" onClick={inactivity.reset}>
            {copy.inactivity.stay}
          </button>
        </div>
      )}
      {progressIndex >= 0 && !['quiz', 'result', 'capture', 'consent'].includes(s.step) && (
        <div className="progress shell narrow" aria-hidden="true">
          {PROGRESS_STEPS.map((p, i) => (
            <span key={p} className={i < progressIndex ? 'done' : i === progressIndex ? 'current' : ''} />
          ))}
        </div>
      )}

      {s.step === 'welcome' && (
        <div className="shell">
          <Welcome onStart={() => patch({ step: 'consent' })} />
        </div>
      )}
      {s.step === 'consent' && (
        <div className="shell">
          <Consent
            contact={props.config.privacyContact}
            retentionMonths={props.config.retentionMonths}
            onDone={(c) => (c ? patch({ consent: c, step: 'age' }) : patch({ step: 'declined' }))}
          />
        </div>
      )}
      {s.step === 'declined' && (
        <div className="shell narrow">
          <EndScreen title={copy.consent.declinedTitle} body={copy.consent.declinedBody} onBack={wipe} />
        </div>
      )}
      {s.step === 'age' && (
        <div className="shell narrow">
          <AgeStep
            onPick={onAge}
            onMinor={() => patch({ step: 'minor' })}
            onBack={() => patch({ step: 'consent' })}
          />
        </div>
      )}
      {s.step === 'minor' && (
        <div className="shell narrow">
          <EndScreen title={copy.age.minorTitle} body={copy.age.minorBody} onBack={wipe} />
        </div>
      )}
      {s.step === 'quiz' && (
        <div className="shell mid">
          <Quiz
            key={s.qIndex}
            index={s.qIndex}
            answers={s.answers}
            onAnswer={onAnswer}
            onBack={() => (s.qIndex === 0 ? patch({ step: 'age' }) : patch({ qIndex: s.qIndex - 1 }))}
          />
        </div>
      )}
      {s.step === 'safety' && (
        <div className="shell narrow">
          <SafetyStep
            onAnswer={(v) => void afterQuestions(stateRef.current.answers, v)}
            onBack={() => patch({ step: 'quiz', qIndex: QUESTION_COUNT - 1 })}
          />
        </div>
      )}
      {s.step === 'photoBlocked' && (
        <div className="shell narrow">
          <EndScreen
            title={copy.analyzing.title}
            body={copy.photo.aiUnavailable}
            icon="info"
            label={copy.photo.seeResult}
            onBack={() => {
              patch({ step: 'analyzing' });
              void finalize({}, null);
            }}
          />
        </div>
      )}
      {s.step === 'problem' && (
        <div className="shell narrow">
          <EndScreen
            title={s.problem?.network ? copy.problem.networkTitle : copy.problem.serverTitle}
            body={s.problem?.network ? copy.problem.networkBody : copy.problem.serverBody}
            icon="info"
            label={copy.problem.retry}
            onBack={retryProblem}
            secondary={{ label: copy.problem.restart, onClick: wipe }}
          />
        </div>
      )}
      {s.step === 'capture' && (
        <div className="shell wide">
          <CaptureFlow
            onDone={onCaptured}
            onFallback={() => {
              patch({ step: 'analyzing' });
              void finalize({}, null);
            }}
          />
        </div>
      )}
      {s.step === 'analyzing' && (
        <div className="shell narrow">
          <Analyzing />
        </div>
      )}
      {showResult && (
        <div
          className={`shell ${s.step === 'outcome' ? 'is-offscreen' : ''}`}
          aria-hidden={s.step === 'outcome' || undefined}
          inert={s.step === 'outcome'}
        >
          <ResultView
            result={s.result!}
            answers={s.answers}
            captures={s.captures}
            analyses={s.analyses}
            products={productMap}
            photoNotice={s.photoNotice}
            docRef={docRef}
            onRecord={() => patch({ step: 'outcome' })}
          />
        </div>
      )}
      {s.step === 'outcome' && (
        <div className="shell mid">
          <OutcomeForm
            consultationId={s.id}
            readCustomer={() => customerRef.current}
            onCustomerChange={(c) => {
              customerRef.current = c;
            }}
            makePdf={makePdf}
            rewardOptions={props.config.rewardOptions}
            draft={!props.config.consentApproved}
            onSubmit={onOutcome}
            onBack={() => patch({ step: 'result' })}
          />
        </div>
      )}
      {s.step === 'saved' && (
        <div className="shell narrow">
          <EndScreen title={copy.outcome.saved} body="" label={copy.outcome.newConsultation} onBack={wipe} />
        </div>
      )}
    </div>
  );
}
