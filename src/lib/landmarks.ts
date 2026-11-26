'use client';

import type { Point3 } from '@/domain/quality';

/**
 * MediaPipe Face Landmarker, self-hosted (public/vendor/mediapipe). Loaded lazily the first time the
 * photo step opens. Runs fully in the browser: landmarks never leave the device.
 *
 * Test hook: end-to-end tests stub the detector by defining `window.__SB_TEST_LANDMARKS__` (synthetic
 * landmarks from the canonical model, prompt 12.1 "MediaPipe is stubbed"). The hook only exists in a
 * build made with NEXT_PUBLIC_E2E=1.
 */

export type Detector = { detect(source: TexImageSource, timestampMs: number): Point3[][] };

declare global {
  interface Window {
    __SB_TEST_LANDMARKS__?: (angleHint: string) => Point3[][];
    __SB_TEST_ANGLE__?: string;
  }
}

let loading: Promise<Detector> | null = null;

export function loadDetector(): Promise<Detector> {
  if (process.env.NEXT_PUBLIC_E2E === '1' && typeof window !== 'undefined' && window.__SB_TEST_LANDMARKS__) {
    const fn = window.__SB_TEST_LANDMARKS__;
    return Promise.resolve({ detect: () => fn(window.__SB_TEST_ANGLE__ ?? 'front') });
  }
  loading ??= (async () => {
    const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
    const fileset = await FilesetResolver.forVisionTasks('/vendor/mediapipe/wasm');
    const create = (delegate: 'GPU' | 'CPU') =>
      FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: '/vendor/mediapipe/face_landmarker.task', delegate },
        runningMode: 'VIDEO',
        numFaces: 2,
        minFaceDetectionConfidence: 0.5,
        minFacePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    let lm;
    try {
      lm = await create('GPU');
    } catch {
      lm = await create('CPU');
    }
    let last = 0;
    return {
      detect(source: TexImageSource, ts: number) {
        // VIDEO mode needs strictly increasing timestamps.
        last = Math.max(ts, last + 1);
        const r = lm.detectForVideo(source, last);
        return (r.faceLandmarks ?? []).map((f) => f.map((p) => ({ x: p.x, y: p.y, z: p.z })));
      },
    } satisfies Detector;
  })();
  loading.catch(() => {
    loading = null;
  });
  return loading;
}
