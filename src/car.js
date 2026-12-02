// Cars: player physics, rival AI that follows the racing line, and ghosts.
// A ghost is a plain list of poses (x, y, angle, t) recorded live; playing it
// back in reverse order makes the same run race the loop backwards.

import { CAR } from './config.js';
import { clamp, wrapAngle, angleDelta } from './random.js';
import { nearestSample, lookaheadPoint, progressAt, puddleAt } from './track.js';

export function createCar(spec, x, y, angle) {
  return {
    name: spec.name,
    color: spec.color,
    shape: spec.shape,
    topFactor: spec.topFactor ?? 1,
    caution: spec.caution ?? 1,
    lateralTarget: spec.lateral ?? 0,
    x, y, angle,
    speed: 0,
    steer: 0,
    drifting: false,
    offTrack: false,
    inPuddle: false,
    sample: 0,
    lap: 0,
    progress: 0,
    finished: false,
    finishTime: 0,
    lapTimes: [],
    lapStart: 0,
    shake: 0,
  };
}

// One physics step for a driven car. input: {up, down, left, right, drift}.
// grip is the track grip multiplier for this lap (rain, puddles, off-track).
export function stepCar(car, input, dt, track, grip = 1) {
  const near = nearestSample(track, car.x, car.y, car.sample);
  car.sample = near.index;
  car.offTrack = near.distance > track.width / 2;
  car.inPuddle = puddleAt(track, car.x, car.y) !== null;

  let g = grip;
  if (car.offTrack) g *= CAR.offTrackGrip;
  if (car.inPuddle) g *= CAR.puddleGrip;

  // Longitudinal.
  if (input.up) car.speed += CAR.accel * g * dt;
  else if (input.down) car.speed -= (car.speed > 0 ? CAR.brake : CAR.reverseAccel) * dt;
  else car.speed -= car.speed * CAR.drag * dt;
  car.speed = clamp(car.speed, -CAR.maxReverse, CAR.maxSpeed * car.topFactor);

  // Steering: full lock only bites at speed; drifting turns harder, grips less.
  const speedFactor = clamp(Math.abs(car.speed) / 120, 0, 1);
  const lock = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  const turnRate = (input.drift && car.speed > 60 ? CAR.driftTurn : CAR.turnRate) * g;
  car.steer = lock;
  car.drifting = Boolean(input.drift) && car.speed > 60 && lock !== 0;
  car.angle += lock * turnRate * speedFactor * dt * Math.sign(car.speed || 1);

  // Drift scrubs a little speed but keeps the slide alive.
  if (car.drifting) car.speed *= 1 - 0.25 * dt;

  car.x += Math.cos(car.angle) * car.speed * dt;
  car.y += Math.sin(car.angle) * car.speed * dt;
  if (car.shake > 0) car.shake = Math.max(0, car.shake - dt * 3);
  return near;
}

// Rival AI: steer at a lookahead point on the racing line, brake for the
// corner ahead, and rubber-band gently toward the player's progress so the
// field stays close for a whole race.
export function stepRival(car, dt, track, direction, playerProgress, rngJitter = 0) {
  const target = lookaheadPoint(track, car.sample, direction, 90 + Math.abs(car.speed) * 0.35, car.lateralTarget ?? 0);
  const want = Math.atan2(target.y - car.y, target.x - car.x);
  const turn = angleDelta(car.angle, want);
  const cornerAhead = lookaheadPoint(track, car.sample, direction, 150, 0);
  // In reverse the car runs against the centreline tangents, so compare
  // against the direction-adjusted tangent, not the raw one.
  const cornerTurn = Math.abs(angleDelta(car.angle, cornerAhead.angle + (direction < 0 ? Math.PI : 0)));

  // Rubber band: the gap is measured in track lengths, so scale it up —
  // a rival a tenth of a lap ahead should give back ~6% top speed, and a
  // rival a tenth behind should gain ~6%, keeping the field close all race.
  const gap = clamp(playerProgress - car.progress, -1.5, 1.5);
  const band = 1 + clamp(gap * 2, -0.25, 0.25) * 0.32;
  const top = CAR.maxSpeed * car.topFactor * band * (car.caution ?? 1);
  const wantSpeed = cornerTurn > 0.9 ? top * 0.55 : top;

  const input = {
    up: car.speed < wantSpeed,
    down: car.speed > wantSpeed + 20,
    left: turn < -0.06,
    right: turn > 0.06,
    drift: false,
  };
  // Rivals ease off the throttle in a slide instead of drifting.
  const grip = 1;
  stepCar(car, input, dt, track, grip);
  // Keep rivals honest on the line: a soft pull back toward the centreline.
  const near = nearestSample(track, car.x, car.y, car.sample);
  if (Math.abs(near.lateral) > track.width / 2 - 8) {
    const s = track.samples[near.index];
    const nx = -Math.sin(s.angle);
    const ny = Math.cos(s.angle);
    const pull = (track.width / 2 - 8 - Math.abs(near.lateral)) * 0.6;
    car.x += nx * Math.sign(near.lateral) * pull * dt * 10;
    car.y += ny * Math.sign(near.lateral) * pull * dt * 10;
  }
  return near;
}

// Ghost recording: one pose per step while a lap is being driven.
export function recordPose(ghost, car, t) {
  ghost.push({ x: car.x, y: car.y, angle: car.angle, t });
}

// Pose at time t from a recording; reverse=true plays the lap backwards.
export function ghostPoseAt(ghost, t, reverse = false) {
  if (!ghost || ghost.length === 0) return null;
  const span = ghost[ghost.length - 1].t - ghost[0].t;
  if (span <= 0) return ghost[0];
  const tt = reverse ? ghost[ghost.length - 1].t - t : ghost[0].t + t;
  const c = clamp(tt, ghost[0].t, ghost[ghost.length - 1].t);
  let lo = 0;
  let hi = ghost.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (ghost[mid].t <= c) lo = mid; else hi = mid;
  }
  const a = ghost[lo];
  const b = ghost[hi];
  const f = b.t === a.t ? 0 : (c - a.t) / (b.t - a.t);
  return {
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    angle: a.angle + wrapAngle(b.angle - a.angle) * f,
    t: c,
  };
}

// Simple circle collision: push apart, scrub speed, spark.
export function collide(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = CAR.radius * 2 - 4;
  if (d >= min || d === 0) return false;
  const push = (min - d) / 2;
  const nx = dx / d;
  const ny = dy / d;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  a.speed *= 0.94;
  b.speed *= 0.94;
  a.shake = 0.5;
  b.shake = 0.5;
  return true;
}

// Progress of a car in the current direction (for standings and the ghost gap).
export function updateProgress(car, track, direction) {
  car.progress = progressAt(track, car.sample, car.lap, direction);
  return car.progress;
}
