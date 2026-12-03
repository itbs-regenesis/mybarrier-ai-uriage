import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as copy from '@/copy/id';
import { buildSummary, type SummaryCopy } from '@/domain/summary';
import { buildKeyFindings } from '@/domain/findings';
import { computeResult } from '@/domain/result';
import { PRODUCT_KEYS } from '@/domain/recommendation';
import { coverCrop } from '@/lib/image';
import { front } from './fixtures';

beforeAll(() => {
  process.env.APP_SECRET = 'unit-secret-0123456789abcdefghijklmnopqrstuvwxyz';
  process.env.DATABASE_URL = 'postgres://unused@127.0.0.1:1/unused';
  process.env.ADMIN_PASSWORD = 'correct-horse-battery';
  process.env.EMAIL_PROVIDER = 'mock';
});

const ALL = new Set<string>(PRODUCT_KEYS);

function summaryCopy(focus: string, findingExplanation = ''): SummaryCopy {
  return {
    summary: copy.summary,
    questionSignals: copy.questionSignals,
    questionnaireLevels: copy.questionnaireLevels,
    profileBadge: (x) => copy.profiles[x].badge,
    regionName: (x) => copy.regions[x],
    typeName: (x) => copy.observationTypes[x],
    detailName: (x) => copy.observationDetails[x].name,
    levelName: (s) => copy.levels[s as 0 | 1 | 2 | 3],
    concernName: (x) => copy.concerns[x],
    focus,
    findingExplanation,
  };
}

describe('analysis summary (deterministic, never written by the model)', () => {
  it('describes score, strongest answers, photo findings, the raise, and the focus', () => {
    const answers = [2, 3, 1, 2, 0, 0];
    const analyses = [
      front([
        { region: 'left_cheek', type: 'redness', severity: 3 },
        { region: 'chin', type: 'flaking', severity: 2 },
      ]),
    ];
    const r = computeResult({ answers, analyses, activeProducts: ALL });
    const findings = buildKeyFindings(
      analyses.map((a) => ({ angle: a.angle, usable: true, observation: a.observation! })),
    );
    const text = buildSummary(r, answers, findings, summaryCopy('menenangkan kulit')).join(' ');
    expect(text).toContain('8 dari 15');
    expect(text).toContain('kulit mudah kemerahan atau iritasi (sangat sering)');
    expect(text).toContain('2 area');
    expect(text).toContain('kemerahan di pipi kiri (tingkat tinggi)');
    expect(text).toContain('C. Fragile');
    expect(text).toContain('menenangkan kulit');
  });

  it('says so when the photo was not used and when no answer stands out', () => {
    const answers = [0, 0, 0, 0, 0, 3];
    const r = computeResult({ answers, analyses: [], activeProducts: ALL });
    const text = buildSummary(r, answers, [], summaryCopy('x')).join(' ');
    expect(text).toContain(copy.summary.noSignals);
    expect(text).toContain(copy.summary.photoNotUsed);
  });
});

describe('admin token (no user accounts, D068)', () => {
  it('accepts only the configured password and valid, unexpired, untampered tokens', async () => {
    const { resetEnvCacheForTests } = await import('@/server/env');
    resetEnvCacheForTests();
    const a = await import('@/server/auth/admin');
    expect(a.adminEnabled()).toBe(true);
    expect(a.checkAdminPassword('correct-horse-battery')).toBe(true);
    expect(a.checkAdminPassword('wrong')).toBe(false);
    const { token } = a.issueAdminToken(1_000_000_000_000);
    expect(a.verifyAdminToken(token, 1_000_000_000_000 + 1000)).toBe(true);
    expect(a.verifyAdminToken(token, 1_000_000_000_000 + 9 * 3600_000)).toBe(false);
    expect(
      a.verifyAdminToken(
        token.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')),
        1_000_000_000_000 + 1000,
      ),
    ).toBe(false);
    expect(a.verifyAdminToken('9999999999999.forged', 0)).toBe(false);
    expect(a.verifyAdminToken(undefined)).toBe(false);
  });

  it('logs every session out when the admin password changes (D095)', async () => {
    const { resetEnvCacheForTests } = await import('@/server/env');
    const a = await import('@/server/auth/admin');
    const before = process.env.ADMIN_PASSWORD;
    resetEnvCacheForTests();
    const { token } = a.issueAdminToken(1_000_000_000_000);
    expect(a.verifyAdminToken(token, 1_000_000_000_000 + 1000)).toBe(true);
    process.env.ADMIN_PASSWORD = 'a-new-long-admin-password';
    resetEnvCacheForTests();
    try {
      expect(a.verifyAdminToken(token, 1_000_000_000_000 + 1000)).toBe(false);
    } finally {
      process.env.ADMIN_PASSWORD = before;
      resetEnvCacheForTests();
    }
  });
});

