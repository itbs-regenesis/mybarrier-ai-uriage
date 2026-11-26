import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  evaluateModel,
  modelSeverity,
  percentile,
  toMarkdown,
  weightedKappa,
  type Run,
} from '../../eval/metrics';
import { mockObservation } from '@/server/ai/mock';

describe('evaluation metrics', () => {
  it('weighted kappa is 1 for perfect agreement and lower for disagreement', () => {
    expect(
      weightedKappa([
        [0, 0],
        [1, 1],
        [2, 2],
        [3, 3],
      ]),
    ).toBeCloseTo(1);
    expect(
      weightedKappa([
        [0, 3],
        [3, 0],
        [1, 2],
        [2, 1],
      ]),
    ).toBeLessThan(0);
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
  });

  it('reads model severity per region and type', () => {
    const o = mockObservation('front', 'severe');
    expect(modelSeverity(o, 'left_cheek', 'redness')).toBe(3);
    expect(modelSeverity(o, 'nose', 'redness')).toBe(0);
    expect(modelSeverity(mockObservation('left', 'severe'), 'right_cheek', 'redness')).toBeNull();
  });

  it('computes agreement, stability, poor photo safety, and cost', () => {
    const base = {
      latencyMs: 900,
      inputTokens: 2000,
      outputTokens: 500,
      thinkingTokens: 300,
      costUsd: 0.002,
      status: 'ok',
    };
    const runs: Run[] = [
      { ...base, model: 'm', photo: 'a.jpg', repeat: 0, observation: mockObservation('front', 'severe') },
      { ...base, model: 'm', photo: 'a.jpg', repeat: 1, observation: mockObservation('front', 'severe') },
      { ...base, model: 'm', photo: 'b.jpg', repeat: 0, observation: mockObservation('front', 'unusable') },
      { ...base, model: 'm', photo: 'b.jpg', repeat: 1, observation: null, status: 'invalid_json' },
    ];
    const r = evaluateModel(
      'm',
      runs,
      [
        { photo: 'a.jpg', region: 'left_cheek', type: 'redness', severity: 3 },
        { photo: 'a.jpg', region: 'chin', type: 'flaking', severity: 1 },
        { photo: 'a.jpg', region: 'nose', type: 'redness', severity: 'unclear' },
      ],
      [
        { photo: 'a.jpg', angle: 'front', quality: 'good' },
        { photo: 'b.jpg', angle: 'front', quality: 'poor' },
      ],
    );
    expect(r.schemaValidRate).toBe(0.75);
    expect(r.agreement).toMatchObject({ pairs: 2, exact: 0.5, withinOne: 1 });
    expect(r.stability.identical).toBe(1);
    expect(r.poorPhotos).toEqual({ n: 1, safeRate: 1 });
    expect(r.costUsd.total).toBeCloseTo(0.008);
    expect(toMarkdown([r], { photos: 2, repeats: 2, promptVersion: 'p', date: 'd' })).toContain(
      '| Schema validity | 75.0% |',
    );
  });
});

describe('evaluation harness guard', () => {
  it('refuses to call a paid API without AI_PROVIDER=gemini, paid tier confirmation, and --confirm-paid', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'sb-eval-'));
    mkdirSync(path.join(dir, 'photos'));
    writeFileSync(path.join(dir, 'photos', 'p1.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
    writeFileSync(path.join(dir, 'photos.csv'), 'photo,angle,quality\np1.jpg,front,good\n');
    writeFileSync(path.join(dir, 'labels.csv'), 'photo,region,type,severity\np1.jpg,chin,redness,1\n');
    const env = {
      ...process.env,
      AI_PROVIDER: 'mock',
      GEMINI_API_KEY: '',
      GEMINI_PAID_TIER_CONFIRMED: 'false',
    };
    const r = spawnSync(
      process.execPath,
      [
        'node_modules/tsx/dist/cli.mjs',
        'eval/run.ts',
        '--dir',
        dir,
        '--models',
        'a,b',
        '--repeats',
        '2',
        '--confirm-paid',
      ],
      { env, encoding: 'utf8' },
    );
    expect(r.status).toBe(2);
    expect(r.stdout).toContain('= 4 calls');
    expect(r.stderr).toContain('Refusing to call a paid API');
  }, 60_000);
});
