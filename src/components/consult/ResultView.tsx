'use client';

import { useCallback, useMemo, useState, type RefObject } from 'react';
import * as copy from '@/copy/id';
import { fill } from '@/copy/id';
import type { ResultPayload } from '@/domain/result';
import {
  buildAreaRows,
  buildBreakdown,
  buildKeyFindings,
  type DisplayAnalysis,
  type Finding,
} from '@/domain/findings';
import { ANGLES, type Angle } from '@/domain/taxonomy';
import type { Observation } from '@/domain/observation';
import { scoreMeterPercent } from '@/domain/scoring';
import { PRODUCT_STEP, type RoutineStep } from '@/domain/routine';
import { buildSummary } from '@/domain/summary';
import type { Capture } from '@/lib/image';
import { useCountUp, useReveal, useTilt } from '@/lib/effects';
import { REGION_COLOR, simulatedMarkerCount } from '@/lib/overlay';
import { Illustration } from '../Illustration';
import { PhotoOverlay } from '../PhotoOverlay';
import { ProductBottle } from '../ProductBottle';
import { SectionBoundary } from './SectionBoundary';

export type ProductInfo = { key: string; name: string; description: string; image: string };

type Props = {
  result: ResultPayload;
  answers: readonly number[];
  captures: Partial<Record<Angle, Capture>>;
  analyses: Partial<Record<Angle, { observation: Observation; usable: boolean; simulated?: boolean }>>;
  products: Record<string, ProductInfo>;
  photoNotice: 'fallback' | 'partial' | null;
  docRef: RefObject<HTMLDivElement | null>;
  onRecord: () => void;
};

const Icon = ({ d }: { d: string }) => (
  <span className="ig-icon" aria-hidden="true">
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  </span>
);
const ICONS = {
  face: 'M12 3a7 8 0 1 0 0 16 7 8 0 0 0 0-16zM9 10h.01M15 10h.01M9.5 14.5q2.5 2 5 0',
  pin: 'M12 21s-6-5.5-6-10a6 6 0 0 1 12 0c0 4.5-6 10-6 10zM12 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  spark: 'M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z',
  steps: 'M5 12h14M13 6l6 6-6 6',
  drop: 'M12 2s-7 8-7 13a7 7 0 0 0 14 0c0-5-7-13-7-13z',
};

function levelName(s: number) {
  return copy.levels[s as 0 | 1 | 2 | 3] ?? '';
}

function SeverityBar({ value, max = 3 }: { value: number; max?: number }) {
  return (
    <span className={`sev-bar s${value}`} aria-hidden="true">
      <i style={{ width: `${Math.max(6, (value / max) * 100)}%` }} />
    </span>
  );
}

function ProfileCard({ r }: { r: ResultPayload }) {
  const p = copy.profiles[r.finalProfile];
  const tilt = useTilt<HTMLDivElement>(8);
  const score = useCountUp(r.questionnaireScore);
  const pct = scoreMeterPercent(r.questionnaireScore);
  return (
    <section
      className={`profile-card ${r.finalProfile} reveal`}
      data-pdf-section
      aria-labelledby="profile-h"
      data-testid="profile-card"
      data-profile={r.finalProfile}
    >
      <div className="profile-visual tilt" ref={tilt}>
        <Illustration
          name={`profile-${r.finalProfile}`}
          label={`Visual profil ${p.badge}`}
          className="visual"
        />
      </div>
      <div className="profile-body">
        <div className="badge">{copy.result.profileTitle}</div>
        <div className="profile-letter">{p.badge}</div>
        <h2 id="profile-h">{p.headline}</h2>
        <p>{p.explanation}</p>
        <div className="chips">
          <span className="chip-glass">Fokus: {copy.concerns[r.concern]}</span>
          <span className="chip-glass">
            {r.basis === 'questionnaire_and_photo' ? 'Kuesioner + analisis foto' : 'Berdasarkan kuesioner'}
          </span>
        </div>
      </div>
      <div
        className="score-ring"
        style={{ ['--p' as string]: pct }}
        aria-label={`${copy.result.scoreLabel}: ${fill(copy.result.scoreValue, { score: r.questionnaireScore })}`}
      >
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="50" className="ring-bg" />
          <circle cx="60" cy="60" r="50" className="ring-fg" pathLength={100} />
        </svg>
        <div>
          <b>{score}</b>
          <span>/15</span>
        </div>
        <small>{copy.result.scoreLabel}</small>
      </div>
    </section>
  );
}

