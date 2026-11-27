import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  GoogleGenAI,
  MediaResolution,
  ThinkingLevel,
  type GenerateContentParameters,
  type GenerateContentResponse,
} from '@google/genai';
import { observationJsonSchema } from '@/domain/observation';
import {
  PROMPT_VERSION,
  TransientProviderError,
  type AnalyzeInput,
  type ProviderResult,
  type SkinVisionProvider,
} from './provider';

/**
 * Gemini provider (official @google/genai SDK, generateContent with structured JSON output).
 * Verified against the SDK types in node_modules and the Gemini docs read on 2026-11-26
 * (DECISIONS.md D017 to D022). No real call is made unless the owner enables it.
 */

export type GeminiConfig = {
  apiKey: string;
  model: string;
  mediaResolution: 'LOW' | 'MEDIUM' | 'HIGH';
  thinkingLevel: '' | 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH';
  /** Only sent when set; Gemini 3 and later treat temperature as deprecated (D020). */
  temperature?: number;
  timeoutMs: number;
};

/** The part of the SDK client we use; injectable for contract tests. */
export type GenerateFn = (params: GenerateContentParameters) => Promise<GenerateContentResponse>;

let promptCache: string | null = null;
export function loadSystemPrompt(): string {
  promptCache ??= readFileSync(path.join(process.cwd(), 'prompts', `${PROMPT_VERSION}.md`), 'utf8');
  return promptCache;
}

export function buildRequest(
  cfg: GeminiConfig,
  input: Pick<AnalyzeInput, 'image' | 'mimeType' | 'angle'>,
  signal?: AbortSignal,
): GenerateContentParameters {
  const config: GenerateContentParameters['config'] = {
    systemInstruction: loadSystemPrompt(),
    responseMimeType: 'application/json',
    responseJsonSchema: observationJsonSchema(),
    mediaResolution: MediaResolution[`MEDIA_RESOLUTION_${cfg.mediaResolution}`],
    httpOptions: { timeout: cfg.timeoutMs },
  };
  if (cfg.thinkingLevel) config.thinkingConfig = { thinkingLevel: ThinkingLevel[cfg.thinkingLevel] };
  if (cfg.temperature !== undefined) config.temperature = cfg.temperature;
  if (signal) config.abortSignal = signal;
  return {
    model: cfg.model,
    contents: [
      {
        role: 'user',
        parts: [
          { text: `Angle: ${input.angle}. Return the JSON observation for this photo.` },
          { inlineData: { mimeType: input.mimeType, data: input.image.toString('base64') } },
        ],
      },
    ],
    config,
  };
}

export function parseResponse(res: GenerateContentResponse): ProviderResult {
  const u = res.usageMetadata;
  return {
    rawText: res.text ?? '',
    usage: {
      inputTokens: u?.promptTokenCount ?? 0,
      outputTokens: u?.candidatesTokenCount ?? 0,
      thinkingTokens: u?.thoughtsTokenCount ?? 0,
    },
  };
}

function isTransient(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  if (typeof status === 'number') return status === 429 || status >= 500;
  const msg = err instanceof Error ? err.message : '';
  return /fetch failed|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket|network/i.test(msg);
}

export class GeminiProvider implements SkinVisionProvider {
  readonly name = 'gemini' as const;
  readonly promptVersion = PROMPT_VERSION;
  private readonly generate: GenerateFn;

  constructor(
    private readonly cfg: GeminiConfig,
    generate?: GenerateFn,
  ) {
    if (generate) this.generate = generate;
    else {
      const client = new GoogleGenAI({ apiKey: cfg.apiKey });
      this.generate = (p) => client.models.generateContent(p);
    }
  }

  get model(): string {
    return this.cfg.model;
  }

  async analyze(input: AnalyzeInput): Promise<ProviderResult> {
    try {
      return parseResponse(await this.generate(buildRequest(this.cfg, input, input.signal)));
    } catch (err) {
      if (input.signal.aborted) throw err;
      if (isTransient(err))
        throw new TransientProviderError(err instanceof Error ? err.message : 'transient');
      throw err;
    }
  }
}
