import type { Angle } from './observation';

/**
 * Client-side photo quality gate (prompt 8.1). Pure functions over pixels and landmarks, so they are
 * unit tested in Node and reused by the camera flow and the upload fallback.
 * All thresholds live in QUALITY_THRESHOLDS and are tuned during evaluation (docs/EVALUATION.md).
 */

export const QUALITY_THRESHOLDS = {
  /** Face bounding box area as a share of the frame. */
  minFaceArea: 0.08,
  maxFaceArea: 0.65,
  /** Distance of the face centre from the frame centre, as a share of the frame size. */
  maxCenterOffset: 0.14,
  /** Mean luma (0 to 255) on the face region. */
  minLuma: 70,
  maxLuma: 205,
  /** Variance of the Laplacian on the grey face crop (resized to 256 px wide). */
  minSharpness: 40,
  /** Head pose targets in degrees. Positive yaw: the person turns toward their own left (shows the left cheek). */
  front: { maxAbsYaw: 10 },
  side: { minAbsYaw: 22, maxAbsYaw: 48 },
  maxAbsRoll: 12,
  /** Colour cast: ratio limits on mean channel values over the face. */
  maxBlueOverRed: 1.0,
  maxGreenOverRed: 1.06,
  minRedOverGreen: 0.9,
  /** Heavy filter heuristic: very low pixel noise with very smooth skin. */
  minNoiseForNoFilter: 1.2,
} as const;

export type Thresholds = typeof QUALITY_THRESHOLDS;

export type Point3 = { x: number; y: number; z: number };

export type QualityIssueKey =
  | 'no_face'
  | 'multiple_faces'
  | 'too_far'
  | 'too_close'
  | 'off_center'
  | 'too_dark'
  | 'too_bright'
  | 'blurry'
  | 'turn_more'
  | 'turn_less'
  | 'look_straight'
  | 'tilted'
  | 'color_cast'
  | 'heavy_filter';

export type QualityReport = {
  passed: boolean;
  issues: QualityIssueKey[];
  metrics: {
    faces: number;
    faceArea: number;
    centerOffset: number;
    luma: number;
    sharpness: number;
    yaw: number;
    roll: number;
  };
};

/** Luma (BT.601) of RGBA pixels inside a rectangle. */
export function meanLuma(rgba: Uint8ClampedArray, width: number, rect: Rect): number {
  let sum = 0;
  let n = 0;
  for (let y = rect.y; y < rect.y + rect.h; y++) {
    for (let x = rect.x; x < rect.x + rect.w; x++) {
      const i = (y * width + x) * 4;
      sum += 0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!;
      n++;
    }
  }
  return n ? sum / n : 0;
}

export type Rect = { x: number; y: number; w: number; h: number };

export function meanRgb(rgba: Uint8ClampedArray, width: number, rect: Rect): [number, number, number] {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = rect.y; y < rect.y + rect.h; y++) {
    for (let x = rect.x; x < rect.x + rect.w; x++) {
      const i = (y * width + x) * 4;
      r += rgba[i]!;
      g += rgba[i + 1]!;
      b += rgba[i + 2]!;
      n++;
    }
  }
  return n ? [r / n, g / n, b / n] : [0, 0, 0];
}

/** Grey values (0 to 255) of a rectangle as a dense array, row major. */
export function toGrey(rgba: Uint8ClampedArray, width: number, rect: Rect): Float32Array {
  const out = new Float32Array(rect.w * rect.h);
  for (let y = 0; y < rect.h; y++) {
    for (let x = 0; x < rect.w; x++) {
      const i = ((rect.y + y) * width + rect.x + x) * 4;
      out[y * rect.w + x] = 0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!;
    }
  }
  return out;
}

/** Variance of the 4-neighbour Laplacian: a standard focus measure (higher is sharper). */
export function laplacianVariance(grey: Float32Array, w: number, h: number): number {
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const c = grey[y * w + x]!;
      const v =
        grey[(y - 1) * w + x]! + grey[(y + 1) * w + x]! + grey[y * w + x - 1]! + grey[y * w + x + 1]! - 4 * c;
      sum += v;
      sumSq += v * v;
      n++;
    }
  }
  if (!n) return 0;
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

/** Median absolute deviation of the Laplacian: a rough pixel noise estimate (beauty filters remove noise). */
export function noiseEstimate(grey: Float32Array, w: number, h: number): number {
  const vals: number[] = [];
  for (let y = 1; y < h - 1; y += 2) {
    for (let x = 1; x < w - 1; x += 2) {
      const c = grey[y * w + x]!;
      vals.push(
        Math.abs(
          grey[(y - 1) * w + x]! +
            grey[(y + 1) * w + x]! +
            grey[y * w + x - 1]! +
            grey[y * w + x + 1]! -
            4 * c,
        ),
      );
    }
  }
  if (!vals.length) return 0;
  vals.sort((a, b) => a - b);
  return vals[Math.floor(vals.length / 2)]!;
}

/** MediaPipe landmark indices used for pose: face edges and outer eye corners. */
export const POSE_LANDMARKS = {
  faceRight: 234,
  faceLeft: 454,
  eyeRightOuter: 33,
  eyeLeftOuter: 263,
  noseTip: 1,
} as const;