export function ResultView({ docRef, ...p }: Props) {
  const [showOverlay, setShowOverlay] = useState(true);
  const r = p.result;
  const reveal = useReveal<HTMLDivElement>([r]);

  const display: DisplayAnalysis[] = useMemo(
    () =>
      ANGLES.flatMap((a) => {
        const an = p.analyses[a];
        return an ? [{ angle: a, usable: an.usable && r.photo.used, observation: an.observation }] : [];
      }),
    [p.analyses, r.photo.used],
  );
  const findings = useMemo(() => buildKeyFindings(display), [display]);
  const areaRows = useMemo(() => buildAreaRows(display), [display]);
  const breakdown = useMemo(() => buildBreakdown(display), [display]);
  const photoAngles = ANGLES.filter((a) => p.captures[a]);
  const labelFor = useCallback((f: Finding) => copy.observationTypes[f.type], []);

  let findingExplanation = '';
  if (r.photo.used && r.photo.finding === 'redness')
    findingExplanation =
      (p.answers[1] ?? 0) >= 2
        ? copy.findingExplanations.rednessAgrees
        : copy.findingExplanations.rednessDiffers;
  if (r.photo.used && r.photo.finding === 'flakes')
    findingExplanation =
      (p.answers[3] ?? 0) >= 2
        ? copy.findingExplanations.flakesAgrees
        : copy.findingExplanations.flakesDiffers;

  const rec = copy.recommendations[r.recommendation.variant];
  const firstProduct = r.recommendation.keys[0] ? (p.products[r.recommendation.keys[0]]?.name ?? '') : '';
  const summaryParagraphs = buildSummary(r, p.answers, findings, {
    summary: copy.summary,
    questionSignals: copy.questionSignals,
    questionnaireLevels: copy.questionnaireLevels,
    profileBadge: (x) => copy.profiles[x].badge,
    regionName: (x) => copy.regions[x],
    typeName: (x) => copy.observationTypes[x],
    detailName: (x) => copy.observationDetails[x].name,
    levelName,
    concernName: (x) => copy.concerns[x],
    focus: rec.focus,
    findingExplanation,
  });

  const simulated = Object.values(p.analyses).some((x) => x?.simulated);
  /** Markers drawn for a finding on one photo: real boxes, or the illustrative count in simulation. */
  const locatedCount = (f: Finding, a: Angle) =>
    (f.boxes[a]?.length ?? 0) || (p.analyses[a]?.simulated ? simulatedMarkerCount(f.severity) : 0);

  const stepRow = (s: RoutineStep, i: number) => {
    const prod = s.product ? p.products[s.product] : null;
    return (
      <li className="step" key={`${s.step}-${i}`}>
        <span className="step-n">{i + 1}</span>
        {prod?.image ? (
          <img src={prod.image} alt="" />
        ) : (
          <span className="ph" aria-hidden="true">
            <ProductBottle step={s.step} />
          </span>
        )}
        <div>
          <strong>{prod ? prod.name : copy.result.genericCleanser}</strong>
          <span>
            {copy.steps[s.step]} · {prod ? prod.description : copy.result.genericCleanserNote}
          </span>
        </div>
      </li>
    );
  };

  return (
    <div className="result" ref={reveal}>
      <div className="result-doc" ref={docRef} data-testid="result">
        <SectionBoundary name="profile">
          <ProfileCard r={r} />
        </SectionBoundary>

        {r.doctorSuggested && (
          <p className="notice reveal" data-pdf-section role="note" data-testid="doctor-notice">
            {r.safetyPositive ? copy.safety.notice : copy.result.doctorNotice}
          </p>
        )}
        {(p.photoNotice || !r.photo.available) && (
          <p className="notice info reveal" role="status" data-testid="basis-note">
            {p.photoNotice === 'fallback'
              ? copy.analyzing.fallback
              : p.photoNotice === 'partial'
                ? copy.analyzing.partial
                : copy.result.questionnaireOnly}
          </p>
        )}

        <SectionBoundary name="face">
          {photoAngles.length > 0 && (
            <section className="panel reveal" aria-labelledby="face-h">
              <div className="face-head" data-pdf-section>
                <div className="panel-head">
                  <h2 id="face-h">
                    <Icon d={ICONS.face} />
                    {copy.result.faceTitle}
                  </h2>
                  <label className="toggle" data-no-export="true">
                    <input
                      type="checkbox"
                      checked={showOverlay}
                      onChange={(e) => setShowOverlay(e.target.checked)}
                      data-testid="overlay-toggle"
                    />
                    <span className="toggle-ui" aria-hidden="true" />
                    {copy.result.overlayToggle}
                  </label>
                </div>
                <p className="panel-intro">{copy.result.faceIntro}</p>
                {simulated && (
                  <p className="notice sim-notice" role="note" data-testid="simulation-notice">
                    <b>{copy.result.simulationTitle}.</b> {copy.result.simulationBody}
                  </p>
                )}
              </div>
              <div className="face-grid">
                {photoAngles.map((a) => {
                  const c = p.captures[a]!;
                  const an = p.analyses[a];
                  const mine = findings.filter((f) => f.angles.includes(a));
                  const usable = an?.usable && r.photo.used;
                  return (
                    <article className="face-card" key={a} data-testid={`face-${a}`} data-pdf-section>
                      <PhotoOverlay
                        url={c.url}
                        width={c.width}
                        height={c.height}
                        angle={a}
                        landmarks={c.landmarks}
                        findings={usable ? findings : []}
                        show={showOverlay}
                        alt={`Foto ${copy.photo.angles[a]}`}
                        labelFor={labelFor}
                        simulated={an?.simulated ?? false}
                      />
                      <div className="face-body">
                        <h3>{copy.photo.angles[a]}</h3>
                        {!an || !usable ? (
                          <p className="muted small">
                            {an ? copy.result.angleQualityLow : copy.analyzing.fallback}
                          </p>
                        ) : mine.length === 0 ? (
                          <p className="muted small">{copy.result.noFindingsAngle}</p>
                        ) : (
                          <ol className="finding-list" data-testid="key-findings">
                            {mine.map((f) => {
                              const note =
                                an.observation.regions.find((x) => x.region === f.region)?.note_id || f.note;
                              return (
                                <li key={f.n} className={`sev-${f.severity}`}>
                                  <span className="num">{f.n}</span>
                                  <div>
                                    <div className="finding-title">
                                      <strong>
                                        <span
                                          className="region-dot"
                                          style={{ ['--c' as string]: REGION_COLOR[f.region] }}
                                          aria-hidden="true"
                                        />
                                        {copy.regions[f.region]} · {copy.observationTypes[f.type]}
                                      </strong>
                                      <span className={`lvl l${f.severity}`}>{levelName(f.severity)}</span>
                                    </div>
                                    <SeverityBar value={f.severity} />
                                    {f.details.length > 0 && (
                                      <p className="finding-why" data-testid="finding-details">
                                        {fill(copy.result.detailsOf, {
                                          type: copy.observationTypes[f.type],
                                          details: f.details
                                            .map((d) => copy.observationDetails[d].name.toLowerCase())
                                            .join(', '),
                                        })}
                                      </p>
                                    )}
                                    <p className="finding-note">“{note}”</p>
                                    <p className="finding-located" data-testid="finding-located">
                                      <Icon d={ICONS.pin} />
                                      {locatedCount(f, a) > 0
                                        ? fill(copy.result.located, { count: locatedCount(f, a) })
                                        : copy.result.locatedNone}
                                    </p>
                                    <p className="finding-insight">{copy.typeInsights[f.type]}</p>
                                    <span className="finding-conf">
                                      {fill(copy.result.confidence, { pct: Math.round(f.confidence * 100) })}
                                    </span>
                                  </div>
                                </li>
                              );
                            })}
                          </ol>
                        )}
                        {usable && a === 'front' && an.observation.overall.summary_id && (
                          <p className="ai-note">
                            <b>{copy.result.aiNoteLabel}:</b> {an.observation.overall.summary_id}
                          </p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </SectionBoundary>

        <SectionBoundary name="breakdown">
          {breakdown.length > 0 && (
            <section
              className="panel reveal"
              data-pdf-section
              aria-labelledby="breakdown-h"
              data-testid="breakdown"
            >
              <div>
                <h2 id="breakdown-h">
                  <Icon d={ICONS.pin} />
                  {copy.result.breakdownTitle}
                </h2>
                <p className="panel-intro">{copy.result.breakdownIntro}</p>
              </div>
              <div className="breakdown-grid">
                {breakdown.map((g) => (
                  <article className="breakdown-card" key={g.type} data-type={g.type}>
                    <div className="finding-title">
                      <h3>{copy.observationTypes[g.type]}</h3>
                      <span className={`lvl l${g.severity}`}>{levelName(g.severity)}</span>
                    </div>
                    <p className="breakdown-areas">
                      {fill(copy.result.breakdownAreas, {
                        areas: g.regions.map((x) => copy.regions[x]).join(', '),
                      })}
                    </p>
                    {g.details.length > 0 ? (
                      <ul className="detail-list">
                        {g.details.map((d) => (
                          <li key={d.key}>
                            <strong>{copy.observationDetails[d.key].name}</strong>
                            <span>{copy.observationDetails[d.key].text}</span>
                            <small>{d.regions.map((x) => copy.regions[x]).join(', ')}</small>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="small">{copy.typeInsights[g.type]}</p>
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}
        </SectionBoundary>

        <SectionBoundary name="area">
          <section className="panel reveal" data-pdf-section aria-labelledby="area-h">
            <h2 id="area-h">
              <Icon d={ICONS.chart} />
              {copy.result.areaTitle}
            </h2>
            <p className="panel-intro">{copy.result.areaIntro}</p>
            {r.photo.used && (
              <div className="table-wrap" tabIndex={0} role="region" aria-label="Tabel analisis per area">
                <table className="table area-table" data-testid="area-table">
                  <thead>
                    <tr>
                      <th scope="col">{copy.result.areaCols.region}</th>
                      <th scope="col">{copy.result.areaCols.observation}</th>
                      <th scope="col">{copy.result.areaCols.level}</th>
                      <th scope="col">{copy.result.areaCols.confidence}</th>
                      <th scope="col">{copy.result.areaCols.note}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {areaRows.map((row) => (
                      <tr key={row.region}>
                        <th scope="row">
                          <span
                            className="region-dot"
                            style={{ ['--c' as string]: REGION_COLOR[row.region] }}
                            aria-hidden="true"
                          />
                          {copy.regions[row.region]}
                        </th>
                        <td data-label={copy.result.areaCols.observation}>
                          {row.items.length > 0 ? (
                            <ul className="area-items">
                              {row.items.map((item) => (
                                <li key={item.type}>
                                  <b>{copy.observationTypes[item.type]}</b> ({levelName(item.severity)})
                                  {item.details.length > 0 && (
                                    <small>
                                      {item.details.map((d) => copy.observationDetails[d].name).join(', ')}
                                    </small>
                                  )}
                                </li>
                              ))}
                            </ul>
                          ) : row.type ? (
                            copy.observationTypes[row.type]
                          ) : (
                            copy.result.areaNotSeen
                          )}
                        </td>
                        <td data-label={copy.result.areaCols.level}>
                          {typeof row.severity === 'number' ? (
                            <span className="lvl-cell">
                              <span className={`lvl l${row.severity}`}>{levelName(row.severity)}</span>
                              <SeverityBar value={row.severity} />
                            </span>
                          ) : (
                            <span className="lvl">
                              {row.severity === 'unclear' ? copy.levels.unclear : '-'}
                            </span>
                          )}
                        </td>
                        <td className="num-cell" data-label={copy.result.areaCols.confidence}>
                          {row.confidence !== null ? `${Math.round(row.confidence * 100)}%` : '-'}
                        </td>
                        <td className="note-cell" data-label={copy.result.areaCols.note}>
                          {row.note}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <h3 className="sub-h">{copy.result.areaFromAnswers}</h3>
            <ul className="signal-list">
              {copy.questionSignals.map((label, i) => {
                const score = p.answers[i] ?? 0;
                return (
                  <li key={label}>
                    <span className="signal-label">{label.charAt(0).toUpperCase() + label.slice(1)}</span>
                    <SeverityBar value={score} />
                    <span className={`lvl l${score === 0 ? 0 : score}`}>
                      {copy.questionnaireLevels[score]}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        </SectionBoundary>

        <SectionBoundary name="summary">
          <div className="split">
            <section className="panel summary-panel reveal" data-pdf-section aria-labelledby="sum-h">
              <h2 id="sum-h">
                <Icon d={ICONS.spark} />
                {copy.result.summaryTitle}
              </h2>
              <div className="summary-text" data-testid="summary">
                {summaryParagraphs.map((t, i) => (
                  <p key={i}>{t}</p>
                ))}
              </div>
            </section>
            <section className="panel reveal" data-pdf-section aria-labelledby="next-h">
              <h2 id="next-h">
                <Icon d={ICONS.steps} />
                {copy.result.nextStepsTitle}
              </h2>
              <ol className="next-list">
                {copy.result.nextSteps.map((s, i) => (
                  <li key={i}>
                    <span className="num">{i + 1}</span>
                    <span>{s}</span>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </SectionBoundary>

        <SectionBoundary name="products">
          <section className="panel reveal" data-pdf-section aria-labelledby="reco-h">
            <h2 id="reco-h">
              <Icon d={ICONS.drop} />
              {copy.result.routineTitle}
            </h2>
            <p className="panel-intro">{fill(rec.sub, { product: firstProduct })}</p>
            <div className="products" data-testid="products">
              {r.recommendation.keys.map((k, i) => {
                const prod = p.products[k];
                if (!prod) return null;
                return (
                  <div className="product" key={k} data-sku={k} style={{ ['--d' as string]: i }}>
                    <div className="product-img">
                      {prod.image ? (
                        <img src={prod.image} alt={prod.name} />
                      ) : (
                        <ProductBottle step={PRODUCT_STEP[k]} />
                      )}
                    </div>
                    <span className="product-step">{copy.steps[PRODUCT_STEP[k]]}</span>
                    <strong>{prod.name}</strong>
                    <span>{prod.description}</span>
                  </div>
                );
              })}
            </div>
            <div className="routine">
              <div className="routine-col am">
                <h3>☀ {copy.result.morning}</h3>
                <ol className="steps">{r.routine.morning.map(stepRow)}</ol>
              </div>
              <div className="routine-col pm">
                <h3>☾ {copy.result.evening}</h3>
                <ol className="steps">{r.routine.evening.map(stepRow)}</ol>
              </div>
            </div>
            {r.routine.keepShort && <p className="small muted">{copy.result.keepShort}</p>}
          </section>
        </SectionBoundary>

        <p className="disclaimer-note" data-pdf-section data-testid="disclaimer">
          <em>{copy.result.disclaimer}</em>
        </p>
      </div>
      <div className="result-actions">
        <button
          className="btn btn-primary btn-lg btn-shine"
          onClick={p.onRecord}
          data-testid="record-outcome"
        >
          {copy.result.recordOutcome} →
        </button>
      </div>
    </div>
  );
}
