'use client';

import { useMemo, useRef, useState } from 'react';
import * as copy from '@/copy/id';
import { fill } from '@/copy/id';
import type { ResultPayload } from '@/domain/result';
import { buildAreaRows, buildKeyFindings, type DisplayAnalysis } from '@/domain/findings';
import { ANGLES, type Angle } from '@/domain/taxonomy';
import type { Observation } from '@/domain/observation';
import { scoreMeterPercent } from '@/domain/scoring';
import { formatDeletionCode } from '@/domain/deletionCode';
import { PRODUCT_STEP, type RoutineStep } from '@/domain/routine';
import type { Capture } from '@/lib/image';
import { Illustration } from '../Illustration';
import { PhotoOverlay } from '../PhotoOverlay';

export type ProductInfo = { key: string; name: string; description: string; image: string };

type Props = {
  result: ResultPayload;
  answers: readonly number[];
  captures: Partial<Record<Angle, Capture>>;
  analyses: Partial<Record<Angle, { observation: Observation; usable: boolean }>>;
  products: Record<string, ProductInfo>;
  storeName: string;
  deletionCode: string;
  pendingOffline: boolean;
  photoNotice: 'fallback' | 'partial' | null;
  onRecord: () => void;
  onNew: () => void;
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
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12z',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15l1.6 1-2 3.4-1.8-.8a7 7 0 0 1-2.2 1.3L14.8 22h-4l-.3-2.1a7 7 0 0 1-2.2-1.3l-1.8.8-2-3.4 1.6-1a7 7 0 0 1 0-2.6l-1.6-1 2-3.4 1.8.8a7 7 0 0 1 2.2-1.3L10.8 2h4l.3 2.1a7 7 0 0 1 2.2 1.3l1.8-.8 2 3.4-1.6 1a7 7 0 0 1 0 2.6z',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  drop: 'M12 2s-7 8-7 13a7 7 0 0 0 14 0c0-5-7-13-7-13z',
};

function levelLabel(sev: number | 'unclear' | null): { text: string; cls: string } {
  if (sev === null) return { text: copy.result.notAvailable, cls: '' };
  if (sev === 'unclear') return { text: copy.levels.unclear, cls: '' };
  return { text: copy.levels[sev as 0 | 1 | 2 | 3], cls: `l${sev}` };
}

const QUESTION_ROWS: { q: number; label: string }[] = [
  { q: 0, label: 'Rasa tertarik (tight) setelah mencuci muka' },
  { q: 1, label: 'Kemerahan, panas, gatal, atau iritasi' },
  { q: 2, label: 'Rasa perih (stinging) saat memakai produk' },
  { q: 3, label: 'Area kering, kasar, atau mengelupas' },
  { q: 4, label: 'Stres kulit belakangan ini' },
];

