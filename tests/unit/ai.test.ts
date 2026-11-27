import { describe, expect, it, vi } from 'vitest';
import type { GenerateContentParameters, GenerateContentResponse } from '@google/genai';
import { buildRequest, GeminiProvider, parseResponse, type GeminiConfig } from '@/server/ai/gemini';
import { imageHash, MockProvider, mockObservation } from '@/server/ai/mock';
import { estimateCostUsd, runAnalysis, validateModelOutput } from '@/server/ai/pipeline';
import { TransientProviderError, type SkinVisionProvider } from '@/server/ai/provider';
import { NEUTRAL_REGION_NOTE } from '@/domain/blocklist';
import { REGIONS } from '@/domain/observation';

/**
 * Contract tests for the Gemini provider with fabricated SDK responses. No network, no key, no cost.
 * They pin the request shape we rely on (verified against @google/genai 3.6 types and the Gemini docs
 * read on 2026-11-26) and the parsing of the response.
 */

const CFG: GeminiConfig = {
  apiKey: 'test-key-not-real',
  model: 'gemini-3.5-flash-lite',
  mediaResolution: 'LOW',
  thinkingLevel: 'LOW',
  timeoutMs: 20000,
};
const IMAGE = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

function fakeResponse(
  text: string,
  usage = { promptTokenCount: 2100, candidatesTokenCount: 480, thoughtsTokenCount: 300 },
): GenerateContentResponse {
  return { text, usageMetadata: usage } as unknown as GenerateContentResponse;
}

describe('GeminiProvider request contract', () => {
  it('sends the model, the system prompt, structured JSON output, low media resolution, and the image inline', () => {
    const req = buildRequest(CFG, { image: IMAGE, mimeType: 'image/jpeg', angle: 'left' });
    expect(req.model).toBe('gemini-3.5-flash-lite');
    const cfg = req.config!;
    expect(cfg.responseMimeType).toBe('application/json');
    expect(cfg.mediaResolution).toBe('MEDIA_RESOLUTION_LOW');
    expect(cfg.thinkingConfig).toEqual({ thinkingLevel: 'LOW' });
    expect(String(cfg.systemInstruction)).toContain('Never diagnose');
    expect(String(cfg.systemInstruction)).toContain('unclear');
    const schema = cfg.responseJsonSchema as { properties: Record<string, unknown>; required: string[] };
    expect(Object.keys(schema.properties)).toEqual(['photo_quality', 'regions', 'overall']);
    expect(JSON.stringify(schema)).not.toContain('"const"');
    expect(JSON.stringify(schema)).not.toContain('$schema');
    const parts = (
      req.contents as { parts: { text?: string; inlineData?: { mimeType: string; data: string } }[] }[]
    )[0]!.parts;
    expect(parts[0]!.text).toContain('Angle: left');
    expect(parts[1]!.inlineData).toEqual({ mimeType: 'image/jpeg', data: IMAGE.toString('base64') });
  });

  it('does not send temperature for Gemini 3 unless configured (DECISIONS.md D020)', () => {
    expect(
      buildRequest(CFG, { image: IMAGE, mimeType: 'image/jpeg', angle: 'front' }).config!.temperature,
    ).toBeUndefined();
    expect(
      buildRequest({ ...CFG, temperature: 0 }, { image: IMAGE, mimeType: 'image/jpeg', angle: 'front' })
        .config!.temperature,
    ).toBe(0);
    expect(
      buildRequest({ ...CFG, thinkingLevel: '' }, { image: IMAGE, mimeType: 'image/jpeg', angle: 'front' })
        .config!.thinkingConfig,
    ).toBeUndefined();
  });

  it('never puts the API key into the request body', () => {
    expect(
      JSON.stringify(buildRequest(CFG, { image: IMAGE, mimeType: 'image/jpeg', angle: 'front' })),
    ).not.toContain('test-key-not-real');
  });

  it('parses text and token usage, counting thinking tokens separately', () => {
    expect(parseResponse(fakeResponse('{}'))).toEqual({
      rawText: '{}',
      usage: { inputTokens: 2100, outputTokens: 480, thinkingTokens: 300 },
    });
    expect(parseResponse({} as GenerateContentResponse)).toEqual({
      rawText: '',
      usage: { inputTokens: 0, outputTokens: 0, thinkingTokens: 0 },
    });
  });

  it('end to end with a fabricated valid response', async () => {
    const generate = vi.fn(async (_p: GenerateContentParameters) =>
      fakeResponse(JSON.stringify(mockObservation('front', 'mild'))),
    );
    const p = new GeminiProvider(CFG, generate);
    const out = await runAnalysis(
      p,
      { image: IMAGE, mimeType: 'image/jpeg', angle: 'front' },
      { deadlineMs: 5000 },
    );
    expect(out.status).toBe('ok');
    expect(out.observation!.regions).toHaveLength(8);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate.mock.calls[0]![0].config!.abortSignal).toBeInstanceOf(AbortSignal);
  });

  it('maps HTTP 429 and 5xx to a transient error (one retry), and 4xx to a final error', async () => {
    const e503 = Object.assign(new Error('unavailable'), { status: 503 });
    const flaky = vi
      .fn()
      .mockRejectedValueOnce(e503)
      .mockResolvedValueOnce(fakeResponse(JSON.stringify(mockObservation('front', 'clear'))));
    const ok = await runAnalysis(
      new GeminiProvider(CFG, flaky),
      { image: IMAGE, mimeType: 'image/jpeg', angle: 'front' },
      { deadlineMs: 10000, minRetryBudgetMs: 0 },
    );
    expect(ok.attempts.map((a) => a.status)).toEqual(['error', 'ok']);
    const e400 = Object.assign(new Error('bad request'), { status: 400 });
    const bad = vi.fn().mockRejectedValue(e400);
    const out = await runAnalysis(
      new GeminiProvider(CFG, bad),
      { image: IMAGE, mimeType: 'image/jpeg', angle: 'front' },
      { deadlineMs: 10000, minRetryBudgetMs: 0 },
    );
    expect(out.status).toBe('error');
    expect(bad).toHaveBeenCalledTimes(1);
  });
});

