import { PDFDocument, StandardFonts } from 'pdf-lib';
import { emailProvider } from '../src/server/email/providers';
import { buildEmail } from '../src/server/services/email';
import { emailMessage } from '../src/copy/id';
import { arg } from './lib/db';

/**
 * Sends one test email with a small PDF through the configured EMAIL_PROVIDER (owner runs it after
 * adding RESEND_API_KEY or the SMTP settings to .env).
 *   npm run email:test -- --to you@example.com
 */
async function main() {
  const to = arg('to');
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) throw new Error('Give --to <email address>');
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]);
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  page.drawText('URIAGE AI-Based Skin Barrier Analysis: test email', { x: 48, y: 780, size: 16, font });
  const bytes = Buffer.from(await pdf.save());
  const provider = emailProvider();
  const mail = buildEmail('stable');
  await provider.send({
    to,
    subject: `[TEST] ${mail.subject}`,
    html: mail.html,
    text: mail.text,
    attachment: { filename: emailMessage.filename, content: bytes, contentType: 'application/pdf' },
  });
  console.log(
    provider.name === 'mock'
      ? 'EMAIL_PROVIDER=mock: accepted, but nothing was sent. Set EMAIL_PROVIDER=resend or smtp in .env.'
      : `Sent through ${provider.name}. Check the inbox (and the spam folder).`,
  );
}

main().catch((e) => {
  console.error(String(e?.message ?? e));
  process.exit(1);
});
