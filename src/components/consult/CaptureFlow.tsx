'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import * as copy from '@/copy/id';
import { fill } from '@/copy/id';
import { ANGLES, type Angle } from '@/domain/taxonomy';
import { evaluateQuality, type QualityReport } from '@/domain/quality';
import { loadDetector, type Detector } from '@/lib/landmarks';
import { captureFrom, captureFromFile, metricPixels, UPLOAD_TYPES, type Capture } from '@/lib/image';

type Mode = 'loading' | 'live' | 'review' | 'nocamera';

/** Consecutive passing frames required before the shutter is enabled ("Tahan posisi"). */
const STABLE_FRAMES = 4;
const TICK_MS = 140;

/**
 * Guided capture of front, left, and right (prompt 8.1). The camera is requested only here, after
 * consent B. Live checks run on-device with MediaPipe; nothing leaves the browser in this component.
 */
export function CaptureFlow({
  onDone,
  onCancel,
}: {
  onDone: (captures: Partial<Record<Angle, Capture>>) => void;
  onCancel: () => void;
}) {
  const [idx, setIdx] = useState(0);
  const angle = ANGLES[idx]!;
  const [mode, setMode] = useState<Mode>('loading');
  const [live, setLive] = useState<QualityReport | null>(null);
  const [stable, setStable] = useState(0);
  const [review, setReview] = useState<Capture | null>(null);
  const [captures, setCaptures] = useState<Partial<Record<Angle, Capture>>>({});
  const [busy, setBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<Detector | null>(null);
  const angleRef = useRef<Angle>(angle);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const capturesRef = useRef(captures);

  useEffect(() => {
    angleRef.current = angle;
    if (typeof window !== 'undefined') window.__SB_TEST_ANGLE__ = angle;
    headingRef.current?.focus();
  }, [angle]);
  useEffect(() => {
    capturesRef.current = captures;
  }, [captures]);

  // Start the detector and the camera once.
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
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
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
      } catch {
        if (!cancelled) setMode('nocamera');
      }
    })();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  // Live quality loop.
  useEffect(() => {
    if (mode !== 'live') return;
    const t = setInterval(() => {
      const v = videoRef.current;
      const d = detectorRef.current;
      if (!v || !d || v.readyState < 2 || !v.videoWidth) return;
      const faces = d.detect(v, performance.now());
      const px = metricPixels(v, v.videoWidth, v.videoHeight);
      const r = evaluateQuality({ angle: angleRef.current, faces, ...px });
      setLive(r);
      setStable((s) => (r.passed ? s + 1 : 0));
    }, TICK_MS);
    return () => clearInterval(t);
  }, [mode]);

  const take = useCallback(async () => {
    const v = videoRef.current;
    const d = detectorRef.current;
    if (!v || !d) return;
    setBusy(true);
    try {
      const c = await captureFrom(v, v.videoWidth, v.videoHeight, angleRef.current, d);
      setReview(c);
      setMode('review');
    } finally {
      setBusy(false);
    }
  }, []);

  const finishAngle = (c: Capture | null) => {
    const next = { ...capturesRef.current };
    if (c) next[angle] = c;
    setCaptures(next);
    setReview(null);
    setLive(null);
    setStable(0);
    setUploadError(null);
    if (idx + 1 >= ANGLES.length) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      onDone(next);
    } else {
      setIdx(idx + 1);
      setMode(streamRef.current ? 'live' : 'nocamera');
    }
  };

  const retake = () => {
    if (review) URL.revokeObjectURL(review.url);
    setReview(null);
    setStable(0);
    setMode(streamRef.current ? 'live' : 'nocamera');
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setUploadError(null);
    setBusy(true);
    try {
      const d = detectorRef.current ?? (await loadDetector());
      detectorRef.current = d;
      const c = await captureFromFile(f, angle, d);
      setReview(c);
      setMode('review');
    } catch {
      setUploadError(copy.photo.uploadHint);
    } finally {
      setBusy(false);
    }
  };

  const hint = live
    ? live.passed
      ? stable >= STABLE_FRAMES
        ? copy.photo.ready
        : copy.photo.holdStill
      : copy.photo.hints[live.issues[0]!]
    : copy.photo.starting;
  const ready = mode === 'live' && stable >= STABLE_FRAMES && !busy;
  const reviewIssues =
    review && !review.report.passed ? review.report.issues.map((i) => copy.photo.hints[i]).join(', ') : null;

  return (
    <section className="card fade-in" aria-labelledby="cap-title">
      <div className="angle-steps" aria-hidden="true">
        {ANGLES.map((a, i) => (
          <span key={a} className={i === idx ? 'active' : captures[a] ? 'done' : ''}>
            {copy.photo.angles[a]}
          </span>
        ))}
      </div>
      <h1 id="cap-title" className="title-md" ref={headingRef} tabIndex={-1} style={{ textAlign: 'center' }}>
        {copy.photo.angles[angle]} · {copy.photo.angleInstruction[angle]}
      </h1>
      <p className="muted small" style={{ textAlign: 'center' }}>
        {copy.photo.tips}
      </p>

      <div className="camera">
        {/* The video stays mounted for the whole flow, so the camera stream survives the photo review. */}
        <video
          ref={videoRef}
          className="mirror"
          playsInline
          muted
          aria-label="Pratinjau kamera"
          hidden={mode !== 'live' && mode !== 'loading'}
        />
        {mode === 'review' && review && (
          <img src={review.url} alt={`Pratinjau foto ${copy.photo.angles[angle]}`} />
        )}
        {mode !== 'review' && mode !== 'nocamera' && (
          <svg
            className={`guide ${ready ? 'ok' : ''}`}
            viewBox="0 0 300 400"
            preserveAspectRatio="xMidYMid meet"
            aria-hidden="true"
          >
            <ellipse cx="150" cy="190" rx={angle === 'front' ? 92 : 80} ry="122" />
          </svg>
        )}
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
        {mode === 'nocamera' && (
          <div className="hint" role="status">
            {copy.photo.cameraDenied}
          </div>
        )}
      </div>

      {reviewIssues && (
        <p className="notice" role="alert" style={{ marginTop: 12 }}>
          {fill(copy.photo.uploadRejected, { reason: reviewIssues })}
        </p>
      )}
      {uploadError && (
        <p className="notice" role="alert" style={{ marginTop: 12 }}>
          {uploadError}
        </p>
      )}

      <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}>
        {mode === 'live' && (
          <button className="btn btn-primary" disabled={!ready} onClick={take} data-testid="shutter">
            {copy.photo.capture}
          </button>
        )}
        {mode === 'review' && review && (
          <>
            <button className="btn btn-secondary" onClick={retake} data-testid="retake">
              {copy.photo.retake}
            </button>
            <button
              className="btn btn-primary"
              disabled={!review.report.passed}
              onClick={() => finishAngle(review)}
              data-testid="use-photo"
            >
              {copy.photo.useThis}
            </button>
          </>
        )}
        {mode !== 'review' && (
          <label className="btn btn-secondary">
            {copy.photo.upload}
            <input
              type="file"
              accept={UPLOAD_TYPES.join(',')}
              className="sr-only"
              data-testid="upload"
              onChange={(e) => {
                void onFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
        )}
        {angle !== 'front' && mode !== 'review' && (
          <button className="btn btn-ghost" onClick={() => finishAngle(null)} data-testid="skip-angle">
            {copy.photo.skipAngle}
          </button>
        )}
        {angle === 'front' && mode !== 'review' && (
          <button className="btn btn-ghost" onClick={onCancel} data-testid="cancel-photo">
            {copy.photo.skipPhoto}
          </button>
        )}
      </div>
      <p className="small muted" style={{ textAlign: 'center' }}>
        {copy.photo.uploadHint} {copy.photo.glasses}.
      </p>
    </section>
  );
}
