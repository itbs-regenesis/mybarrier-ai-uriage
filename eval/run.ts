import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { GeminiProvider } from '../src/server/ai/gemini';
import { estimateCostUsd, runAnalysis } from '../src/server/ai/pipeline';
import { PROMPT_VERSION } from '../src/server/ai/provider';
import { parseCsv } from '../scripts/import-stores';
import { evaluateModel, toMarkdown, type Label, type PhotoMeta, type Run } from './metrics';

/**
 * Evaluation harness for the real model (prompt 12.2). Built now, run later by the owner.
 *
 *   npm run eval -- --models gemini-3.5-flash-lite,gemini-3.8-flash --repeats 2 --confirm-paid
 *
 * Refuses to run unless AI_PROVIDER=gemini, GEMINI_PAID_TIER_CONFIRMED=true, and --confirm-paid are all
 * given, and prints the number of calls and an estimated cost before the first call. Photos and labels
 * stay in eval/ (gitignored) and are never uploaded anywhere except to the configured model.
 * See eval/README.md for the file formats.
 */

function arg(name: string, def?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

function readMeta(file: string): PhotoMeta[] {
  const rows = parseCsv(readFileSync(file, 'utf8'));
  const h = rows.shift()!.map((x) => x.trim());
  return rows.map((r) => ({
    photo: r[h.indexOf('photo')]!.trim(),
    angle: r[h.indexOf('angle')]!.trim() as PhotoMeta['angle'],
    quality: (r[h.indexOf('quality')]!.trim() || 'good') as PhotoMeta['quality'],
  }));
}

function readLabels(file: string): Label[] {
  const rows = parseCsv(readFileSync(file, 'utf8'));
  const h = rows.shift()!.map((x) => x.trim());
  return rows.map((r) => {
    const sev = r[h.indexOf('severity')]!.trim();
    return {
      photo: r[h.indexOf('photo')]!.trim(),
      region: r[h.indexOf('region')]!.trim() as Label['region'],
      type: r[h.indexOf('type')]!.trim() as Label['type'],
      severity: sev === 'unclear' ? 'unclear' : Number(sev),
    };
  });
}

async function main() {
  const dir = arg('dir', 'eval')!;
  const models = (arg('models', process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite') ?? '')
    .split(',')
    .filter(Boolean);
  const repeats = Math.max(1, Number(arg('repeats', '2')));
  const photosDir = path.join(dir, 'photos');
  const metaFile = path.join(dir, 'photos.csv');
  const labelsFile = path.join(dir, 'labels.csv');
  for (const f of [photosDir, metaFile, labelsFile])
    if (!existsSync(f)) throw new Error(`Missing ${f} (see eval/README.md)`);
  const meta = readMeta(metaFile).filter((m) => existsSync(path.join(photosDir, m.photo)));
  const labels = readLabels(labelsFile);
  const unknown = readdirSync(photosDir).filter(
    (f) => /\.jpe?g$/i.test(f) && !meta.some((m) => m.photo === f),
  );
  if (unknown.length) console.warn(`Ignoring ${unknown.length} photo(s) not listed in photos.csv`);

  const calls = meta.length * models.length * repeats;
  const priceIn = Number(process.env.AI_PRICE_INPUT_PER_MTOK_USD ?? '0.3');
  const priceOut = Number(process.env.AI_PRICE_OUTPUT_PER_MTOK_USD ?? '2.5');
  const estimate = estimateCostUsd(
    { inputTokens: 2200 * calls, outputTokens: 600 * calls, thinkingTokens: 800 * calls },
    { inputPerMTok: priceIn, outputPerMTok: priceOut },
  );
  console.log(
    `Planned: ${meta.length} photos x ${models.length} model(s) x ${repeats} repeat(s) = ${calls} calls.`,
  );
  console.log(
    `Rough cost estimate with the configured prices: about USD ${estimate.toFixed(3)} (prices differ per model; update the env prices).`,
  );

  if (
    process.env.AI_PROVIDER !== 'gemini' ||
    process.env.GEMINI_PAID_TIER_CONFIRMED !== 'true' ||
    !process.argv.includes('--confirm-paid')
  ) {
    console.error(
      'Refusing to call a paid API: set AI_PROVIDER=gemini and GEMINI_PAID_TIER_CONFIRMED=true, and pass --confirm-paid.',
    );
    process.exit(2);
  }
  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not set');

  const runs: Run[] = [];
  for (const model of models) {
    const provider = new GeminiProvider({
      apiKey: process.env.GEMINI_API_KEY,
      model,
      mediaResolution: (process.env.GEMINI_MEDIA_RESOLUTION as 'LOW') ?? 'LOW',
      thinkingLevel: (process.env.GEMINI_THINKING_LEVEL as 'LOW') ?? 'LOW',
      timeoutMs: Number(process.env.AI_TIMEOUT_MS ?? 25000),
    });
    for (let rep = 0; rep < repeats; rep++) {
      for (const m of meta) {
        const image = readFileSync(path.join(photosDir, m.photo));
        const out = await runAnalysis(
          provider,
          { image, mimeType: 'image/jpeg', angle: m.angle },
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
        runs.push({
          model,
          photo: m.photo,
          repeat: rep,
          status: out.status,
          observation: out.observation,
          latencyMs: out.attempts.reduce((s, a) => s + a.latencyMs, 0),
          ...usage,
          costUsd: estimateCostUsd(usage, { inputPerMTok: priceIn, outputPerMTok: priceOut }),
        });
        process.stdout.write('.');
      }
    }
  }
  console.log('');
  const reports = models.map((m) => evaluateModel(m, runs, labels, meta));
  const date = new Date().toISOString().replace(/[:.]/g, '-');
  mkdirSync(path.join(dir, 'reports'), { recursive: true });
  const md = toMarkdown(reports, { photos: meta.length, repeats, promptVersion: PROMPT_VERSION, date });
  writeFileSync(path.join(dir, 'reports', `report-${date}.md`), md);
  writeFileSync(path.join(dir, 'reports', `runs-${date}.json`), JSON.stringify({ reports, runs }, null, 2));
  console.log(md);
}

main().catch((e) => {
  console.error(String(e?.message ?? e));
  process.exit(1);
});