describe('validateModelOutput', () => {
  it('rejects invalid JSON and schema violations', () => {
    expect(validateModelOutput('{"photo_quality": tru')).toEqual({ ok: false, reason: 'invalid_json' });
    expect(validateModelOutput('{"photo_quality": {}}')).toEqual({ ok: false, reason: 'schema' });
    const o = mockObservation('front', 'mild');
    (o.regions[0]!.observations[0] as { severity: number }).severity = 7;
    expect(validateModelOutput(JSON.stringify(o))).toEqual({ ok: false, reason: 'schema' });
  });

  it('completes missing regions as not visible, drops duplicates, and clears observations of invisible regions', () => {
    const o = mockObservation('front', 'mild');
    o.regions = [o.regions[1]!, o.regions[1]!, { ...o.regions[2]!, visible: false }];
    const v = validateModelOutput(JSON.stringify(o));
    if (!v.ok) throw new Error('expected ok');
    expect(v.observation.regions.map((r) => r.region).sort()).toEqual([...REGIONS].sort());
    expect(v.observation.regions.find((r) => r.region === o.regions[2]!.region)!.observations).toEqual([]);
  });

  it('replaces diagnostic notes (blocklist) and reports them', () => {
    const o = mockObservation('front', 'severe');
    o.regions[1]!.note_id = 'Kemungkinan rosacea pada pipi kiri.';
    const v = validateModelOutput(JSON.stringify(o));
    if (!v.ok) throw new Error('expected ok');
    expect(v.observation.regions[1]!.note_id).toBe(NEUTRAL_REGION_NOTE);
    expect(v.report.terms).toContain('rosacea');
  });
});

