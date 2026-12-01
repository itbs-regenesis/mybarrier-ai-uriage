import type { Angle } from '@/domain/observation';

/** Input for one analysis call. The image is a downscaled JPEG held in memory only. */
export type AnalyzeInput = {
  image: Buffer;
  mimeType: 'image/jpeg';
  angle: Angle;
  signal: AbortSignal;
  /** Test-only scenario selector, honoured by the mock provider only. */
  mockScenario?: MockScenario;
};

export type TokenUsage = { inputTokens: number; outputTokens: number; thinkingTokens: number };

/** What a provider returns: raw model text (validated by the caller) and token usage. */
export type ProviderResult = { rawText: string; usage: TokenUsage };

export interface SkinVisionProvider {
  readonly name: 'mock' | 'gemini';
  readonly model: string;
  readonly promptVersion: string;
  analyze(input: AnalyzeInput): Promise<ProviderResult>;
}

export const MOCK_SCENARIOS = [
  'auto',
  'clear',
  'mild',
  'severe',
  'unusable',
  'low_confidence',
  'invalid_json',
  'timeout',
  'error',
] as const;
export type MockScenario = (typeof MOCK_SCENARIOS)[number];

/** A transient failure that deserves one retry (network, 5xx, rate limit at the provider). */
export class TransientProviderError extends Error {
  override readonly name = 'TransientProviderError';
}

/**
 * v2 (D085): per-finding location boxes. v3 (D092): skin-only and type rules. v4 (D093): banned words and
 * positive notes for clean regions. v5 (D102): thorough scan, every instance with its own box, mild
 * findings included. v6 (D107): side photos assess every visible region, the near cheek with extra care.
 * v7 (D114): spot decision rules (red, pink, raised, or white-centred spots are blemishes; dark_spot only
 * for flat brown or grey), redness around clustered blemishes, a seven-item checklist per region, blemish
 * severity by count, and a final self-check.
 * Older versions stay in prompts/ for the record.
 */
export const PROMPT_VERSION = 'skin_observation.v7';