/**
 * Yaw and roll in degrees from normalised MediaPipe landmarks (x by width, y by height, z on the x scale).
 * Yaw is the rotation of the line between the two face edges in the x-z plane. Positive yaw means the
 * person turned toward their own left, showing their left cheek to the camera (unmirrored image).
 */
export function headPose(
  lm: readonly Point3[],
  width: number,
  height: number,
): { yaw: number; roll: number } {
  const a = lm[POSE_LANDMARKS.faceRight];
  const b = lm[POSE_LANDMARKS.faceLeft];
  const e1 = lm[POSE_LANDMARKS.eyeRightOuter];
  const e2 = lm[POSE_LANDMARKS.eyeLeftOuter];
  if (!a || !b || !e1 || !e2) return { yaw: NaN, roll: NaN };
  const dx = (b.x - a.x) * width;
  const dz = (b.z - a.z) * width;
  const yaw = (Math.atan2(dz, dx) * 180) / Math.PI;
  const roll = (Math.atan2((e2.y - e1.y) * height, (e2.x - e1.x) * width) * 180) / Math.PI;
  return { yaw: -yaw, roll };
}

export function boundingBox(lm: readonly Point3[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const p of lm) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
}

/** Yaw that the given angle needs, as a signed check. Left = the person shows their left cheek. */
export function yawIssue(
  angle: Angle,
  yaw: number,
  t: Thresholds = QUALITY_THRESHOLDS,
): QualityIssueKey | null {
  if (Number.isNaN(yaw)) return 'no_face';
  if (angle === 'front') return Math.abs(yaw) > t.front.maxAbsYaw ? 'look_straight' : null;
  const signed = angle === 'left' ? yaw : -yaw;
  if (signed < t.side.minAbsYaw) return 'turn_more';
  if (signed > t.side.maxAbsYaw) return 'turn_less';
  return null;
}

export type GateInput = {
  angle: Angle;
  faces: readonly (readonly Point3[])[];
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
};

/** Runs every check and returns the issues in the order a person should fix them. */
export function evaluateQuality(input: GateInput, t: Thresholds = QUALITY_THRESHOLDS): QualityReport {
  const metrics = {
    faces: input.faces.length,
    faceArea: 0,
    centerOffset: 0,
    luma: 0,
    sharpness: 0,
    yaw: NaN,
    roll: NaN,
  };
  if (input.faces.length === 0) return { passed: false, issues: ['no_face'], metrics };
  if (input.faces.length > 1) return { passed: false, issues: ['multiple_faces'], metrics };
  const lm = input.faces[0]!;
  const issues: QualityIssueKey[] = [];
  const bb = boundingBox(lm);
  const bw = Math.max(0, bb.maxX - bb.minX);
  const bh = Math.max(0, bb.maxY - bb.minY);
  metrics.faceArea = bw * bh;
  const cx = (bb.minX + bb.maxX) / 2 - 0.5;
  const cy = (bb.minY + bb.maxY) / 2 - 0.5;
  metrics.centerOffset = Math.hypot(cx, cy);
  if (metrics.faceArea < t.minFaceArea) issues.push('too_far');
  else if (metrics.faceArea > t.maxFaceArea) issues.push('too_close');
  if (input.angle === 'front' && metrics.centerOffset > t.maxCenterOffset) issues.push('off_center');

  const rect: Rect = {
    x: Math.max(0, Math.floor(bb.minX * input.width)),
    y: Math.max(0, Math.floor(bb.minY * input.height)),
    w: Math.max(
      1,
      Math.min(input.width, Math.ceil(bb.maxX * input.width)) -
        Math.max(0, Math.floor(bb.minX * input.width)),
    ),
    h: Math.max(
      1,
      Math.min(input.height, Math.ceil(bb.maxY * input.height)) -
        Math.max(0, Math.floor(bb.minY * input.height)),
    ),
  };
  metrics.luma = meanLuma(input.rgba, input.width, rect);
  if (metrics.luma < t.minLuma) issues.push('too_dark');
  else if (metrics.luma > t.maxLuma) issues.push('too_bright');

  const grey = toGrey(input.rgba, input.width, rect);
  metrics.sharpness = laplacianVariance(grey, rect.w, rect.h);
  if (metrics.sharpness < t.minSharpness) issues.push('blurry');

  const pose = headPose(lm, input.width, input.height);
  metrics.yaw = pose.yaw;
  metrics.roll = pose.roll;
  const yi = yawIssue(input.angle, pose.yaw, t);
  if (yi) issues.push(yi);
  if (Math.abs(pose.roll) > t.maxAbsRoll) issues.push('tilted');

  const [r, g, b] = meanRgb(input.rgba, input.width, rect);
  if (
    r > 0 &&
    (b / r > t.maxBlueOverRed || g / r > t.maxGreenOverRed || r / Math.max(g, 1) < t.minRedOverGreen)
  ) {
    issues.push('color_cast');
  }
  if (metrics.sharpness >= t.minSharpness && noiseEstimate(grey, rect.w, rect.h) < t.minNoiseForNoFilter) {
    issues.push('heavy_filter');
  }
  return { passed: issues.length === 0, issues, metrics };
}

/** Target size for the upload: long edge at most 1024 px. */
export function downscaleSize(w: number, h: number, maxEdge = 1024): { w: number; h: number } {
  const s = Math.min(1, maxEdge / Math.max(w, h));
  return { w: Math.round(w * s), h: Math.round(h * s) };
}
