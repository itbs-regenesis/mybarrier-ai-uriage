import { DETAILS_BY_TYPE } from '@/domain/taxonomy';
import type { Angle, Observation, ObservationType, RegionKey } from '@/domain/observation';
import {
  PROMPT_VERSION,
  TransientProviderError,
  type AnalyzeInput,
  type MockScenario,
  type ProviderResult,
  type SkinVisionProvider,
} from './provider';

/**
 * Deterministic mock provider (prompt section 9). Seeded by the angle and a simple hash of the image,
 * so the same photo always gives the same observation. Covers every severity and failure mode:
 * clear, mild, severe, unusable photo, low confidence, invalid JSON, timeout, and transient error.
 */

/** FNV-1a over a sample of the bytes: fast and stable, not a security hash. */
export function imageHash(buf: Buffer): number {
  let h = 0x811c9dc5;
  const step = Math.max(1, Math.floor(buf.length / 4096));
  for (let i = 0; i < buf.length; i += step) {
    h ^= buf[i]!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

const VISIBLE: Record<Angle, RegionKey[]> = {
  front: [
    'forehead',
    'left_cheek',
    'right_cheek',
    'nose',
    'chin',
    'perioral',
    'under_eye_left',
    'under_eye_right',
  ],
  left: ['left_cheek', 'under_eye_left', 'forehead', 'nose', 'chin', 'perioral'],
  right: ['right_cheek', 'under_eye_right', 'forehead', 'nose', 'chin', 'perioral'],
};

const ALL_REGIONS: RegionKey[] = [
  'forehead',
  'left_cheek',
  'right_cheek',
  'nose',
  'chin',
  'perioral',
  'under_eye_left',
  'under_eye_right',
];

const NOTES: Record<ObservationType, string> = {
  redness: 'Tampak kemerahan pada area ini.',
  flaking: 'Tampak serpihan halus kulit kering pada area ini.',
  dryness_texture: 'Tekstur kulit tampak sedikit kering.',
  shine_oiliness: 'Area ini tampak sedikit berkilap.',
  blemish: 'Tampak beberapa titik kecil pada area ini.',
  dark_spot: 'Tampak area dengan warna lebih gelap.',
  dullness: 'Area ini tampak sedikit kusam.',
  pores: 'Pori-pori tampak lebih jelas di area ini.',
  none: 'Tidak tampak tanda khusus pada area ini.',
  unclear: 'Area ini kurang jelas untuk dinilai.',
};

type Plan = Partial<Record<RegionKey, { type: ObservationType; severity: number }>>;

const PLANS: Record<'clear' | 'mild' | 'severe', Plan> = {
  clear: { nose: { type: 'shine_oiliness', severity: 1 } },
  mild: {
    left_cheek: { type: 'redness', severity: 1 },
    right_cheek: { type: 'dryness_texture', severity: 1 },
    nose: { type: 'shine_oiliness', severity: 1 },
    chin: { type: 'redness', severity: 2 },
  },
  severe: {
    left_cheek: { type: 'redness', severity: 3 },
    right_cheek: { type: 'redness', severity: 2 },
    chin: { type: 'flaking', severity: 2 },
    perioral: { type: 'dryness_texture', severity: 2 },
    forehead: { type: 'shine_oiliness', severity: 1 },
  },
};

export function mockObservation(
  angle: Angle,
  scenario: 'clear' | 'mild' | 'severe' | 'unusable' | 'low_confidence',
): Observation {
  if (scenario === 'unusable') {
    return {
      photo_quality: { usable: false, issues: ['too_dark', 'blurry'], confidence: 0.9 },
      regions: ALL_REGIONS.map((region) => ({
        region,
        visible: false,
        observations: [],
        note_id: NOTES.unclear,
      })),
      overall: { summary_id: 'Foto kurang jelas untuk dinilai.', confidence: 0.3 },
    };
  }
  const plan = scenario === 'low_confidence' ? PLANS.mild : PLANS[scenario];
  const conf = scenario === 'low_confidence' ? 0.45 : 0.82;
  const visible = VISIBLE[angle];
  return {
    photo_quality: { usable: true, issues: [], confidence: conf },
    regions: ALL_REGIONS.map((region) => {
      if (!visible.includes(region))
        return { region, visible: false, observations: [], note_id: NOTES.unclear };
      const p = plan[region];
      const ob = p ?? { type: 'none' as const, severity: 0 };
      return {
        region,
        visible: true,
        observations: [
          {
            type: ob.type,
            severity: ob.severity,
            confidence: conf,
            details: DETAILS_BY_TYPE[ob.type].slice(0, 1),
          },
        ],
        note_id: NOTES[ob.type],
      };
    }),
    overall: {
      summary_id:
        scenario === 'clear'
          ? 'Secara visual kulit tampak cukup merata pada foto ini.'
          : 'Tampak beberapa area kemerahan dan tekstur kering pada foto ini.',
      confidence: conf,
    },
  };
}

/** Small seeded PRNG (mulberry32): the same photo always gives the same simulation. */
function rng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** Plausible finding types per region for the simulation. */
const CANDIDATES: Record<RegionKey, ObservationType[]> = {
  forehead: ['shine_oiliness', 'blemish', 'dryness_texture', 'dullness'],
  left_cheek: ['redness', 'blemish', 'dark_spot', 'pores'],
  right_cheek: ['redness', 'blemish', 'dark_spot', 'dryness_texture'],
  nose: ['shine_oiliness', 'blemish', 'pores'],
  chin: ['blemish', 'redness', 'flaking'],
  perioral: ['dryness_texture', 'redness', 'flaking'],
  under_eye_left: ['dullness', 'dryness_texture', 'dark_spot'],
  under_eye_right: ['dullness', 'dryness_texture', 'dark_spot'],
};

const LEVEL_WORD = ['', 'ringan', 'sedang', 'cukup jelas'];

/**
 * Varied simulation for the "auto" scenario (D085): two to five findings over the visible regions,
 * seeded by the photo, so repeated demos differ. It never returns locations: the result page marks
 * the analysis as a simulation and places illustrative markers itself.
 */
export function mockVariedObservation(angle: Angle, seed: number): Observation {
  const rand = rng(seed);
  const visible = VISIBLE[angle].filter((r) => CANDIDATES[r]);
  const count = 2 + Math.floor(rand() * 4);
  const chosen = new Map<RegionKey, { type: ObservationType; severity: number; confidence: number }>();
  for (let i = 0; i < count * 3 && chosen.size < Math.min(count, visible.length); i++) {
    const region = visible[Math.floor(rand() * visible.length)]!;
    if (chosen.has(region)) continue;
    const types = CANDIDATES[region];
    const roll = rand();
    chosen.set(region, {
      type: types[Math.floor(rand() * types.length)]!,
      severity: roll < 0.45 ? 1 : roll < 0.85 ? 2 : 3,
      confidence: Math.round((0.66 + rand() * 0.26) * 100) / 100,
    });
  }
  return {
    photo_quality: { usable: true, issues: [], confidence: 0.86 },
    regions: ALL_REGIONS.map((region) => {
      if (!VISIBLE[angle].includes(region))
        return { region, visible: false, observations: [], note_id: NOTES.unclear };
      const c = chosen.get(region);
      if (!c)
        return {
          region,
          visible: true,
          observations: [{ type: 'none' as const, severity: 0, confidence: 0.8 }],
          note_id: NOTES.none,
        };
      return {
        region,
        visible: true,
        observations: [
          {
            type: c.type,
            severity: c.severity,
            confidence: c.confidence,
            // One or two details of the category, fixed by the severity so the same photo repeats exactly.
            details: DETAILS_BY_TYPE[c.type].slice(0, c.severity > 1 ? 2 : 1),
          },
        ],
        note_id: `${NOTES[c.type].replace(/\.$/, '')}, tingkat ${LEVEL_WORD[c.severity]}.`,
      };
    }),
    overall: {
      summary_id: `Simulasi: tampak ${chosen.size} area yang perlu perhatian pada foto ini.`,
      confidence: 0.86,
    },
  };
}

export class MockProvider implements SkinVisionProvider {
  readonly name = 'mock' as const;
  readonly model = 'mock-deterministic-v1';
  readonly promptVersion = PROMPT_VERSION;

  constructor(private readonly defaultScenario: MockScenario = 'auto') {}

  async analyze(input: AnalyzeInput): Promise<ProviderResult> {
    const scenario =
      input.mockScenario && input.mockScenario !== 'auto' ? input.mockScenario : this.defaultScenario;
    const usage = { inputTokens: 1800, outputTokens: 520, thinkingTokens: 0 };
    await delay(150, input.signal);
    if (scenario === 'timeout') {
      return new Promise<never>((_, reject) => {
        input.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), {
          once: true,
        });
      });
    }
    if (scenario === 'error') throw new TransientProviderError('mock transient error');
    if (scenario === 'invalid_json') return { rawText: '{"photo_quality": {"usable": tru', usage };
    if (scenario === 'auto')
      return {
        rawText: JSON.stringify(mockVariedObservation(input.angle, imageHash(input.image))),
        usage,
      };
    return { rawText: JSON.stringify(mockObservation(input.angle, scenario)), usage };
  }
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true },
    );
  });
}
