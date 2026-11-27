'use client';

import type { Angle } from '@/domain/taxonomy';
import { downscaleSize, evaluateQuality, type Point3, type QualityReport } from '@/domain/quality';
import type { Detector } from './landmarks';

/**
 * Capture pipeline (owner feedback 2026-11-26, DECISIONS.md D072):
 * - The preview shows a 3:4 centre crop of the camera (object-fit: cover). The captured photo uses
 *   exactly that crop, so the result shows the same framing the customer saw.
 * - The preview and the result are mirrored like a mirror; the photo sent to the AI is unmirrored, so
 *   "left cheek" always means the person's own left. Landmarks are kept unmirrored and mirrored for display.
 * Photos live in browser memory only; object URLs are revoked on wipe.
 */

export const CAPTURE_ASPECT = 3 / 4;

export type Rect = { x: number; y: number; w: number; h: number };

export type Capture = {
  angle: Angle;
  /** Unmirrored JPEG (at most 1024 px, EXIF dropped by re-encoding) sent to the AI. */
  blob: Blob;
  /** Mirrored JPEG object URL for display on the result and in the PDF. */
  url: string;
  width: number;
  height: number;
  /** Unmirrored normalised landmarks of the captured crop. */
  landmarks: Point3[];
  report: QualityReport;
};

/** Centre crop of a source with the given aspect (width / height), as object-fit: cover shows it. */
export function coverCrop(srcW: number, srcH: number, aspect = CAPTURE_ASPECT): Rect {
  if (srcW / srcH > aspect) {
    const w = Math.round(srcH * aspect);
    return { x: Math.round((srcW - w) / 2), y: 0, w, h: srcH };
  }
  const h = Math.round(srcW / aspect);
  return { x: 0, y: Math.round((srcH - h) / 2), w: srcW, h };
}

/** Draws the crop of a source into a new canvas of the given size, optionally mirrored. */
export function drawCrop(
  src: CanvasImageSource,
  crop: Rect,
  w: number,
  h: number,
  mirror = false,
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  if (mirror) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(src, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h);
  return c;
}

export function pixelsOf(c: HTMLCanvasElement): { rgba: Uint8ClampedArray; width: number; height: number } {
  return {
    rgba: c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data,
    width: c.width,
    height: c.height,
  };
}

/** Live check: a small unmirrored crop, the same framing as the preview. */
let liveCanvas: HTMLCanvasElement | null = null;

/**
 * Live check: a small unmirrored crop, the same framing as the preview. One canvas is reused for every
 * tick (no allocation and garbage per frame).
 */
export function liveFrame(video: HTMLVideoElement, detector: Detector, angle: Angle) {
  const crop = coverCrop(video.videoWidth, video.videoHeight);
  liveCanvas ??= document.createElement('canvas');
  const c = liveCanvas;
  if (c.width !== 360) c.width = 360;
  if (c.height !== 480) c.height = 480;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(video, crop.x, crop.y, crop.w, crop.h, 0, 0, 360, 480);
  const faces = detector.detect(c, performance.now());
  return evaluateQuality({ angle, faces, ...pixelsOf(c) });
}

/**
 * Shutter: grabs the current frame as an unmirrored still of the preview crop (at most 1024 px).
 * The caller shows it mirrored at once (the freeze) and then processes this very still, so the photo
 * used is exactly the frozen one.
 */
export function grabStill(video: HTMLVideoElement): HTMLCanvasElement {
  const crop = coverCrop(video.videoWidth, video.videoHeight);
  const size = downscaleSize(crop.w, crop.h, 1024);
  return drawCrop(video, crop, size.w, size.h, false);
}

function toBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('encode'))), 'image/jpeg', 0.88),
  );
}

/** Processes a still: landmarks, quality gate, unmirrored JPEG for the AI, mirrored JPEG for display. */
export async function captureFromStill(
  plain: HTMLCanvasElement,
  angle: Angle,
  detector: Detector,
): Promise<Capture> {
  const size = { w: plain.width, h: plain.height };
  const mirrored = drawCrop(plain, { x: 0, y: 0, w: size.w, h: size.h }, size.w, size.h, true);
  const faces = detector.detect(plain, performance.now());
  const metric = drawCrop(plain, { x: 0, y: 0, w: size.w, h: size.h }, 360, 480);
  const report = evaluateQuality({ angle, faces, ...pixelsOf(metric) });
  const [blob, shown] = await Promise.all([toBlob(plain), toBlob(mirrored)]);
  for (const c of [plain, mirrored, metric]) c.width = c.height = 0;
  return {
    angle,
    blob,
    url: URL.createObjectURL(shown),
    width: size.w,
    height: size.h,
    landmarks: faces[0] ?? [],
    report,
  };
}

/** Mirrors normalised landmarks horizontally (for drawing on the mirrored display photo). */
export function mirrorLandmarks(lm: readonly Point3[]): Point3[] {
  return lm.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z }));
}
