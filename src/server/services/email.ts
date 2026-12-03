import { and, count, eq, gte, lt, sql } from 'drizzle-orm';
import { emailMessage, profiles } from '@/copy/id';
import type { Profile } from '@/domain/questionnaire';
import { db } from '../db/client';
import { auditLog, consultations, results } from '../db/schema';
import { env } from '../env';
import { Errors } from '../http/errors';
import { logger } from '../logger';
import { audit } from '../audit';
import { emailProvider, EmailSendError } from '../email/providers';
import { jakartaPeriodStarts } from './photo';
import { markLeadEmailed, saveLead } from './leads';
import type { LeadBody } from '@/domain/api';

export const MAX_PDF_BYTES = 15 * 1024 * 1024;

export function isPdf(buf: Buffer): boolean {
  return buf.length > 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-';
}

function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}

/**
 * Replaces every email address in a text (for logs: a customer address is never logged).
 * Our own sender addresses (`keep`) stay readable, so a sender problem can be diagnosed (D106).
 */
export function maskEmails(text: string, keep: readonly string[] = []): string {
  const own = new Set(keep.map((k) => k.trim().toLowerCase()).filter(Boolean));
  return text
    .replace(/[^\s<>"'(),;:]+@[^\s<>"'(),;:]+/g, (a) => (own.has(a.toLowerCase()) ? a : '[address]'))
    .slice(0, 300);
}

/** The address part of EMAIL_FROM ("Name <a@b>" or "a@b"). */
function senderAddress(from: string): string {
  const m = /<([^<>]+)>/.exec(from);
  return (m ? m[1]! : from).replace(/["']/g, '').trim();
}

export function buildEmail(profile: Profile) {
  const p = profiles[profile];
  const lines = emailMessage.body.map((l) => l.replace('{profile}', `${p.badge}: ${p.headline}`));
  const html = `<!doctype html><html lang="id"><body style="margin:0;background:#eef5fb;font-family:Helvetica,Arial,sans-serif;color:#0b2242">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:20px;overflow:hidden">
<tr><td style="background:linear-gradient(105deg,#001d55,#0049a5);background-color:#003a8c;padding:26px 28px;color:#ffffff">
<div style="font-size:12px;letter-spacing:.16em;text-transform:uppercase;opacity:.85">${escapeHtml(emailMessage.brand)}</div>
<div style="font-size:24px;font-weight:700;margin-top:6px">${escapeHtml(emailMessage.heading)}</div></td></tr>
<tr><td style="padding:24px 28px;font-size:15px;line-height:1.6">
${lines.map((l) => `<p style="margin:0 0 14px">${escapeHtml(l)}</p>`).join('\n')}
<p style="margin:18px 0 0;font-size:12px;color:#5b6b82;font-style:italic">${escapeHtml(emailMessage.disclaimer)}</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = [emailMessage.brand, '', emailMessage.heading, '', ...lines, '', emailMessage.disclaimer].join(
    '\n',
  );
  return { subject: emailMessage.subject, html, text };
}

/**
 * Sends the customer's own analysis (a PDF made in the browser) to the address they typed. The contact
 * data is stored as a lead before sending, so it is kept even when the provider fails (D115). The PDF is
 * held in memory for this call only; no address is written to the audit log or the logs.
 * Caps: EMAIL_MAX_PER_CONSULTATION per consultation and EMAIL_DAILY_CAP per day.
 */
export async function sendReport(consultationId: string, lead: LeadBody, pdf: Buffer) {
  const to = lead.email;
  const e = env();
  if (!isPdf(pdf)) throw Errors.unsupportedMedia();
  if (pdf.length > MAX_PDF_BYTES) throw Errors.tooLarge();
  const [row] = await db()
    .select({ sends: consultations.emailSends, profile: results.finalProfile })
    .from(consultations)
    .innerJoin(results, eq(results.consultationId, consultations.id))
    .where(eq(consultations.id, consultationId))
    .limit(1);
  if (!row) throw Errors.notFound();
  await saveLead(db(), consultationId, lead);
  const { day } = jakartaPeriodStarts();
  const [today] = await db()
    .select({ n: count() })
    .from(auditLog)
    .where(and(eq(auditLog.action, 'email.sent'), gte(auditLog.at, day)));
  if ((today?.n ?? 0) >= e.EMAIL_DAILY_CAP) throw Errors.emailUnavailable();
  const bumped = await db()
    .update(consultations)
    .set({ emailSends: sql`${consultations.emailSends} + 1` })
    .where(
      and(eq(consultations.id, consultationId), lt(consultations.emailSends, e.EMAIL_MAX_PER_CONSULTATION)),
    )
    .returning({ n: consultations.emailSends });
  if (!bumped[0]) throw Errors.emailLimit();

  const provider = emailProvider();
  const mail = buildEmail(row.profile as Profile);
  const started = Date.now();
  try {
    await provider.send({
      to,
      ...mail,
      attachment: { filename: emailMessage.filename, content: pdf, contentType: 'application/pdf' },
    });
  } catch (err) {
    // Give the attempt back so the customer can retry.
    await db()
      .update(consultations)
      .set({ emailSends: sql`greatest(${consultations.emailSends} - 1, 0)` })
      .where(eq(consultations.id, consultationId));
    logger.warn(
      {
        event: 'email.failed',
        provider: provider.name,
        ms: Date.now() - started,
        // SMTP errors can quote the recipient ("550 <name@domain> rejected"): mask any address (D095).
        error:
          err instanceof EmailSendError
            ? maskEmails(err.message, [senderAddress(e.EMAIL_FROM), e.SMTP_USER])
            : 'unknown',
      },
      'email failed',
    );
    throw Errors.emailFailed();
  }
  await markLeadEmailed(db(), consultationId);
  await audit(db(), {
    actor: 'public',
    action: 'email.sent',
    targetType: 'consultation',
    targetId: consultationId,
    detail: { provider: provider.name, bytes: pdf.length },
  });
  logger.info({ event: 'email.sent', provider: provider.name, ms: Date.now() - started }, 'report emailed');
  return { ok: true };
}
