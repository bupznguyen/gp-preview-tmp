// track.js — builds the circuit from its control points (Catmull-Rom spline,
// densely sampled) and answers the geometry questions the cars and renderer
// ask: where is arc position s, how far is this car from the centreline, how
// sharp is the corner ahead.

import { TRACK_CONTROL_POINTS, TRACK_HALF_WIDTH, TRACK_SAMPLES } from './config.js';
import { clamp, wrapDistance } from './random.js';

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

export function buildTrack() {
  const ctrl = TRACK_CONTROL_POINTS;
  const n = ctrl.length;
  const raw = [];
  const perSegment = Math.ceil(TRACK_SAMPLES / n);
  for (let i = 0; i < n; i += 1) {
    const p0 = ctrl[(i - 1 + n) % n];
    const p1 = ctrl[i];
    const p2 = ctrl[(i + 1) % n];
    const p3 = ctrl[(i + 2) % n];
    for (let j = 0; j < perSegment; j += 1) raw.push(catmullRom(p0, p1, p2, p3, j / perSegment));
  }
  // Cumulative arc length at each sample; tangents from neighbours.
  const count = raw.length;
  const cum = new Array(count + 1).fill(0);
  for (let i = 1; i <= count; i += 1) {
    const a = raw[i - 1];
    const b = raw[i % count];
    cum[i] = cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y);
  }
  const total = cum[count];
  const samples = raw.map((p, i) => {
    const prev = raw[(i - 1 + count) % count];
    const next = raw[(i + 1) % count];
    const ang = Math.atan2(next.y - prev.y, next.x - prev.x);
    return { x: p.x, y: p.y, tx: Math.cos(ang), ty: Math.sin(ang), angle: ang, s: cum[i] };
  });
  // The start/finish line sits on the bottom straight, just east of its west end.
  let startS = 0;
  let best = Infinity;
  for (const sm of samples) {
    const d = Math.hypot(sm.x - 470, sm.y - 608);
    if (d < best) { best = d; startS = sm.s; }
  }
  return { samples, total, halfWidth: TRACK_HALF_WIDTH, startS };
}

// Point + tangent at undirected arc position s (wraps around the loop).
export function sampleAt(track, s) {
  const { samples, total } = track;
  let target = s % total;
  if (target < 0) target += total;
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].s < target) lo = mid + 1; else hi = mid;
  }
  const idx = lo % samples.length;
  const cur = samples[idx];
  const prev = samples[(idx - 1 + samples.length) % samples.length];
  const segLen = (cur.s - prev.s + total) % total || 1;
  const frac = clamp(((target - prev.s + total) % total) / segLen, 0, 1);
  return {
    x: prev.x + (cur.x - prev.x) * frac,
    y: prev.y + (cur.y - prev.y) * frac,
    tx: cur.tx,
    ty: cur.ty,
    angle: cur.angle,
    idx,
  };
}

// Nearest centreline sample to (x, y), searching a window around hintIdx so a
// car is tracked continuously instead of snapping across the infield.
export function locate(track, x, y, hintIdx) {
  const { samples } = track;
  const count = samples.length;
  let bestIdx = hintIdx;
  let bestD2 = Infinity;
  const WINDOW = 90;
  for (let k = -WINDOW; k <= WINDOW; k += 1) {
    const i = (hintIdx + k + count * 2) % count;
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) { bestD2 = d2; bestIdx = i; }
  }
  const sm = samples[bestIdx];
  // Lateral offset: positive to the left of travel direction.
  const lat = -(x - sm.x) * sm.ty + (y - sm.y) * sm.tx;
  return { idx: bestIdx, s: sm.s, lat, dist: Math.sqrt(bestD2) };
}

// Tangent-angle change (radians of turning) accumulated over the next
// `lookAhead` px of travel in direction dir starting at directed distance.
export function curvatureAhead(track, distDirected, dir, lookAhead) {
  const steps = 6;
  let turn = 0;
  let prev = null;
  for (let i = 0; i <= steps; i += 1) {
    const q = distDirected + (lookAhead * i) / steps;
    const s = dir > 0 ? q : -q;
    const sm = sampleAt(track, s);
    if (prev !== null) {
      let d = sm.angle - prev;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      turn += Math.abs(d);
    }
    prev = sm.angle;
  }
  return turn;
}

// Convert a continuous directed distance into an undirected arc position.
export function directedToArc(track, distDirected, dir) {
  const q = dir > 0 ? distDirected : -distDirected;
  let s = q % track.total;
  if (s < 0) s += track.total;
  return s;
}

export function directedDelta(track, prevS, newS, dir) {
  const raw = dir > 0 ? newS - prevS : prevS - newS;
  return wrapDistance(raw, track.total);
}
