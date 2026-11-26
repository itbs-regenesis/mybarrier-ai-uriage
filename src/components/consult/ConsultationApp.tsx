'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as copy from '@/copy/id';
import { fill } from '@/copy/id';
import { canUsePhoto, type ConsentState } from '@/domain/consent';
import { browserRandomBytes, generateDeletionCode } from '@/domain/deletionCode';
import { ANGLES, type Angle } from '@/domain/taxonomy';
import type { Observation } from '@/domain/observation';
import { QUESTION_COUNT, type AgeRange } from '@/domain/questionnaire';
import { computeResult, type ResultPayload } from '@/domain/result';
import { uuidv7 } from '@/domain/uuid';
import type { AnalyzeResponse, OutcomeBody } from '@/domain/api';
import { api, ApiClientError } from '@/lib/api';
import { enqueue } from '@/lib/outbox';
import type { Capture } from '@/lib/image';
import { useInactivity } from '../useInactivity';
import {
  AgeStep,
  Analyzing,
  Consent,
  EndScreen,
  PhotoChoice,
  PhotoConsent,
  Quiz,
  SafetyStep,
  Welcome,
} from './screens';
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
  | 'photoChoice'
  | 'photoConsent'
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
  };
  products: ProductInfo[];
  consentVersionId: string;
  storeName: string;
  daName: string;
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
  captures: Partial<Record<Angle, Capture>>;
  analyses: Analyses;
  photoNotice: 'fallback' | 'partial' | null;
  result: ResultPayload | null;
  deletionCode: string | null;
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
  captures: {},
  analyses: {},
  photoNotice: null,
  result: null,
  deletionCode: null,
  pendingOffline: false,
  outcomeKey: '',
});

/** Hard client-side limit for the whole photo analysis step (prompt 4.1 step 7). */
const ANALYZE_TIMEOUT_MS = 25_000;
const PROGRESS_STEPS: Step[] = ['consent', 'age', 'quiz', 'photoChoice', 'result'];