describe('email report', () => {
  it('masks email addresses in provider errors before they reach a log (D095)', async () => {
    const { maskEmails } = await import('@/server/services/email');
    expect(maskEmails('550 5.1.1 <budi.santoso@example.co.id>: Recipient address rejected')).toBe(
      '550 5.1.1 <[address]>: Recipient address rejected',
    );
    // Our own sender stays readable; the customer does not (D106).
    expect(
      maskEmails('550-Verification failed for <no-reply@contoh.co.id> to <budi@contoh.co.id>', [
        'No-Reply@contoh.co.id',
      ]),
    ).toBe('550-Verification failed for <no-reply@contoh.co.id> to <[address]>');
    expect(maskEmails('Invalid login: 535 Authentication failed')).toBe(
      'Invalid login: 535 Authentication failed',
    );
  });

  it('recognises a PDF by its magic bytes', async () => {
    const { isPdf } = await import('@/server/services/email');
    expect(isPdf(Buffer.from('%PDF-1.7\n...'))).toBe(true);
    expect(isPdf(Buffer.from('<html>'))).toBe(false);
  });

  it('builds a warm Indonesian email with the profile and the disclaimer, escaping HTML', async () => {
    const { buildEmail } = await import('@/server/services/email');
    const m = buildEmail('stressed');
    expect(m.subject).toBe(copy.emailMessage.subject);
    expect(m.text).toContain('B. Stressed');
    expect(m.html).toContain('bukan diagnosis medis');
    expect(m.html).not.toMatch(/<script/i);
  });

  it('Resend contract: posts JSON with bearer auth and a base64 PDF attachment; maps errors', async () => {
    const { createResendProvider, EmailSendError } = await import('@/server/email/providers');
    const fetchFn = vi.fn(async (..._args: unknown[]) => new Response('{"id":"x"}', { status: 200 }));
    const p = createResendProvider(
      're_test_key',
      'URIAGE <no-reply@example.invalid>',
      fetchFn as unknown as typeof fetch,
    );
    await p.send({
      to: 'a@b.co',
      subject: 's',
      html: '<p>h</p>',
      text: 't',
      attachment: { filename: 'r.pdf', content: Buffer.from('%PDF-1'), contentType: 'application/pdf' },
    });
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer re_test_key');
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ from: 'URIAGE <no-reply@example.invalid>', to: ['a@b.co'], subject: 's' });
    expect(body.attachments[0]).toEqual({
      filename: 'r.pdf',
      content: Buffer.from('%PDF-1').toString('base64'),
    });
    const failing = createResendProvider(
      'k',
      'f',
      (async () => new Response('no', { status: 422 })) as unknown as typeof fetch,
    );
    await expect(
      failing.send({
        to: 'a@b.co',
        subject: 's',
        html: '',
        text: '',
        attachment: { filename: 'r.pdf', content: Buffer.from('%PDF-'), contentType: 'application/pdf' },
      }),
    ).rejects.toBeInstanceOf(EmailSendError);
  });
});

describe('capture crop equals the preview framing (D072)', () => {
  it('takes the centred 3:4 crop that object-fit: cover shows', () => {
    expect(coverCrop(1920, 1080)).toEqual({ x: 555, y: 0, w: 810, h: 1080 });
    expect(coverCrop(1280, 720)).toEqual({ x: 370, y: 0, w: 540, h: 720 });
    expect(coverCrop(1080, 1920)).toEqual({ x: 0, y: 240, w: 1080, h: 1440 });
    expect(coverCrop(960, 1280)).toEqual({ x: 0, y: 0, w: 960, h: 1280 });
  });
});
