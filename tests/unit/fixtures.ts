import type { Observation, RegionKey, ObservationType } from '@/domain/observation';
import type { ObservationDetail } from '@/domain/taxonomy';
import type { AngleAnalysis } from '@/domain/photoSignal';

type Obs = {
  region: RegionKey;
  type: ObservationType;
  severity: 0 | 1 | 2 | 3;
  confidence?: number;
  visible?: boolean;
  details?: ObservationDetail[];
};

export function makeObservation(
  items: Obs[],
  opts: { usable?: boolean; quality?: number; overall?: number; notes?: string } = {},
): Observation {
  const byRegion = new Map<RegionKey, Obs[]>();
  for (const i of items) byRegion.set(i.region, [...(byRegion.get(i.region) ?? []), i]);
  return {
    photo_quality: { usable: opts.usable ?? true, issues: [], confidence: opts.quality ?? 0.9 },
    regions: [...byRegion.entries()].map(([region, list]) => ({
      region,
      visible: list[0]!.visible ?? true,
      observations: list.map((o) => ({
        type: o.type,
        severity: o.severity,
        confidence: o.confidence ?? 0.85,
        ...(o.details ? { details: o.details } : {}),
      })),
      note_id: opts.notes ?? 'Tampak sedikit kemerahan pada area ini.',
    })),
    overall: {
      summary_id: 'Observasi visual menunjukkan beberapa area kemerahan ringan.',
      confidence: opts.overall ?? 0.85,
    },
  };
}

export function front(
  items: Obs[],
  opts: Parameters<typeof makeObservation>[1] & { client?: boolean } = {},
): AngleAnalysis {
  return {
    angle: 'front',
    clientQualityPassed: opts.client ?? true,
    observation: makeObservation(items, opts),
  };
}

export function side(
  angle: 'left' | 'right',
  items: Obs[],
  opts: Parameters<typeof makeObservation>[1] = {},
): AngleAnalysis {
  return { angle, clientQualityPassed: true, observation: makeObservation(items, opts) };
}
