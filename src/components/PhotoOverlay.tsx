'use client';

import { useEffect, useMemo, useRef } from 'react';
import type { Finding } from '@/domain/findings';
import type { Angle } from '@/domain/taxonomy';
import type { Point3 } from '@/domain/quality';
import { drawOverlay } from '@/lib/overlay';
import { mirrorLandmarks } from '@/lib/image';

type Props = {
  url: string;
  width: number;
  height: number;
  angle: Angle;
  /** Unmirrored landmarks; the display photo is mirrored, so they are mirrored here too. */
  landmarks: Point3[];
  findings: Finding[];
  show: boolean;
  alt: string;
  labelFor: (f: Finding) => string;
  /** Mock provider: illustrative markers (the result page labels the simulation). */
  simulated?: boolean;
};

/** The unmodified (mirrored) photo with a separate canvas layer for annotations. */
export function PhotoOverlay({
  url,
  width,
  height,
  angle,
  landmarks,
  findings,
  show,
  alt,
  labelFor,
  simulated = false,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const shown = useMemo(() => mirrorLandmarks(landmarks), [landmarks]);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    if (show && shown.length > 0)
      drawOverlay(ctx, {
        width,
        height,
        angle,
        landmarks: shown,
        findings,
        labelFor,
        mirrored: true,
        simulated,
      });
    else ctx.clearRect(0, 0, width, height);
  }, [show, width, height, angle, shown, findings, labelFor, simulated]);
  return (
    <div className="photo-frame" style={{ aspectRatio: `${width} / ${height}` }}>
      <img src={url} alt={alt} width={width} height={height} />
      <canvas ref={ref} width={width} height={height} aria-hidden="true" />
    </div>
  );
}
