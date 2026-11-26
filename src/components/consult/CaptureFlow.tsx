'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as copy from '@/copy/id';
import { fill } from '@/copy/id';
import { ANGLES, type Angle } from '@/domain/taxonomy';
import type { QualityReport } from '@/domain/quality';
import { loadDetector, type Detector } from '@/lib/landmarks';
import { CAPTURE_ASPECT, captureFromStill, grabStill, liveFrame, type Capture } from '@/lib/image';

type Mode = 'loading' | 'live' | 'processing' | 'review' | 'denied' | 'nocamera';

/** Consecutive passing frames required before the shutter is enabled ("Tahan sebentar"). */
const STABLE_FRAMES = 4;
/** Live check rate: about 5 per second keeps the guidance responsive and the main thread free. */
const TICK_MS = 190;

/**
 * Guided capture of front, left, and right (prompt 8.1; owner feedback 2026-11-26, D072):
 * one full screen without scrolling, photos mandatory (no upload, no skip), the camera freezes on the
 * shot at once, and the photo uses exactly the 3:4 framing of the preview. The camera is requested
 * only here, after both consents. Live checks run on the device with MediaPipe.
 */
export function CaptureFlow({
  onDone,
  onFallback,
}: {
  onDone: (captures: Partial<Record<Angle, Capture>>) => void;
  /** Only offered when the camera cannot be used at all, so the consultation never dead-ends. */
  onFallback: () => void;
}) {
  const [idx, setIdx] = useState(0);
  const angle = ANGLES[idx]!;
  const [mode, setMode] = useState<Mode>('loading');
  const [live, setLive] = useState<QualityReport | null>(null);
  const [stable, setStable] = useState(0);
  const [review, setReview] = useState<Capture | null>(null);
  const [captures, setCaptures] = useState<Partial<Record<Angle, Capture>>>({});
  const [flash, setFlash] = useState(0);
  const [camSize, setCamSize] = useState<{ w: number; h: number } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const frozenRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<Detector | null>(null);
  const angleRef = useRef<Angle>(angle);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const capturesRef = useRef(captures);

  useEffect(() => {
    angleRef.current = angle;
    if (typeof window !== 'undefined') window.__SB_TEST_ANGLE__ = angle;
    headingRef.current?.focus({ preventScroll: true });
  }, [angle]);
  useEffect(() => {
    capturesRef.current = captures;
  }, [captures]);

  // The camera viewport is the largest 3:4 box that fits the stage (no scrolling on any screen).
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const fit = () => {
      const r = el.getBoundingClientRect();
      const w = Math.floor(Math.min(r.width, r.height * CAPTURE_ASPECT));
      setCamSize({ w, h: Math.floor(w / CAPTURE_ASPECT) });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Start the detector and the camera (again after "Coba Lagi").
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        detectorRef.current = await loadDetector();
      } catch {
        if (!cancelled) setMode('nocamera');
        return;
      }
      try {
        if (!navigator.mediaDevices?.getUserMedia)
          throw Object.assign(new Error('unsupported'), { name: 'NotFoundError' });
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const v = videoRef.current;
        if (v) {
          v.srcObject = stream;
          await v.play().catch(() => {});
        }
        setMode('live');
      } catch (err) {
        if (cancelled) return;
        const name = (err as Error)?.name ?? '';
        setMode(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'nocamera');
      }
    })();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [attempt]);

  // Live quality loop on the same 3:4 crop the preview shows.
  useEffect(() => {
    if (mode !== 'live') return;
    const t = setInterval(() => {
      const v = videoRef.current;
      const d = detectorRef.current;
      if (!v || !d || v.readyState < 2 || !v.videoWidth) return;
      const r = liveFrame(v, d, angleRef.current);
      setLive(r);
      setStable((s) => (r.passed ? s + 1 : 0));
    }, TICK_MS);
    return () => clearInterval(t);
  }, [mode]);

  const take = useCallback(async () => {
    const v = videoRef.current;
    const d = detectorRef.current;
    const frozen = frozenRef.current;
    if (!v || !d || !frozen) return;
    // Freeze at once: grab the frame, show it mirrored (as the preview was), pause the video.
    const still = grabStill(v);
    frozen.width = still.width;
    frozen.height = still.height;
    const ctx = frozen.getContext('2d')!;
    ctx.save();
    ctx.translate(still.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(still, 0, 0);
    ctx.restore();
    v.pause();
    setFlash((f) => f + 1);
    setMode('processing');
    const c = await captureFromStill(still, angleRef.current, d);
    still.width = still.height = 0;
    setReview(c);
    setMode('review');
  }, []);

  const resume = () => {
    setReview(null);
    setLive(null);
    setStable(0);
    void videoRef.current?.play().catch(() => {});
    setMode(streamRef.current ? 'live' : 'nocamera');
  };

  const retake = () => {
    if (review) URL.revokeObjectURL(review.url);
    resume();
  };

  const useIt = () => {
    if (!review) return;
    const next = { ...capturesRef.current, [angle]: review };
    setCaptures(next);
    if (idx + 1 >= ANGLES.length) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      onDone(next);
      return;
    }
    setIdx(idx + 1);
    resume();
  };

  const hint = live
    ? live.passed
      ? stable >= STABLE_FRAMES
        ? copy.photo.ready
        : copy.photo.holdStill
      : copy.photo.hints[live.issues[0]!]
    : copy.photo.starting;
  const ready = mode === 'live' && stable >= STABLE_FRAMES;
  const frozenVisible = mode === 'processing' || mode === 'review';
  const reviewIssues =
    review && !review.report.passed ? review.report.issues.map((i) => copy.photo.hints[i]).join(', ') : null;
  const isLast = idx === ANGLES.length - 1;

  return (
    <section className="capture fit page-enter" aria-labelledby="cap-title">
      <aside className="capture-panel">
        <ol className="capture-steps" aria-label="Langkah foto">
          {ANGLES.map((a, i) => {
            const done = captures[a];
            return (
              <li key={a} className={i === idx ? 'active' : done ? 'done' : ''}>
                <span className="thumb">{done ? <img src={done.url} alt="" /> : <b>{i + 1}</b>}</span>
                <span>{copy.photo.angles[a]}</span>
              </li>
            );
          })}
        </ol>
        <div className="capture-text">
          <div className="eyebrow">{fill(copy.photo.stepLabel, { n: idx + 1 })}</div>
          <h1 id="cap-title" ref={headingRef} tabIndex={-1}>
            {copy.photo.angles[angle]}
          </h1>
          <p>{mode === 'review' ? copy.photo.captured : copy.photo.angleInstruction[angle]}</p>
          <ul className="tips" aria-label="Tips foto">
            {copy.photo.tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
        {reviewIssues && (
          <p className="capture-issue" role="alert">
            {reviewIssues}
          </p>
        )}
        <div className="capture-actions">
          {(mode === 'live' || mode === 'loading') && (
            <button
              className="btn btn-primary btn-xl btn-shine shutter"
              disabled={!ready}
              onClick={take}
              data-testid="shutter"
            >
              <span className="shutter-dot" aria-hidden="true" />
              {copy.photo.capture}
            </button>
          )}
          {mode === 'processing' && (
            <button className="btn btn-primary btn-xl" disabled>
              {copy.photo.holdStill}
            </button>
          )}
          {mode === 'review' && review && (
            <>
              <button className="btn btn-secondary" onClick={retake} data-testid="retake">
                ↺ {copy.photo.retake}
              </button>
              <button
                className="btn btn-primary btn-shine"
                disabled={!review.report.passed}
                onClick={useIt}
                data-testid="use-photo"
              >
                {isLast ? copy.photo.useFinish : copy.photo.useNext}
              </button>
            </>
          )}
          {(mode === 'denied' || mode === 'nocamera') && (
            <>
              <button
                className="btn btn-primary"
                onClick={() => setAttempt((a) => a + 1)}
                data-testid="retry-camera"
              >
                {copy.photo.retryCamera}
              </button>
              <button className="btn btn-ghost btn-sm" onClick={onFallback} data-testid="photo-fallback">
                {copy.photo.fallbackSkip}
              </button>
            </>
          )}
        </div>
      </aside>

      <div className="capture-stage" ref={stageRef}>
        <div className="cam" style={camSize ? { width: camSize.w, height: camSize.h } : undefined}>
          <video
            ref={videoRef}
            className={`cam-video ${frozenVisible || mode === 'denied' || mode === 'nocamera' ? 'is-hidden' : ''}`}
            playsInline
            muted
            aria-label="Pratinjau kamera"
          />
          <canvas
            ref={frozenRef}
            className={`cam-frozen ${frozenVisible ? 'is-shown' : ''}`}
            aria-label={`Foto ${copy.photo.angles[angle]}`}
            role="img"
          />
          {flash > 0 && <span key={flash} className="cam-flash" aria-hidden="true" />}
          {(mode === 'live' || mode === 'loading') && (
            <svg
              className={`guide ${ready ? 'ok' : ''}`}
              viewBox="0 0 300 400"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <mask id="oval-mask">
                  <rect width="300" height="400" fill="white" />
                  <ellipse cx="150" cy="190" rx={angle === 'front' ? 100 : 88} ry="136" fill="black" />
                </mask>
              </defs>
              <rect width="300" height="400" fill="rgba(11,34,66,0.38)" mask="url(#oval-mask)" />
              <ellipse className="guide-oval" cx="150" cy="190" rx={angle === 'front' ? 100 : 88} ry="136" />
            </svg>
          )}
          {ready && <i className="cam-scan" aria-hidden="true" />}
          {mode === 'live' && (
            <div
              className={`hint ${ready ? 'ok' : ''}`}
              role="status"
              aria-live="polite"
              data-testid="capture-hint"
            >
              {hint}
            </div>
          )}
          {mode === 'loading' && (
            <div className="hint" role="status">
              {copy.photo.loadingModel}
            </div>
          )}
          {(mode === 'denied' || mode === 'nocamera') && (
            <div className="cam-message" role="alert">
              <p>{mode === 'denied' ? copy.photo.cameraDenied : copy.photo.cameraUnavailable}</p>
              <p className="small">{copy.photo.fallbackNote}</p>
            </div>
          )}
          {mode === 'review' && review?.report.passed && (
            <span className="cam-ok" aria-hidden="true">
              ✓
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
