import { lerp } from '../core/math';
import { FRAME_STRIDE } from '../world/worldFormat';

/** Linear interpolation of the frame at station `s`. Flat arrays; see FRAME_STRIDE. */
export function frameAt(frames: readonly number[], s: number): number[] {
  const count = frames.length / FRAME_STRIDE;
  let i = 1;
  while (i < count - 1 && frames[i * FRAME_STRIDE] < s) i++;
  const a = (i - 1) * FRAME_STRIDE;
  const b = i * FRAME_STRIDE;
  const span = frames[b] - frames[a];
  const t = span > 0 ? (s - frames[a]) / span : 0;
  return Array.from({ length: FRAME_STRIDE }, (_, k) => lerp(frames[a + k], frames[b + k], t));
}

/** The part of a piece between two stations, or null when they do not overlap. */
export function sliceFrames(frames: readonly number[], from: number, to: number): number[] | null {
  const start = Math.max(from, frames[0]);
  const end = Math.min(to, frames[frames.length - FRAME_STRIDE]);
  if (end - start < 1e-4) return null;
  const out = frameAt(frames, start);
  for (let i = 0; i < frames.length; i += FRAME_STRIDE) {
    if (frames[i] > start && frames[i] < end) out.push(...frames.slice(i, i + FRAME_STRIDE));
  }
  out.push(...frameAt(frames, end));
  return out;
}

/** Keeps every nth frame plus both ends, for distant geometry. */
export function decimateFrames(frames: readonly number[], keepEvery: number): number[] {
  const last = frames.length / FRAME_STRIDE - 1;
  const out: number[] = [];
  for (let i = 0; i <= last; i++) {
    if (i % keepEvery === 0 || i === last) {
      out.push(...frames.slice(i * FRAME_STRIDE, (i + 1) * FRAME_STRIDE));
    }
  }
  return out;
}
