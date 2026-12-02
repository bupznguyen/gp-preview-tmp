// Track: a closed Catmull-Rom loop resampled into a dense centreline.
// Everything the race needs — progress, direction, chevrons, puddles, the
// start line — is derived from the samples, so forward and reverse laps share
// exactly the same geometry.

import { TRACK, TRACK_POINTS, PUDDLES } from './config.js';
import { clamp } from './random.js';

// One Catmull-Rom segment between p1 and p2, with p0/p3 as neighbours.
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t
    + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
    + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
  const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t
    + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
    + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
  return [x, y];
}

export function buildTrack(points = TRACK_POINTS, width = TRACK.width) {
  const n = points.length;
  const raw = [];
  // Sample the spline densely, then thin it to ~sampleStep spacing.
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let k = 0; k < 64; k++) raw.push(catmullRom(p0, p1, p2, p3, k / 64));
  }
  const samples = [];
  let acc = 0;
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i];
    const q = raw[(i + 1) % raw.length];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    acc += d;
    if (acc >= TRACK.sampleStep || samples.length === 0) {
      acc -= TRACK.sampleStep; // carry the remainder: spacing stays ~sampleStep
      samples.push({ x: p[0], y: p[1], angle: 0, cum: 0 });
    }
  }
  // Tangents and cumulative distances.
  let length = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    a.angle = Math.atan2(b.y - a.y, b.x - a.x);
    a.cum = length;
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  // The start line is the sample nearest the configured start point.
  let startIndex = 0;
  let best = Infinity;
  for (let i = 0; i < samples.length; i++) {
    const d = Math.hypot(samples[i].x - TRACK.startPoint[0], samples[i].y - TRACK.startPoint[1]);
    if (d < best) { best = d; startIndex = i; }
  }
  const puddles = PUDDLES.map((p) => {
    const idx = Math.floor(p.at * samples.length) % samples.length;
    const s = samples[idx];
    return { x: s.x, y: s.y, radius: p.radius, sample: idx };
  });
  return { samples, length, width, startIndex, puddles };
}

export function sampleCount(track) {
  return track.samples.length;
}

export function sampleAt(track, index) {
  const n = track.samples.length;
  return track.samples[((index % n) + n) % n];
}

// Nearest centreline sample to (x, y), searching a window around a hint so
// the lookup stays O(window) per frame instead of O(track).
export function nearestSample(track, x, y, hint = 0, window = 60) {
  const n = track.samples.length;
  let bestIdx = hint;
  let bestD = Infinity;
  let bestLat = 0;
  for (let k = -window; k <= window; k++) {
    const i = ((hint + k) % n + n) % n;
    const s = track.samples[i];
    const dx = x - s.x;
    const dy = y - s.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      bestIdx = i;
      // Signed lateral offset: positive = left of travel direction.
      bestLat = -dx * Math.sin(s.angle) + dy * Math.cos(s.angle);
    }
  }
  return { index: bestIdx, distance: Math.sqrt(bestD), lateral: bestLat };
}

// Race progress in "track lengths": lap + fraction along the loop, measured
// in the current travel direction. direction is +1 forward, -1 reverse.
export function progressAt(track, sampleIndex, lap, direction) {
  const n = track.samples.length;
  const rel = ((sampleIndex - track.startIndex) % n + n) % n;
  const frac = direction > 0 ? rel / n : 1 - rel / n;
  return lap + frac;
}

// Where a car should aim next: a point `ahead` px along the centreline from
// its sample, in the current direction, with a lateral offset.
export function lookaheadPoint(track, sampleIndex, direction, ahead, lateral = 0) {
  const n = track.samples.length;
  const steps = Math.round(ahead / TRACK.sampleStep) * direction;
  const s = sampleAt(track, sampleIndex + steps);
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  return { x: s.x + nx * lateral, y: s.y + ny * lateral, angle: s.angle };
}

export function isOnTrack(track, x, y, hint) {
  const near = nearestSample(track, x, y, hint);
  return { on: near.distance <= track.width / 2, near };
}

export function puddleAt(track, x, y) {
  for (const p of track.puddles) {
    if (Math.hypot(x - p.x, y - p.y) <= p.radius) return p;
  }
  return null;
}

// Chevron markers painted on the road, one per chevronEvery samples.
export function chevronList(track) {
  const out = [];
  for (let i = 0; i < track.samples.length; i += TRACK.chevronEvery) {
    out.push(sampleAt(track, i));
  }
  return out;
}

export function clampLateral(v) {
  return clamp(v, -TRACK.width / 2 + 12, TRACK.width / 2 - 12);
}
