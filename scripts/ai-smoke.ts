import { readFileSync } from 'node:fs';
import { GeminiProvider } from '../src/server/ai/gemini';
import { estimateCostUsd, runAnalysis } from '../src/server/ai/pipeline';
import { ANGLES, type Angle } from '../src/domain/taxonomy';
import { arg, flag } from './lib/db';

/**
 * One real Gemini call to check the API key, the model, and the structured output (owner runs it).
 *   npm run ai:smoke -- --image path/to/front.jpg [--angle front] --confirm-paid
 * Use a JPEG of a consenting person, at most 1024 px. The image is sent to Gemini and not stored.
 * Refuses unless AI_PROVIDER=gemini, GEMINI_PAID_TIER_CONFIRMED=true, and --confirm-paid are given.
 */
async function main() {
  const image = arg('image');
  const angle = (arg('angle') ?? 'front') as Angle;
  if (!image) throw new Error('Give --image <file.jpg>');
  if (!ANGLES.includes(angle)) throw new Error('--angle must be front, left, or right');
  if (
    process.env.AI_PROVIDER !== 'gemini' ||
    process.env.GEMINI_PAID_TIER_CONFIRMED !== 'true' ||
    !flag('confirm-paid')
  ) {
    console.error(
      'Refusing to call a paid API: set AI_PROVIDER=gemini and GEMINI_PAID_TIER_CONFIRMED=true in .env, and pass --confirm-paid.',
    );
    process.exit(2);
  }
  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is empty in .env');
  const model = process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite';
  const provider = new GeminiProvider({
    apiKey: process.env.GEMINI_API_KEY,
    model,
    mediaResolution: (process.env.GEMINI_MEDIA_RESOLUTION as 'LOW') || 'LOW',
    thinkingLevel: (process.env.GEMINI_THINKING_LEVEL as 'LOW') ?? 'LOW',
    temperature: process.env.GEMINI_TEMPERATURE ? Number(process.env.GEMINI_TEMPERATURE) : undefined,
    timeoutMs: Number(process.env.AI_TIMEOUT_MS ?? 25000),
  });
  const bytes = readFileSync(image);
  if (!(bytes[0] === 0xff && bytes[1] === 0xd8)) throw new Error('The image must be a JPEG');
  console.log(`Calling ${model} once (angle ${angle}, ${bytes.length} bytes)...`);
  const out = await runAnalysis(
    provider,
    { image: bytes, mimeType: 'image/jpeg', angle },
    { deadlineMs: 30000 },
  );
  const usage = out.attempts.reduce(
    (s, a) => ({
      inputTokens: s.inputTokens + a.usage.inputTokens,
      outputTokens: s.outputTokens + a.usage.outputTokens,
      thinkingTokens: s.thinkingTokens + a.usage.thinkingTokens,
    }),
    { inputTokens: 0, outputTokens: 0, thinkingTokens: 0 },
  );
  const cost = estimateCostUsd(usage, {
    inputPerMTok: Number(process.env.AI_PRICE_INPUT_PER_MTOK_USD ?? 0.3),
    outputPerMTok: Number(process.env.AI_PRICE_OUTPUT_PER_MTOK_USD ?? 2.5),
  });
  console.log(
    JSON.stringify(
      {
        status: out.status,
        attempts: out.attempts.map((a) => ({ status: a.status, ms: a.latencyMs })),
        usage,
        estimatedCostUsd: Number(cost.toFixed(6)),
      },
      null,
      2,
    ),
  );
  if (out.observation) {
    const o = out.observation;
    console.log(
      `photo_quality: usable=${o.photo_quality.usable} confidence=${o.photo_quality.confidence} issues=${o.photo_quality.issues.join(',') || '-'}`,
    );
    for (const r of o.regions) {
      const obs =
        r.observations
          .map(
            (x) =>
              `${x.type}:${x.severity}@${x.confidence.toFixed(2)}` +
              (x.boxes?.length ? ` boxes=${JSON.stringify(x.boxes)}` : ''),
          )
          .join(' ') || '-';
      console.log(`  ${r.region.padEnd(16)} visible=${String(r.visible).padEnd(5)} ${obs}  "${r.note_id}"`);
    }
    console.log(`summary: ${o.overall.summary_id} (confidence ${o.overall.confidence})`);
    if (out.report?.terms.length) console.log(`blocklist replaced: ${out.report.terms.join(', ')}`);
    console.log('OK: the Gemini provider works end to end.');
  } else {
    console.log('No valid observation: check the model ID, the key, and the logs above.');
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(String(e?.message ?? e));
  process.exit(1);
});
