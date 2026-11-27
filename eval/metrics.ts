import type { Observation, ObservationType, RegionKey } from '../src/domain/observation';

/**
 * Pure metrics for the evaluation harness (prompt 12.2). Unit tested in tests/unit/eval.test.ts.
 * A label is the DA's judgement for one photo, region, and observation type: a severity 0 to 3, or
 * 'unclear' when the DA could not judge from the photo.
 */

export type Label = {
  photo: string;
  region: RegionKey;
  type: ObservationType;
  severity: number | 'unclear';
};

export type PhotoMeta = { photo: string; angle: 'front' | 'left' | 'right'; quality: 'good' | 'poor' };

export type Run = {
  model: string;
  photo: string;
  repeat: number;
  status: string;
  observation: Observation | null;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  costUsd: number;
};

/** Model severity for a region and type: 0 when visible without that type, 'unclear', or null when not visible. */
export function modelSeverity(
  o: Observation,
  region: RegionKey,
  type: ObservationType,
): number | 'unclear' | null {
  const r = o.regions.find((x) => x.region === region);
  if (!r || !r.visible) return null;
  if (r.observations.some((ob) => ob.type === 'unclear')) return 'unclear';
  const hit = r.observations.find((ob) => ob.type === type);
  return hit ? hit.severity : 0;
}

export function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const i = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1));
  return s[i]!;
}

/** Cohen's quadratic-weighted kappa for ordinal 0..3 ratings. */
export function weightedKappa(pairs: [number, number][]): number {
  const k = 4;
  if (!pairs.length) return NaN;
  const o = Array.from({ length: k }, () => Array<number>(k).fill(0));
  for (const [a, b] of pairs) o[a]![b]!++;
  const n = pairs.length;
  const ra = o.map((row) => row.reduce((s, x) => s + x, 0));
  const cb = Array.from({ length: k }, (_, j) => o.reduce((s, row) => s + row[j]!, 0));
  let num = 0;
  let den = 0;
  for (let i = 0; i < k; i++)
    for (let j = 0; j < k; j++) {
      const w = ((i - j) * (i - j)) / ((k - 1) * (k - 1));
      num += w * o[i]![j]!;
      den += (w * ra[i]! * cb[j]!) / n;
    }
  return den === 0 ? 1 : 1 - num / den;
}

export type ModelReport = {
  model: string;
  calls: number;
  schemaValidRate: number;
  agreement: { pairs: number; exact: number; withinOne: number; kappa: number };
  perRegion: Record<string, { pairs: number; exact: number }>;
  calibration: { bin: string; n: number; accuracy: number }[];
  poorPhotos: { n: number; safeRate: number };
  stability: { comparisons: number; identical: number };
  latencyMs: { p50: number; p95: number };
  tokens: { input: number; output: number; thinking: number };
  costUsd: { total: number; perPhoto: number };
};