export function ConsultationApp(props: ConsultationProps) {
  const [s, setS] = useState<State>(fresh);
  const stateRef = useRef(s);
  useEffect(() => {
    stateRef.current = s;
  }, [s]);
  const createRef = useRef<Promise<void> | null>(null);
  const [tone, setToneState] = useState(2);
  const [aiAvailable, setAiAvailable] = useState(props.aiAvailable);
  const [fatal, setFatal] = useState<string | null>(null);
  const patch = useCallback((p: Partial<State>) => {
    // Keep the ref in step immediately, so async handlers that run before the next render see it.
    stateRef.current = { ...stateRef.current, ...p };
    setS((prev) => ({ ...prev, ...p }));
  }, []);
  const productMap = useMemo(
    () => Object.fromEntries(props.products.map((p) => [p.key, p])),
    [props.products],
  );

  useEffect(() => {
    const t = Number(localStorage.getItem('sb.tone') ?? '2');
    // localStorage exists only in the browser, so the remembered tone is applied after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (t >= 1 && t <= 3) setToneState(t);
  }, []);
  const setTone = (n: number) => {
    setToneState(n);
    localStorage.setItem('sb.tone', String(n));
  };
  useEffect(() => {
    document.documentElement.style.setProperty('--skin', `var(--skin-${tone})`);
  }, [tone]);

  /** Wipes every piece of customer state: memory, object URLs, canvases (unmounted), camera (unmounted). */
  const wipe = useCallback(() => {
    for (const c of Object.values(stateRef.current.captures)) if (c) URL.revokeObjectURL(c.url);
    createRef.current = null;
    setFatal(null);
    const f = fresh();
    stateRef.current = f;
    setS(f);
    window.scrollTo(0, 0);
  }, []);

  const handleAuthError = (e: unknown) => {
    if (e instanceof ApiClientError && (e.code === 'UNAUTHENTICATED' || e.code === 'STORE_REQUIRED')) {
      setFatal(copy.errors[e.code]!);
      return true;
    }
    return false;
  };

  // Inactivity: 90 s (configurable) on consent and result screens, twice that elsewhere in the flow.
  const timed = s.step !== 'welcome' && s.step !== 'analyzing' && s.step !== 'capture';
  const strict =
    s.step === 'consent' ||
    s.step === 'result' ||
    s.step === 'declined' ||
    s.step === 'minor' ||
    s.step === 'saved';
  const inactivity = useInactivity(
    timed,
    strict ? props.config.inactivitySeconds : props.config.inactivitySeconds * 2,
    wipe,
  );

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [s.step, s.qIndex]);

  const startServerConsultation = (consent: ConsentState, ageRange: AgeRange, id: string) => {
    createRef.current = (async () => {
      try {
        await api('/api/consultations', {
          body: {
            id,
            ageRange,
            consent: { consentVersionId: props.consentVersionId, a: true, b: consent.b },
          },
        });
        patch({ serverCreated: true });
      } catch (e) {
        if (handleAuthError(e)) return;
        patch({ offline: true });
      }
    })();
  };

  const onAge = (ageRange: AgeRange) => {
    const id = uuidv7();
    patch({ ageRange, id, startedAt: new Date().toISOString(), step: 'quiz', qIndex: 0 });
    startServerConsultation(s.consent, ageRange, id);
  };

  const afterQuestions = async (answers: number[], safety: boolean | null) => {
    await createRef.current;
    const cur = stateRef.current;
    let offline = cur.offline;
    if (cur.serverCreated && !offline) {
      try {
        await api(`/api/consultations/${cur.id}/answers`, {
          method: 'PUT',
          body: { answers, safetyPositive: safety },
        });
      } catch (e) {
        if (handleAuthError(e)) return;
        offline = true;
      }
    }
    let ai = aiAvailable;
    if (!offline && navigator.onLine) {
      try {
        ai = (await api<{ available: boolean }>('/api/ai/status')).available;
        setAiAvailable(ai);
      } catch {
        offline = true;
      }
    }
    patch({ answers, safety, offline, step: 'photoChoice' });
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
        const r = await api<{ result: ResultPayload; deletionCode: string }>(
          `/api/consultations/${cur.id}/result`,
          { method: 'POST', body: {} },
        );
        patch({
          result: r.result,
          deletionCode: r.deletionCode,
          analyses: analysesDone,
          photoNotice,
          step: 'result',
          outcomeKey: uuidv7(),
        });
        return;
      } catch (e) {
        if (handleAuthError(e)) return;
      }
    }
    // Offline: the same pure domain code computes the result; the server recomputes it on sync.
    const result = computeResult({
      answers: cur.answers,
      safetyPositive: cur.safety,
      analyses: [],
      activeProducts: new Set(props.products.map((p) => p.key)),
    });
    const deletionCode = generateDeletionCode(browserRandomBytes);
    await enqueue({
      id: cur.id,
      kind: 'consultation',
      path: '/api/consultations/offline-sync',
      body: {
        id: cur.id,
        startedAt: cur.startedAt,
        finishedAt: new Date().toISOString(),
        ageRange: cur.ageRange,
        consent: { consentVersionId: props.consentVersionId, a: true, b: false },
        answers: cur.answers,
        safetyPositive: cur.safety,
        deletionCode,
      },
    });
    patch({
      result,
      deletionCode,
      analyses: {},
      photoNotice: Object.keys(cur.captures).length ? 'fallback' : null,
      offline: true,
      pendingOffline: true,
      step: 'result',
      outcomeKey: uuidv7(),
    });
  };

  const onPhotoChosen = async () => {
    const cur = stateRef.current;
    if (canUsePhoto(cur.consent)) patch({ step: 'capture' });
    else patch({ step: 'photoConsent' });
  };

  const onPhotoConsent = async () => {
    const cur = stateRef.current;
    try {
      await api(`/api/consultations/${cur.id}/consent-b`, {
        body: { consentVersionId: props.consentVersionId, b: true },
      });
      patch({ consent: { a: true, b: true }, step: 'capture' });
    } catch (e) {
      if (handleAuthError(e)) return;
      patch({ offline: true, step: 'photoChoice' });
    }
  };

  const onCaptured = async (captures: Partial<Record<Angle, Capture>>) => {
    patch({ captures, step: 'analyzing' });
    const cur = stateRef.current;
    if (!captures.front) {
      await finalize({}, null);
      return;
    }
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
        if (handleAuthError(e)) throw e;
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

  const progressIndex = PROGRESS_STEPS.indexOf(
    s.step === 'quiz' || s.step === 'safety'
      ? 'quiz'
      : s.step === 'photoConsent' || s.step === 'capture' || s.step === 'analyzing'
        ? 'photoChoice'
        : s.step,
  );

  return (
    <div className="shell">
      {fatal && (
        <div className="notice" role="alert" style={{ marginBottom: 12 }}>
          {fatal}{' '}
          <a href="/masuk" className="btn btn-sm btn-primary" style={{ marginLeft: 8 }}>
            {copy.auth.submit}
          </a>
        </div>
      )}
      {inactivity.left !== null && (
        <div
          className="notice info no-print"
          role="alert"
          style={{
            marginBottom: 12,
            display: 'flex',
            justifyContent: 'space-between',
            gap: 12,
            alignItems: 'center',
          }}
        >
          <span>{fill(copy.inactivity.warning, { seconds: inactivity.left })}</span>
          <button className="btn btn-sm btn-primary" onClick={inactivity.reset}>
            {copy.inactivity.stay}
          </button>
        </div>
      )}
      {progressIndex >= 0 && s.step !== 'quiz' && s.step !== 'result' && (
        <div className="progress shell narrow" aria-hidden="true">
          {PROGRESS_STEPS.map((p, i) => (
            <span key={p} className={i < progressIndex ? 'done' : i === progressIndex ? 'current' : ''} />
          ))}
        </div>
      )}

      {s.step === 'welcome' && (
        <Welcome onStart={() => patch({ step: 'consent' })} tone={tone} setTone={setTone} />
      )}
      {s.step === 'consent' && (
        <div className="shell narrow">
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
      {s.step === 'photoChoice' && (
        <div className="shell narrow">
          <PhotoChoice
            available={!s.offline && s.serverCreated && aiAvailable}
            reason={s.offline || !s.serverCreated ? 'offline' : aiAvailable ? null : 'ai'}
            onPhoto={onPhotoChosen}
            onSkip={() => {
              patch({ step: 'analyzing' });
              void finalize({}, null);
            }}
          />
        </div>
      )}
      {s.step === 'photoConsent' && (
        <div className="shell narrow">
          <PhotoConsent
            onAgree={onPhotoConsent}
            onSkip={() => {
              patch({ step: 'analyzing' });
              void finalize({}, null);
            }}
          />
        </div>
      )}
      {s.step === 'capture' && (
        <div className="shell narrow">
          <CaptureFlow
            onDone={onCaptured}
            onCancel={() => {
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
      {s.step === 'result' && s.result && s.deletionCode && (
        <ResultView
          result={s.result}
          answers={s.answers}
          captures={s.captures}
          analyses={s.analyses}
          products={productMap}
          storeName={props.storeName}
          deletionCode={s.deletionCode}
          pendingOffline={s.pendingOffline}
          photoNotice={s.photoNotice}
          onRecord={() => patch({ step: 'outcome' })}
          onNew={wipe}
        />
      )}
      {s.step === 'outcome' && (
        <div className="shell mid">
          <OutcomeForm
            storeName={props.storeName}
            daName={props.daName}
            rewardOptions={props.config.rewardOptions}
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
            onBack={wipe}
          />
        </div>
      )}
    </div>
  );
}
