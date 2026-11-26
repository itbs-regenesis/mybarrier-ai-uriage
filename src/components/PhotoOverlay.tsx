'use client';

import { useEffect, useRef } from 'react';
import type { Finding } from '@/domain/findings';
import type { Angle } from '@/domain/observation';
import type { Point3 } from '@/domain/quality';
import { drawOverlay } from '@/lib/overlay';

type Props = {
  url: string;
  width: number;
  height: number;
  angle: Angle;
  landmarks: Point3[];
  findings: Finding[];
  show: boolean;
  caption: { title: string; text: string };
};

/** The unmodified photo with a separate canvas layer for annotations (toggle hides the layer). */
export function PhotoOverlay({ url, width, height, angle, landmarks, findings, show, caption }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    if (show && landmarks.length > 0) drawOverlay(ctx, { width, height, angle, landmarks, findings });
    else ctx.clearRect(0, 0, width, height);
  }, [show, width, height, angle, landmarks, findings]);
  return (
    <figure className="photo-tile" style={{ margin: 0 }}>
      <img src={url} alt={`Foto ${caption.title}`} width={width} height={height} />
      <canvas ref={ref} width={width} height={height} aria-hidden="true" />
      <figcaption className="caption">
        <strong>{caption.title}</strong>
        {caption.text}
      </figcaption>
    </figure>
  );
}
