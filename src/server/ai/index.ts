import { env } from '../env';
import { GeminiProvider } from './gemini';
import { MockProvider } from './mock';
import type { SkinVisionProvider } from './provider';

let instance: SkinVisionProvider | null = null;

/** The configured provider: `mock` by default; `gemini` only with a key and paid tier confirmation (env.ts). */
export function provider(): SkinVisionProvider {
  if (instance) return instance;
  const e = env();
  instance =
    e.AI_PROVIDER === 'gemini'
      ? new GeminiProvider({
          apiKey: e.GEMINI_API_KEY!,
          model: e.GEMINI_MODEL,
          mediaResolution: e.GEMINI_MEDIA_RESOLUTION,
          thinkingLevel: e.GEMINI_THINKING_LEVEL,
          temperature: e.GEMINI_TEMPERATURE,
          timeoutMs: e.AI_TIMEOUT_MS,
        })
      : new MockProvider(e.MOCK_AI_SCENARIO);
  return instance;
}
