'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import * as copy from '@/copy/id';
import { fill } from '@/copy/id';
import type { ConsentState } from '@/domain/consent';
import { ANGLES, type Angle } from '@/domain/taxonomy';
import type { Observation } from '@/domain/observation';
import { QUESTION_COUNT, type AgeRange } from '@/domain/questionnaire';
import { computeResult, type ResultPayload } from '@/domain/result';
import { uuidv7 } from '@/domain/uuid';
import type { AnalyzeResponse, OutcomeBody } from '@/domain/api';
import { api, ApiClientError } from '@/lib/api';
import { enqueue } from '@/lib/outbox';
import type { Capture } from '@/lib/image';
import { buildAnalysisPdf } from '@/lib/pdf';
import { withViewTransition } from '@/lib/effects';
import { useInactivity } from '../useInactivity';
import { AgeStep, Analyzing, Consent, EndScreen, Quiz, SafetyStep, Welcome } from './screens';
import { CaptureFlow } from './CaptureFlow';
import { ResultView, type ProductInfo } from './ResultView';
import { OutcomeForm } from './OutcomeForm';
import { EmailForm } from './EmailForm';

type Step =
  | 'welcome'
  | 'consent'
  | 'declined'
  | 'age'
  | 'minor'
  | 'quiz'
  | 'safety'
  | 'photoBlocked'
  | 'capture'
  | 'analyzing'
  | 'result'
  | 'email'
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

type Analyses = Partial<Record<Angle, { observation: Observation; usable: boolean }>>;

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
  /** The network failed at some point: finish as an offline questionnaire-only consultation. */
  offline: boolean;
  /** The server answered with an error (not a network failure): offer a retry instead of claiming offline. */
  serverFailed: boolean;
  captures: Partial<Record<Angle, Capture>>;
  analyses: Analyses;
  photoNotice: 'fallback' | 'partial' | null;
  result: ResultPayload | null;
  pendingOffline: boolean;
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
  offline: false,
  serverFailed: false,
  captures: {},
  analyses: {},
  photoNotice: null,
  result: null,
  pendingOffline: false,
  outcomeKey: '',
});

/** Hard client-side limit for the whole photo analysis step (prompt 4.1 step 7). */
const ANALYZE_TIMEOUT_MS = 25_000;
const PROGRESS_STEPS: Step[] = ['consent', 'age', 'quiz', 'capture', 'result'];

