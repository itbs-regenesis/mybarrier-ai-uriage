import { AnalyzeFieldsSchema } from '@/domain/api';
import { route } from '@/server/http/route';
import { Errors } from '@/server/http/errors';
import { hit, LIMITS } from '@/server/http/rateLimit';
import { analyzePhoto, MAX_IMAGE_BYTES } from '@/server/services/photo';
import { MOCK_SCENARIOS, type MockScenario } from '@/server/ai/provider';

/**
 * Multipart: image (JPEG), angle, clientQualityPassed. The image stays in memory and is discarded after
 * the call; it is never written to disk, logs, or the database.
 */
export const POST = route(
  { access: 'public', limit: LIMITS.analyzePerAddress },
  async ({ req, params, addressKey }) => {
    if (!hit(LIMITS.analyzeHourlyPerAddress, addressKey)) throw Errors.rateLimited();
    const len = Number(req.headers.get('content-length') ?? '0');
    if (len > MAX_IMAGE_BYTES + 64 * 1024) throw Errors.tooLarge();
    if (!(req.headers.get('content-type') ?? '').startsWith('multipart/form-data'))
      throw Errors.unsupportedMedia();
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw Errors.validation('Invalid form data');
    }
    const fields = AnalyzeFieldsSchema.parse({
      angle: form.get('angle'),
      clientQualityPassed: form.get('clientQualityPassed'),
    });
    const file = form.get('image');
    if (!(file instanceof Blob)) throw Errors.validation('image is required');
    if (file.size > MAX_IMAGE_BYTES) throw Errors.tooLarge();
    const scenario = form.get('mockScenario');
    const mockScenario =
      typeof scenario === 'string' && (MOCK_SCENARIOS as readonly string[]).includes(scenario)
        ? (scenario as MockScenario)
        : undefined;
    return analyzePhoto({
      consultationId: params.id!,
      angle: fields.angle,
      clientQualityPassed: fields.clientQualityPassed,
      image: Buffer.from(await file.arrayBuffer()),
      mimeType: file.type,
      mockScenario,
    });
  },
);