export function ResultView(p: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [showOverlay, setShowOverlay] = useState(true);
  const [downloadError, setDownloadError] = useState(false);
  const r = p.result;
  const profile = copy.profiles[r.finalProfile];
  const date = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'Asia/Jakarta' }).format(
    new Date(),
  );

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
  const photoAngles = ANGLES.filter((a) => p.captures[a] && p.analyses[a]);
  const hasPhotoSection = r.photo.used && photoAngles.length > 0;

  const photoSentence = !r.photo.available
    ? copy.result.questionnaireOnly
    : !r.photo.used
      ? copy.result.photoNotUsed
      : r.raisedByPhoto
        ? copy.result.raisedByPhoto
        : copy.result.photoAgrees;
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
  const [from, to] = r.routine.followUpWeeks;

  const download = async () => {
    setDownloadError(false);
    try {
      const { toPng } = await import('html-to-image');
      const url = await toPng(ref.current!, {
        pixelRatio: 2,
        backgroundColor: '#ffffff',
        cacheBust: false,
        filter: (n) => !(n instanceof HTMLElement && n.dataset.noExport === 'true'),
      });
      const a = document.createElement('a');
      a.href = url;
      a.download = `Skin_Barrier_Check_${new Date().toISOString().slice(0, 10)}.png`;
      a.click();
    } catch {
      setDownloadError(true);
    }
  };

  const stepRow = (s: RoutineStep, i: number) => {
    const prod = s.product ? p.products[s.product] : null;
    return (
      <li className="step" key={`${s.step}-${i}`}>
        {prod ? <img src={prod.image} alt="" /> : <span className="ph">{i + 1}</span>}
        <div>
          <strong>{prod ? prod.name : copy.result.genericCleanser}</strong>
          <span>
            {copy.steps[s.step]}
            {prod ? ` · ${prod.description}` : ''}
          </span>
        </div>
      </li>
    );
  };

  return (
    <div className="fade-in">
      <div className="infographic" ref={ref} data-testid="result">
        <header className="ig-header">
          <h1 tabIndex={-1}>{copy.result.title}</h1>
          <div className="sub">{fill(copy.result.dateStore, { date, store: p.storeName })}</div>
          <div className="visual-only">{copy.result.visualOnly}</div>
        </header>

        <section
          className={`profile-card ${r.finalProfile}`}
          aria-labelledby="profile-h"
          data-testid="profile-card"
          data-profile={r.finalProfile}
        >
          <Illustration
            name={`profile-${r.finalProfile}`}
            label={`Visual profil ${profile.badge}`}
            className="visual"
          />
          <div>
            <div className="badge">{copy.result.profileTitle}</div>
            <h2 id="profile-h">
              {profile.badge}: {profile.headline}
            </h2>
            <p>{profile.explanation}</p>
            <div className="meter" aria-hidden="true">
              <i style={{ width: `${scoreMeterPercent(r.questionnaireScore)}%` }} />
            </div>
          </div>
        </section>

        {(p.photoNotice || !hasPhotoSection) && (
          <p className="notice info" style={{ marginTop: 14 }} role="status" data-testid="basis-note">
            {p.photoNotice === 'fallback'
              ? copy.analyzing.fallback
              : p.photoNotice === 'partial'
                ? copy.analyzing.partial
                : photoSentence}
          </p>
        )}
        {r.doctorSuggested && (
          <p className="notice" style={{ marginTop: 14 }} role="note" data-testid="doctor-notice">
            {r.safetyPositive ? copy.safety.notice : copy.result.doctorNotice}
          </p>
        )}

        <div className="ig-grid" style={{ marginTop: 18 }}>
          {hasPhotoSection && (
            <section className="ig-panel ig-full" aria-labelledby="photos-h">
              <div className="row between">
                <h2 id="photos-h">
                  <Icon d={ICONS.search} />
                  {copy.result.photosTitle}
                </h2>
                <label className="toggle no-print" data-no-export="true">
                  <input
                    type="checkbox"
                    checked={showOverlay}
                    onChange={(e) => setShowOverlay(e.target.checked)}
                    data-testid="overlay-toggle"
                  />
                  {copy.result.overlayToggle}
                </label>
              </div>
              <div className="photos">
                {photoAngles.map((a) => {
                  const c = p.captures[a]!;
                  const mine = findings.filter((f) => f.angles.includes(a));
                  return (
                    <PhotoOverlay
                      key={a}
                      url={c.url}
                      width={c.width}
                      height={c.height}
                      angle={a}
                      landmarks={c.landmarks}
                      findings={findings}
                      show={showOverlay}
                      caption={{
                        title: copy.photo.angles[a],
                        text: mine.length
                          ? ` ${mine.map((f) => f.n).join(', ')}: ${mine.map((f) => copy.observationTypes[f.type]).join(', ')}`
                          : ` ${copy.result.noFindings}`,
                      }}
                    />
                  );
                })}
              </div>
              <p className="small muted" style={{ marginBottom: 0 }}>
                {copy.result.overlayHint}
              </p>
            </section>
          )}

          {hasPhotoSection && (
            <section className="ig-panel" aria-labelledby="kf-h">
              <h2 id="kf-h">
                <Icon d={ICONS.list} />
                {copy.result.keyFindingsTitle}
              </h2>
              {findings.length ? (
                <ol className="findings" data-testid="key-findings">
                  {findings.map((f) => (
                    <li key={f.n}>
                      <span className="num">{f.n}</span>
                      <div>
                        <strong>
                          {copy.regions[f.region]}: {copy.observationTypes[f.type]} (
                          {copy.levels[f.severity as 1 | 2 | 3]})
                        </strong>
                        <div className="small muted">{f.note}</div>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p>{copy.result.noFindings}</p>
              )}
            </section>
          )}

          <section className={`ig-panel ${hasPhotoSection ? '' : 'ig-full'}`} aria-labelledby="area-h">
            <h2 id="area-h">
              <Icon d={ICONS.chart} />
              {copy.result.areaTitle}
            </h2>
            <div
              className="table-wrap"
              tabIndex={0}
              role="region"
              aria-label="Tabel, geser untuk melihat semua kolom"
            >
              <table className="table" data-testid="area-table">
                <thead>
                  <tr>
                    <th scope="col">{copy.result.areaCols.region}</th>
                    <th scope="col">{copy.result.areaCols.observation}</th>
                    <th scope="col">{copy.result.areaCols.level}</th>
                    <th scope="col">{copy.result.areaCols.basis}</th>
                  </tr>
                </thead>
                <tbody>
                  {QUESTION_ROWS.map(({ q, label }) => {
                    const score = p.answers[q] ?? 0;
                    const lv = score === 0 ? { text: 'Jarang', cls: 'l0' } : levelLabel(score);
                    return (
                      <tr key={`q${q}`}>
                        <td>Keseluruhan wajah</td>
                        <td>{label}</td>
                        <td>
                          <span className={`lvl ${lv.cls}`}>{lv.text}</span>
                        </td>
                        <td>{copy.result.basisQuestionnaire}</td>
                      </tr>
                    );
                  })}
                  {hasPhotoSection &&
                    areaRows
                      .filter((row) => row.type !== null)
                      .map((row) => {
                        const lv = levelLabel(row.severity);
                        return (
                          <tr key={row.region}>
                            <td>{copy.regions[row.region]}</td>
                            <td>{row.type ? copy.observationTypes[row.type] : ''}</td>
                            <td>
                              <span className={`lvl ${lv.cls}`}>{lv.text}</span>
                            </td>
                            <td>{copy.result.basisPhoto}</td>
                          </tr>
                        );
                      })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="ig-panel ig-full" aria-labelledby="cmp-h">
            <h2 id="cmp-h">
              <Icon d={ICONS.list} />
              {copy.result.comparisonTitle}
            </h2>
            <div
              className="table-wrap"
              tabIndex={0}
              role="region"
              aria-label="Tabel, geser untuk melihat semua kolom"
            >
              <table className="table" data-testid="comparison-table">
                <thead>
                  <tr>
                    <th scope="col">{copy.result.comparisonCols.aspect}</th>
                    <th scope="col">{copy.result.comparisonCols.questionnaire}</th>
                    <th scope="col">{copy.result.comparisonCols.photo}</th>
                    <th scope="col">{copy.result.comparisonCols.final}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">{copy.result.comparisonRows.profile}</th>
                    <td>{copy.profiles[r.questionnaireProfile].badge}</td>
                    <td>
                      {!r.photo.available
                        ? copy.result.notAvailable
                        : !r.photo.used
                          ? 'Tidak digunakan'
                          : r.raisedByPhoto
                            ? 'Indikasi tambahan (+1 tingkat)'
                            : 'Tidak mengubah profil'}
                    </td>
                    <td>
                      <strong>{profile.badge}</strong>
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">{copy.result.comparisonRows.score}</th>
                    <td>{fill(copy.result.scoreValue, { score: r.questionnaireScore })}</td>
                    <td>
                      {r.photo.used
                        ? `${r.photo.barrierFindings.length} area dengan indikasi`
                        : copy.result.notAvailable}
                    </td>
                    <td>{fill(copy.result.scoreValue, { score: r.questionnaireScore })}</td>
                  </tr>
                  <tr>
                    <th scope="row">{copy.result.comparisonRows.concern}</th>
                    <td>{copy.concerns[r.concern]}</td>
                    <td>
                      {r.photo.used && r.photo.finding
                        ? copy.findings[r.photo.finding]
                        : copy.result.notAvailable}
                    </td>
                    <td>{copy.concerns[r.concern]}</td>
                  </tr>
                  <tr>
                    <th scope="row">{copy.result.comparisonRows.basis}</th>
                    <td>{copy.result.basisQuestionnaire}</td>
                    <td>{r.photo.used ? copy.result.basisPhoto : copy.result.notAvailable}</td>
                    <td>{copy.result.basisLabels[r.basis]}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section className="ig-panel" aria-labelledby="imp-h">
            <h2 id="imp-h">
              <Icon d={ICONS.chat} />
              {copy.result.impressionTitle}
            </h2>
            <p style={{ margin: 0 }} data-testid="impression">
              {profile.explanation} {photoSentence} {findingExplanation}
            </p>
          </section>

          <section className="ig-panel" aria-labelledby="next-h">
            <h2 id="next-h">
              <Icon d={ICONS.gear} />
              {copy.result.nextStepsTitle}
            </h2>
            <ol className="findings">
              {copy.result.nextSteps.map((s, i) => (
                <li key={i}>
                  <span className="num">{i + 1}</span>
                  <span>{fill(s, { from, to })}</span>
                </li>
              ))}
            </ol>
          </section>

          <section className="ig-panel ig-full" aria-labelledby="reco-h">
            <h2 id="reco-h">
              <Icon d={ICONS.drop} />
              {copy.result.routineTitle}
            </h2>
            <p className="muted" style={{ marginTop: 0 }}>
              {fill(rec.sub, { product: firstProduct })}
            </p>
            <div className="products" data-testid="products">
              {r.recommendation.keys.map((k) => {
                const prod = p.products[k];
                if (!prod) return null;
                return (
                  <div className="product" key={k} data-sku={k}>
                    <img src={prod.image} alt={prod.name} />
                    <strong>{prod.name}</strong>
                    <span>{prod.description}</span>
                    <span className="small">{copy.steps[PRODUCT_STEP[k]]}</span>
                  </div>
                );
              })}
            </div>
            <div className="routine">
              <div>
                <h3>{copy.result.morning}</h3>
                <ol className="steps">{r.routine.morning.map(stepRow)}</ol>
              </div>
              <div>
                <h3>{copy.result.evening}</h3>
                <ol className="steps">{r.routine.evening.map(stepRow)}</ol>
              </div>
            </div>
            {r.routine.keepShort && <p className="small">{copy.result.keepShort}</p>}
            <div className="card-soft" style={{ marginTop: 12, background: '#fff' }}>
              <strong className="small">{copy.result.daTipTitle}</strong>
              <p className="small" style={{ margin: '4px 0 0' }}>
                {rec.tip}
              </p>
            </div>
          </section>

          <section className="ig-panel ig-full" aria-labelledby="tl-h">
            <h2 id="tl-h">
              <Icon d={ICONS.clock} />
              {copy.result.timelineTitle}
            </h2>
            <div className="timeline">
              {copy.result.timeline.map((t, i) => (
                <div key={i} className={i === 0 ? 'now' : ''}>
                  {fill(t, { from, to })}
                </div>
              ))}
            </div>
          </section>
        </div>

        <footer className="disclaimer" data-testid="disclaimer">
          <span>{copy.result.disclaimer}</span>
          <span>
            {copy.result.deletionCode.split('{code}')[0]}
            <span className="code" data-testid="deletion-code">
              {formatDeletionCode(p.deletionCode)}
            </span>
            <br />
            <span className="small">{copy.result.deletionHint}</span>
          </span>
        </footer>
      </div>

      {p.pendingOffline && (
        <p className="notice info" role="status" style={{ marginTop: 12 }}>
          {copy.result.pendingOffline}
        </p>
      )}
      {downloadError && (
        <p className="notice" role="alert" style={{ marginTop: 12 }}>
          {copy.result.downloadFailed}
        </p>
      )}
      <div className="result-actions no-print">
        <div className="shell row" style={{ justifyContent: 'center' }}>
          <button className="btn btn-secondary" onClick={download} data-testid="download-png">
            {copy.result.download}
          </button>
          <button className="btn btn-secondary" onClick={() => window.print()}>
            {copy.result.print}
          </button>
          <button className="btn btn-primary" onClick={p.onRecord} data-testid="record-outcome">
            {copy.result.recordOutcome}
          </button>
          <button className="btn btn-ghost" onClick={p.onNew} data-testid="new-consultation">
            {copy.result.newConsultation}
          </button>
        </div>
      </div>
    </div>
  );
}