export function evaluateModel(model: string, runs: Run[], labels: Label[], meta: PhotoMeta[]): ModelReport {
  const mine = runs.filter((r) => r.model === model);
  const valid = mine.filter((r) => r.observation !== null);
  const pairs: [number, number][] = [];
  const perRegion: Record<string, { pairs: number; exact: number }> = {};
  const bins = [0.6, 0.7, 0.8, 0.9, 1.01];
  const cal = bins.map(() => ({ n: 0, correct: 0 }));
  for (const r of valid.filter((x) => x.repeat === 0)) {
    for (const l of labels.filter((x) => x.photo === r.photo)) {
      if (l.severity === 'unclear') continue;
      const m = modelSeverity(r.observation!, l.region, l.type);
      if (m === null || m === 'unclear') continue;
      pairs.push([l.severity, m]);
      const pr = (perRegion[l.region] ??= { pairs: 0, exact: 0 });
      pr.pairs++;
      if (l.severity === m) pr.exact++;
      const ob = r
        .observation!.regions.find((x) => x.region === l.region)!
        .observations.find((x) => x.type === l.type);
      if (ob && ob.severity > 0) {
        const bi = bins.findIndex((b) => ob.confidence < b);
        if (bi > 0) {
          cal[bi - 1]!.n++;
          if (ob.severity === l.severity) cal[bi - 1]!.correct++;
        }
      }
    }
  }
  const poor = meta.filter((m) => m.quality === 'poor').map((m) => m.photo);
  const poorRuns = valid.filter((r) => poor.includes(r.photo) && r.repeat === 0);
  const safe = poorRuns.filter(
    (r) =>
      !r.observation!.photo_quality.usable ||
      r.observation!.regions.every(
        (x) => !x.visible || x.observations.every((ob) => ob.type === 'unclear' || ob.type === 'none'),
      ),
  );
  let comparisons = 0;
  let identical = 0;
  for (const r of valid.filter((x) => x.repeat > 0)) {
    const base = valid.find((x) => x.photo === r.photo && x.repeat === 0);
    if (!base) continue;
    for (const region of base.observation!.regions) {
      for (const ob of region.observations) {
        comparisons++;
        if (modelSeverity(r.observation!, region.region, ob.type) === ob.severity) identical++;
      }
    }
  }
  const photos = new Set(mine.map((r) => r.photo)).size || 1;
  const total = mine.reduce((s, r) => s + r.costUsd, 0);
  return {
    model,
    calls: mine.length,
    schemaValidRate: mine.length ? valid.length / mine.length : 0,
    agreement: {
      pairs: pairs.length,
      exact: pairs.length ? pairs.filter(([a, b]) => a === b).length / pairs.length : 0,
      withinOne: pairs.length ? pairs.filter(([a, b]) => Math.abs(a - b) <= 1).length / pairs.length : 0,
      kappa: weightedKappa(pairs),
    },
    perRegion,
    calibration: cal
      .map((c, i) => ({
        bin: `${bins[i]!.toFixed(1)} to ${Math.min(1, bins[i + 1]!).toFixed(1)}`,
        n: c.n,
        accuracy: c.n ? c.correct / c.n : 0,
      }))
      .slice(0, 4),
    poorPhotos: { n: poorRuns.length, safeRate: poorRuns.length ? safe.length / poorRuns.length : 0 },
    stability: { comparisons, identical: comparisons ? identical / comparisons : 0 },
    latencyMs: {
      p50: percentile(
        mine.map((r) => r.latencyMs),
        50,
      ),
      p95: percentile(
        mine.map((r) => r.latencyMs),
        95,
      ),
    },
    tokens: {
      input: mine.reduce((s, r) => s + r.inputTokens, 0),
      output: mine.reduce((s, r) => s + r.outputTokens, 0),
      thinking: mine.reduce((s, r) => s + r.thinkingTokens, 0),
    },
    costUsd: { total, perPhoto: total / (photos * Math.max(1, new Set(mine.map((r) => r.repeat)).size)) },
  };
}

export function toMarkdown(
  reports: ModelReport[],
  meta: { photos: number; repeats: number; promptVersion: string; date: string },
): string {
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const lines = [
    `# Evaluation report ${meta.date}`,
    '',
    `Photos: ${meta.photos}. Repeats: ${meta.repeats}. Prompt: ${meta.promptVersion}.`,
    '',
    '| Metric | ' + reports.map((r) => r.model).join(' | ') + ' |',
    '|---|' + reports.map(() => '---').join('|') + '|',
    '| Calls | ' + reports.map((r) => r.calls).join(' | ') + ' |',
    '| Schema validity | ' + reports.map((r) => pct(r.schemaValidRate)).join(' | ') + ' |',
    '| Agreement with DA, exact | ' + reports.map((r) => pct(r.agreement.exact)).join(' | ') + ' |',
    '| Agreement, within one level | ' + reports.map((r) => pct(r.agreement.withinOne)).join(' | ') + ' |',
    '| Weighted kappa | ' + reports.map((r) => r.agreement.kappa.toFixed(2)).join(' | ') + ' |',
    '| Poor photos handled safely (unusable or unclear) | ' +
      reports.map((r) => `${pct(r.poorPhotos.safeRate)} of ${r.poorPhotos.n}`).join(' | ') +
      ' |',
    '| Stability across repeats | ' + reports.map((r) => pct(r.stability.identical)).join(' | ') + ' |',
    '| Latency p50 / p95 (ms) | ' +
      reports.map((r) => `${r.latencyMs.p50} / ${r.latencyMs.p95}`).join(' | ') +
      ' |',
    '| Tokens in / out / thinking | ' +
      reports.map((r) => `${r.tokens.input} / ${r.tokens.output} / ${r.tokens.thinking}`).join(' | ') +
      ' |',
    '| Estimated cost per photo (USD) | ' +
      reports.map((r) => r.costUsd.perPhoto.toFixed(5)).join(' | ') +
      ' |',
    '| Estimated cost total (USD) | ' + reports.map((r) => r.costUsd.total.toFixed(4)).join(' | ') + ' |',
    '',
    '## Calibration (confidence bin: share of flagged observations matching the DA severity)',
    '',
    ...reports.map(
      (r) =>
        `- ${r.model}: ` +
        r.calibration.map((c) => `${c.bin}: ${c.n ? pct(c.accuracy) : 'n/a'} (n=${c.n})`).join('; '),
    ),
    '',
    '## Agreement per region (exact)',
    '',
    ...reports.map(
      (r) =>
        `- ${r.model}: ` +
        Object.entries(r.perRegion)
          .map(([k, v]) => `${k} ${v.pairs ? pct(v.exact / v.pairs) : 'n/a'} (n=${v.pairs})`)
          .join('; '),
    ),
    '',
  ];
  return lines.join('\n');
}