export function ConsultationApp(props: ConsultationProps) {
  const [s, setS] = useState<State>(fresh);
  // The ref is the single source of truth: every update writes it first, then renders it. (Syncing the
  // ref from rendered state would undo a screen change still waiting for its View Transition.)
  const stateRef = useRef(s);
  const createRef = useRef<Promise<void> | null>(null);
  const docRef = useRef<HTMLDivElement>(null);
  const [aiAvailable, setAiAvailable] = useState(props.aiAvailable);
  const patch = useCallback((p: Partial<State>) => {
    const prev = stateRef.current;
    stateRef.current = { ...prev, ...p };
    const screenChanges =
      (p.step !== undefined && p.step !== prev.step) || (p.qIndex !== undefined && p.qIndex !== prev.qIndex);
    if (!screenChanges) {
      setS(stateRef.current);
      return;
    }
    // A new screen: cross-fade with depth (View Transitions). The callback commits the latest state.
    withViewTransition(() => flushSync(() => setS(stateRef.current)));
  }, []);
  const productMap = useMemo(
    () => Object.fromEntries(props.products.map((p) => [p.key, p])),
    [props.products],
  );

  /** Wipes every piece of customer state: memory, object URLs, canvases (unmounted), camera (unmounted). */
  const wipe = useCallback(() => {
    for (const c of Object.values(stateRef.current.captures)) if (c) URL.revokeObjectURL(c.url);
    createRef.current = null;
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

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [s.step, s.qIndex]);

  /** Only a real network failure means offline; a server error is reported as such and can be retried. */
  const isOfflineError = (e: unknown) =>
    !(e instanceof ApiClientError) || e.code === 'NETWORK' || !navigator.onLine;

  const createOnServer = async (ageRange: AgeRange, id: string) => {
    try {
      await api('/api/consultations', {
        body: { id, ageRange, consent: { consentVersionId: props.consentVersionId, a: true, b: true } },
      });
      patch({ serverCreated: true, serverFailed: false, offline: false });
    } catch (e) {
      // 409: the row already exists (an earlier attempt reached the server).
      if (e instanceof ApiClientError && e.status === 409)
        patch({ serverCreated: true, serverFailed: false });
      else if (isOfflineError(e)) patch({ offline: true });
      else patch({ serverFailed: true });
    }
  };

  const startServerConsultation = (ageRange: AgeRange, id: string) => {
    createRef.current = createOnServer(ageRange, id);
  };

  const onAge = (ageRange: AgeRange) => {
    const id = uuidv7();
    patch({ ageRange, id, startedAt: new Date().toISOString(), step: 'quiz', qIndex: 0 });
    startServerConsultation(ageRange, id);
  };

  /** After the last question the photo step follows at once (photos are mandatory, D067). */
  const afterQuestions = async (answers: number[], safety: boolean | null) => {
    await createRef.current;
    // One more attempt when the first one failed (the server may have been restarting).
    if (!stateRef.current.serverCreated && stateRef.current.ageRange) {
      createRef.current = createOnServer(stateRef.current.ageRange, stateRef.current.id);
      await createRef.current;
    }
    const cur = stateRef.current;
    let offline = !cur.serverCreated && cur.offline;
    let failed = !cur.serverCreated && !offline;
    const mark = (e: unknown) => {
      if (isOfflineError(e)) offline = true;
      else failed = true;
    };
    if (!offline && !failed) {
      try {
        await api(`/api/consultations/${cur.id}/answers`, {
          method: 'PUT',
          body: { answers, safetyPositive: safety },
        });
      } catch (e) {
        mark(e);
      }
    }
    let ai = aiAvailable;
    if (!offline && !failed) {
      try {
        ai = (await api<{ available: boolean }>('/api/ai/status')).available;
        setAiAvailable(ai);
      } catch (e) {
        mark(e);
      }
    }
    patch({
      answers,
      safety,
      offline,
      serverFailed: failed,
      step: offline || failed || !ai ? 'photoBlocked' : 'capture',
    });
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

  const finalize = async (analysesDone: Analyses, photoNotice: State['photoNotice']) => {
    const cur = stateRef.current;
    if (cur.serverCreated && !cur.offline) {
      try {
        const r = await api<{ result: ResultPayload }>(`/api/consultations/${cur.id}/result`, {
          method: 'POST',
          body: {},
        });
        patch({
          result: r.result,
          analyses: analysesDone,
          photoNotice,
          step: 'result',
          outcomeKey: uuidv7(),
        });
        return;
      } catch (e) {
        if (e instanceof ApiClientError && !e.isNetwork) {
          patch({ photoNotice: 'fallback' });
        }
      }
    }
    // Offline: the same pure domain code computes the result; the server recomputes it on sync.
    const result = computeResult({
      answers: cur.answers,
      safetyPositive: cur.safety,
      analyses: [],
      activeProducts: new Set(props.products.map((p) => p.key)),
    });
    await enqueue({
      id: cur.id,
      kind: 'consultation',
      path: '/api/consultations/offline-sync',
      body: {
        id: cur.id,
        startedAt: cur.startedAt,
        finishedAt: new Date().toISOString(),
        ageRange: cur.ageRange,
        consent: { consentVersionId: props.consentVersionId, a: true, b: true },
        answers: cur.answers,
        safetyPositive: cur.safety,
      },
    });
    patch({
      result,
      analyses: {},
      photoNotice: Object.keys(cur.captures).length ? 'fallback' : null,
      offline: true,
      pendingOffline: true,
      step: 'result',
      outcomeKey: uuidv7(),
    });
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
          done[a] = { observation: r.observation, usable: r.usable };
        } catch {
          failures++;
        }
      }),
    );
    clearTimeout(timer);
    const notice = Object.keys(done).length === 0 ? 'fallback' : failures > 0 ? 'partial' : null;
    await finalize(done, notice);
  };

  const onOutcome = async (o: OutcomeBody) => {
    const cur = stateRef.current;
    const path = `/api/consultations/${cur.id}/outcome`;
    if (!cur.pendingOffline) {
      try {
        await api(path, { body: o, headers: { 'idempotency-key': cur.outcomeKey } });
        patch({ step: 'saved' });
        return;
      } catch (e) {
        if (!(e instanceof ApiClientError) || !e.isNetwork) throw e;
      }
    }
    await enqueue({
      id: `outcome-${cur.id}`,
      kind: 'outcome',
      path,
      body: o,
      idempotencyKey: cur.outcomeKey,
    });
    patch({ step: 'saved', pendingOffline: true });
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
      : s.step === 'analyzing' || s.step === 'photoBlocked'
        ? 'capture'
        : s.step,
  );
  const showResult = (s.step === 'result' || s.step === 'email') && s.result;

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
            title={s.serverFailed ? copy.photo.serverErrorTitle : copy.analyzing.title}
            body={
              s.serverFailed
                ? copy.photo.serverError
                : s.offline
                  ? copy.photo.offlineNote
                  : copy.photo.aiUnavailable
            }
            icon="info"
            label={copy.photo.seeResult}
            secondary={
              s.serverFailed
                ? {
                    label: copy.photo.retryCamera,
                    onClick: () => void afterQuestions(stateRef.current.answers, stateRef.current.safety),
                  }
                : undefined
            }
            onBack={() => {
              const cur = stateRef.current;
              patch({ step: 'analyzing', offline: cur.offline || !cur.serverCreated });
              void finalize({}, null);
            }}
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
          className={`shell ${s.step === 'email' ? 'is-offscreen' : ''}`}
          aria-hidden={s.step === 'email' || undefined}
        >
          <ResultView
            result={s.result!}
            answers={s.answers}
            captures={s.captures}
            analyses={s.analyses}
            products={productMap}
            pendingOffline={s.pendingOffline}
            photoNotice={s.photoNotice}
            docRef={docRef}
            onRecord={() => patch({ step: 'outcome' })}
            onEmail={() => patch({ step: 'email' })}
          />
        </div>
      )}
      {s.step === 'email' && (
        <div className="shell narrow">
          <EmailForm consultationId={s.id} makePdf={makePdf} onBack={() => patch({ step: 'result' })} />
        </div>
      )}
      {s.step === 'outcome' && (
        <div className="shell mid">
          <OutcomeForm
            rewardOptions={props.config.rewardOptions}
            draft={!props.config.consentApproved}
            onSubmit={onOutcome}
            onBack={() => patch({ step: 'result' })}
          />
        </div>
      )}
      {s.step === 'saved' && (
        <div className="shell narrow">
          <EndScreen
            title={s.pendingOffline ? copy.outcome.queued : copy.outcome.saved}
            body=""
            label={copy.outcome.newConsultation}
            onBack={wipe}
          />
        </div>
      )}
    </div>
  );
}
