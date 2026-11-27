import { loadCanonical, type V3 } from '../../scripts/derive-regions';

/**
 * Synthetic MediaPipe-style landmarks from the canonical face model (no real face involved).
 * Used to verify region polygons and pose estimation, and injected into the browser by e2e tests
 * in place of the MediaPipe detector.
 */

export type Landmark = { x: number; y: number; z: number };

/**
 * Projects the canonical mesh rotated by `yawDeg` (positive shows the person's LEFT cheek, i.e. the
 * person turned to their right) into normalised image coordinates of a frame of `w` by `h` pixels.
 * The face spans about `faceFrac` of the frame height. Returns 478 points (10 iris points appended).
 */
export function syntheticLandmarks(
  yawDeg: number,
  w = 960,
  h = 1280,
  faceFrac = 0.55,
  rollDeg = 0,
): Landmark[] {
  const v: V3[] = loadCanonical();
  const t = (yawDeg * Math.PI) / 180;
  const rr = (rollDeg * Math.PI) / 180;
  const scale = (faceFrac * h) / 18; // canonical face is about 18 cm tall
  const pts = v.map(([x, y, z]) => {
    // Rotation about the vertical axis that brings +x (the person's left) toward the camera (+z).
    const xr = x * Math.cos(t) - z * Math.sin(t);
    const zr = z * Math.cos(t) + x * Math.sin(t);
    // Roll in the image plane.
    const xi = xr * Math.cos(rr) - -y * Math.sin(rr);
    const yi = xr * Math.sin(rr) + -y * Math.cos(rr);
    return { x: (w / 2 + xi * scale) / w, y: (h / 2 + yi * scale) / h, z: (-zr * scale) / w };
  });
  const eye = (a: number, b: number) => ({
    x: (pts[a]!.x + pts[b]!.x) / 2,
    y: (pts[a]!.y + pts[b]!.y) / 2,
    z: (pts[a]!.z + pts[b]!.z) / 2,
  });
  for (let i = 0; i < 5; i++) pts.push(eye(33, 133));
  for (let i = 0; i < 5; i++) pts.push(eye(263, 362));
  return pts;
}
