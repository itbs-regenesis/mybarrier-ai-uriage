'use client';

import type { Angle } from '@/domain/observation';
import { downscaleSize, evaluateQuality, type Point3, type QualityReport } from '@/domain/quality';
import type { Detector } from './landmarks';

/** A photo held in browser memory only. `url` is an object URL that must be revoked on wipe. */
export type Capture = {
  angle: Angle;
  blob: Blob;
  url: string;
  width: number;
  height: number;
  landmarks: Point3[];
  report: QualityReport;
};

const METRIC_WIDTH = 480;

/** Pixels of a source scaled to METRIC_WIDTH, for the quality metrics. */
export function metricPixels(
  src: CanvasImageSource,
  w: number,
  h: number,
): { rgba: Uint8ClampedArray; width: number; height: number } {
  const mw = Math.min(METRIC_WIDTH, w);
  const mh = Math.round((h / w) * mw);
  const c = document.createElement('canvas');
  c.width = mw;
  c.height = mh;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, mw, mh);
  const data = ctx.getImageData(0, 0, mw, mh).data;
  c.width = c.height = 0;
  return { rgba: data, width: mw, height: mh };
}

/**
 * Draws the source to a canvas (unmirrored), downscales to at most 1024 px on the long edge, re-encodes
 * as JPEG quality 0.85 (this drops EXIF and location metadata), and runs the quality gate on the result.
 */
export async function captureFrom(
  src: CanvasImageSource,
  w: number,
  h: number,
  angle: Angle,
  detector: Detector,
): Promise<Capture> {
  const size = downscaleSize(w, h, 1024);
  const canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  canvas.getContext('2d')!.drawImage(src, 0, 0, size.w, size.h);
  const faces = detector.detect(canvas, performance.now());
  const px = metricPixels(canvas, size.w, size.h);
  const report = evaluateQuality({ angle, faces, ...px });
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode'))), 'image/jpeg', 0.85),
  );
  canvas.width = canvas.height = 0;
  return {
    angle,
    blob,
    url: URL.createObjectURL(blob),
    width: size.w,
    height: size.h,
    landmarks: faces[0] ?? [],
    report,
  };
}

export const UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const UPLOAD_MAX_BYTES = 10 * 1024 * 1024;

/** Upload fallback: the same pipeline and checks as the camera. EXIF orientation is applied, then dropped. */
export async function captureFromFile(file: File, angle: Angle, detector: Detector): Promise<Capture> {
  if (!UPLOAD_TYPES.includes(file.type) || file.size > UPLOAD_MAX_BYTES) throw new Error('type');
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    return await captureFrom(bmp, bmp.width, bmp.height, angle, detector);
  } finally {
    bmp.close();
  }
}
