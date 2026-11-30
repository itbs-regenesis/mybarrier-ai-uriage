'use client';

/**
 * Builds the analysis PDF in the browser (D071): each `[data-pdf-section]` of the result page is
 * rendered to a JPEG with html-to-image and laid out on A4 pages with pdf-lib, under a header with the
 * URIAGE logo. No server round trip: the finished PDF is only uploaded when the customer asks for email.
 */

const A4 = { w: 595.28, h: 841.89 };
const MARGIN = 28;
const HEADER_H = 54;
const GAP = 12;

type Rendered = { bytes: ArrayBuffer; w: number; h: number };

/** Resolves to the fallback when the promise takes longer than `ms`. */
function within<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

type BrandedNavigator = Navigator & { userAgentData?: unknown };

/** WebKit (Safari and every iPhone browser): no User-Agent Client Hints, an AppleWebKit user agent. */
function isWebKit(): boolean {
  return !(navigator as BrandedNavigator).userAgentData && /AppleWebKit/i.test(navigator.userAgent);
}

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

/**
 * Makes every picture of the result self-contained and decoded before the capture (D104): each <img>
 * gets its bytes as a data URL and is decoded, so html-to-image never has to fetch it while drawing.
 * WebKit draws the capture before late images are decoded, which dropped packshots and photos from the
 * emailed PDF on iPhones. Returns a function that restores the original sources.
 */
async function inlineImages(root: HTMLElement): Promise<() => void> {
  const imgs = [...root.querySelectorAll<HTMLImageElement>('[data-pdf-section] img')];
  const restore: (() => void)[] = [];
  await Promise.all(
    imgs.map(async (img) => {
      const src = img.currentSrc || img.src;
      if (!src) return;
      try {
        if (!src.startsWith('data:')) {
          const data = await blobToDataUrl(await (await fetch(src)).blob());
          const original = img.getAttribute('src');
          img.removeAttribute('srcset');
          img.src = data;
          restore.push(() => {
            if (original !== null) img.setAttribute('src', original);
          });
        }
        await img.decode();
      } catch {
        // A picture that cannot be read stays as it is; the capture still goes ahead.
      }
    }),
  );
  return () => restore.forEach((r) => r());
}

async function renderSection(el: HTMLElement, fontEmbedCSS: string, warmUp: boolean): Promise<Rendered> {
  const { toJpeg } = await import('html-to-image');
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const options = {
    // Web fonts are embedded once for all sections (embedding them per section is slow on tablets).
    fontEmbedCSS,
    skipFonts: !fontEmbedCSS,
    quality: 0.86,
    pixelRatio: Math.min(2, 1400 / Math.max(w, 1)),
    backgroundColor: '#ffffff',
    cacheBust: false,
    filter: (n: Node) => !(n instanceof HTMLElement && n.dataset.noExport === 'true'),
  };
  // WebKit decodes the pictures inside the capture's SVG only after drawing it, so a draw can miss
  // pictures (D104). On WebKit the section is drawn until two draws in a row match (at most four
  // draws): a picture that appears only once in a section needed more than one throw-away draw (D110).
  let dataUrl = await toJpeg(el, options);
  if (warmUp) {
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r, 120));
      const again = await toJpeg(el, options);
      if (again.length === dataUrl.length && again === dataUrl) break;
      dataUrl = again;
    }
  }
  const bytes = await (await fetch(dataUrl)).arrayBuffer();
  return { bytes, w, h };
}

export async function buildAnalysisPdf(
  root: HTMLElement,
  meta: { title: string; dateText: string; footer: string },
): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const sections = [...root.querySelectorAll<HTMLElement>('[data-pdf-section]')];
  // Reveal animations must not leave sections half transparent in the capture.
  root.classList.add('pdf-capture');
  const rendered: Rendered[] = [];
  const restoreImages = await within(inlineImages(root), 15000, () => {});
  try {
    const { getFontEmbedCSS } = await import('html-to-image');
    const fontEmbedCSS = await within(
      getFontEmbedCSS(root).catch(() => ''),
      8000,
      '',
    );
    const warmUp = isWebKit();
    for (const s of sections) rendered.push(await renderSection(s, fontEmbedCSS, warmUp));
  } finally {
    restoreImages();
    root.classList.remove('pdf-capture');
  }

  const pdf = await PDFDocument.create();
  pdf.setTitle(meta.title);
  pdf.setProducer('URIAGE AI-Based Skin Barrier Analysis');
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  const small = await pdf.embedFont(StandardFonts.Helvetica);
  const logoBytes = await (await fetch('/assets/logo-uriage.png')).arrayBuffer();
  const logo = await pdf.embedPng(logoBytes);
  const navy = rgb(0.043, 0.133, 0.259);
  const blue = rgb(0, 0.227, 0.549);

  const contentW = A4.w - MARGIN * 2;
  let page = pdf.addPage([A4.w, A4.h]);
  let pageNo = 1;
  const decorate = () => {
    const lh = 26;
    const lw = (logo.width / logo.height) * lh;
    page.drawImage(logo, { x: MARGIN, y: A4.h - MARGIN - lh, width: lw, height: lh });
    page.drawText(meta.title, { x: MARGIN + lw + 12, y: A4.h - MARGIN - 13, size: 13, font, color: blue });
    page.drawText(meta.dateText, {
      x: MARGIN + lw + 12,
      y: A4.h - MARGIN - 25,
      size: 8.5,
      font: small,
      color: navy,
    });
    page.drawLine({
      start: { x: MARGIN, y: A4.h - MARGIN - HEADER_H + 14 },
      end: { x: A4.w - MARGIN, y: A4.h - MARGIN - HEADER_H + 14 },
      thickness: 0.6,
      color: rgb(0.86, 0.91, 0.95),
    });
    page.drawText(`${meta.footer} · ${pageNo}`, {
      x: MARGIN,
      y: 16,
      size: 7.5,
      font: small,
      color: rgb(0.36, 0.42, 0.51),
    });
  };
  decorate();
  let y = A4.h - MARGIN - HEADER_H;
  const bottom = MARGIN + 14;

  for (const r of rendered) {
    const img = await pdf.embedJpg(r.bytes);
    let w = contentW;
    let h = (r.h / r.w) * w;
    const maxH = A4.h - MARGIN - HEADER_H - bottom;
    if (h > maxH) {
      w = (maxH / h) * w;
      h = maxH;
    }
    if (y - h < bottom) {
      page = pdf.addPage([A4.w, A4.h]);
      pageNo++;
      decorate();
      y = A4.h - MARGIN - HEADER_H;
    }
    page.drawImage(img, { x: MARGIN + (contentW - w) / 2, y: y - h, width: w, height: h });
    y -= h + GAP;
  }
  const bytes = await pdf.save();
  return new Blob([bytes as BlobPart], { type: 'application/pdf' });
}