describe('runAnalysis (retry and deadline rules)', () => {
  const ok = JSON.stringify(mockObservation('front', 'clear'));
  const provider = (fn: SkinVisionProvider['analyze']): SkinVisionProvider => ({
    name: 'mock',
    model: 'm',
    promptVersion: 'p',
    analyze: fn,
  });
  const input = { image: IMAGE, mimeType: 'image/jpeg' as const, angle: 'front' as const };
  const usage = { inputTokens: 1, outputTokens: 1, thinkingTokens: 0 };

  it('retries once on invalid JSON', async () => {
    const fn = vi
      .fn()
      .mockResolvedValueOnce({ rawText: 'nope', usage })
      .mockResolvedValueOnce({ rawText: ok, usage });
    const r = await runAnalysis(provider(fn), input, { deadlineMs: 5000, minRetryBudgetMs: 0 });
    expect(r.status).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('gives up after the second invalid JSON', async () => {
    const fn = vi.fn().mockResolvedValue({ rawText: 'nope', usage });
    const r = await runAnalysis(provider(fn), input, { deadlineMs: 5000, minRetryBudgetMs: 0 });
    expect(r).toMatchObject({ status: 'invalid_json', observation: null });
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('never retries a quality failure (unusable photo)', async () => {
    const fn = vi
      .fn()
      .mockResolvedValue({ rawText: JSON.stringify(mockObservation('front', 'unusable')), usage });
    const r = await runAnalysis(provider(fn), input, { deadlineMs: 5000, minRetryBudgetMs: 0 });
    expect(r.status).toBe('unusable');
    expect(r.observation).not.toBeNull();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('retries a transient error once but not an unknown error', async () => {
    const t = vi
      .fn()
      .mockRejectedValueOnce(new TransientProviderError('x'))
      .mockResolvedValueOnce({ rawText: ok, usage });
    expect((await runAnalysis(provider(t), input, { deadlineMs: 5000, minRetryBudgetMs: 0 })).status).toBe(
      'ok',
    );
    expect(t).toHaveBeenCalledTimes(2);
    const u = vi.fn().mockRejectedValue(new Error('boom'));
    expect((await runAnalysis(provider(u), input, { deadlineMs: 5000, minRetryBudgetMs: 0 })).status).toBe(
      'error',
    );
    expect(u).toHaveBeenCalledTimes(1);
  });

  it('waits before retrying a rate limit, within the deadline', async () => {
    const t = vi
      .fn()
      .mockRejectedValueOnce(new TransientProviderError('429'))
      .mockResolvedValueOnce({ rawText: ok, usage });
    const t0 = Date.now();
    const r = await runAnalysis(provider(t), input, {
      deadlineMs: 5000,
      minRetryBudgetMs: 0,
      retryDelayMs: 200,
    });
    expect(r.status).toBe('ok');
    expect(Date.now() - t0).toBeGreaterThanOrEqual(180);
    // No room left for a pause: the retry still runs, at once.
    const q = vi
      .fn()
      .mockRejectedValueOnce(new TransientProviderError('429'))
      .mockResolvedValueOnce({ rawText: ok, usage });
    const t1 = Date.now();
    await runAnalysis(provider(q), input, { deadlineMs: 5000, minRetryBudgetMs: 5000, retryDelayMs: 2000 });
    expect(Date.now() - t1).toBeLessThan(150);
  });

  it('stops at the hard deadline (timeout) without retrying', async () => {
    const mock = new MockProvider('timeout');
    const t0 = Date.now();
    const r = await runAnalysis(mock, input, { deadlineMs: 400 });
    expect(r.status).toBe('timeout');
    expect(r.attempts).toHaveLength(1);
    expect(Date.now() - t0).toBeLessThan(2000);
  });

  it('does not retry when the remaining budget is too small', async () => {
    const fn = vi.fn().mockResolvedValue({ rawText: 'nope', usage });
    let now = 0;
    const r = await runAnalysis(provider(fn), input, {
      deadlineMs: 5000,
      minRetryBudgetMs: 4000,
      now: () => (now += 1500),
    });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(r.status).toBe('invalid_json');
  });
});

describe('mock provider and cost', () => {
  it('is deterministic for the same image and angle and covers every scenario', async () => {
    const m = new MockProvider();
    const signal = new AbortController().signal;
    const a = await m.analyze({ image: IMAGE, mimeType: 'image/jpeg', angle: 'front', signal });
    const b = await m.analyze({ image: IMAGE, mimeType: 'image/jpeg', angle: 'front', signal });
    expect(a.rawText).toBe(b.rawText);
    expect(imageHash(IMAGE)).toBe(imageHash(Buffer.from(IMAGE)));
    for (const s of ['clear', 'mild', 'severe', 'unusable', 'low_confidence'] as const) {
      expect(validateModelOutput(JSON.stringify(mockObservation('right', s))).ok).toBe(true);
    }
    await expect(
      m.analyze({ image: IMAGE, mimeType: 'image/jpeg', angle: 'front', signal, mockScenario: 'error' }),
    ).rejects.toBeInstanceOf(TransientProviderError);
  });

  it('estimates cost from configured prices, billing thinking tokens as output', () => {
    // 2,100 input tokens at 0.30 and (480 + 300) output tokens at 2.50 per million.
    expect(
      estimateCostUsd(
        { inputTokens: 2100, outputTokens: 480, thinkingTokens: 300 },
        { inputPerMTok: 0.3, outputPerMTok: 2.5 },
      ),
    ).toBeCloseTo(0.00258, 6);
  });
});
