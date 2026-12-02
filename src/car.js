// car.js — the arcade car model (velocity split into forward/lateral so a
// handbrake drift is just "kill the lateral grip slower"), the rival AI that
// brakes for corners, and the ghost: a recording of your own previous lap,
// replayed against you — backwards when the lap direction flips.

import { CAR } from './config.js';
import { clamp, angleDelta } from './random.js';
import { sampleAt, locate, curvatureAhead } from './track.js';

export class Car {
  constructor(track, style, opts = {}) {
    this.track = track;
    this.style = style;
    this.isPlayer = !!opts.isPlayer;
    this.ai = opts.ai || null; // { topFactor, wander, caution, phase }
    this.x = 0;
    this.y = 0;
    this.angle = 0;
    this.vx = 0;
    this.vy = 0;
    this.steerVis = 0;
    this.drifting = false;
    this.offTrack = false;
    this.onKerb = false;
    this.lat = 0;
    this.sIdx = 0;
    this.prevS = track.startS;
    this.lapPos = 0; // directed distance from the start line within this lap
    this.raceDist = 0; // continuous directed distance for the whole race
    this.lapsDone = 0;
    this.finished = false;
    this.finishTime = null;
    this.throttle = 0;
  }

  // Place the car on the grid: `behind` px before the start line in travel
  // direction dir, at lateral offset latOff from the centreline.
  placeOnGrid(dir, behind, latOff) {
    const track = this.track;
    const back = (track.startS - dir * behind + track.total * 2) % track.total;
    const sm = sampleAt(track, back);
    const nx = -sm.ty;
    const ny = sm.tx;
    this.x = sm.x + nx * latOff;
    this.y = sm.y + ny * latOff;
    this.angle = Math.atan2(sm.ty * dir, sm.tx * dir);
    this.vx = 0;
    this.vy = 0;
    const loc = locate(track, this.x, this.y, sm.idx);
    this.sIdx = loc.idx;
    this.prevS = loc.s;
    this.lat = loc.lat;
    this.lapPos = -behind;
    this.raceDist = -behind;
    this.lapsDone = 0;
    this.finished = false;
    this.finishTime = null;
  }

  forwardSpeed() {
    return this.vx * Math.cos(this.angle) + this.vy * Math.sin(this.angle);
  }

  speedPx() {
    return Math.hypot(this.vx, this.vy);
  }

  // One physics step. control: { steer -1..1, throttle 0..1, brake bool, drift bool }.
  // env: { dir, rain, topSpeed, time } — returns events { crossedLine } for the race director.
  update(dt, control, env) {
    const track = this.track;
    const fx = Math.cos(this.angle);
    const fy = Math.sin(this.angle);
    let vf = this.vx * fx + this.vy * fy;
    let vl = -this.vx * fy + this.vy * fx;

    const authority = clamp(Math.abs(vf) / 120, 0, 1) * (vf < -1 ? -1 : 1);
    this.angle += control.steer * CAR.steerRate * authority * dt * (control.drift ? 1.32 : 1);
    this.steerVis = control.steer;

    const nfx = Math.cos(this.angle);
    const nfy = Math.sin(this.angle);
    // Re-split velocity on the new heading so turning scrubs a little speed.
    const nvf = this.vx * nfx + this.vy * nfy;
    let nvl = -this.vx * nfy + this.vy * nfx;
    vf = nvf;
    vl = nvl;

    if (control.throttle > 0 && vf < env.topSpeed) {
      vf += CAR.engineAccel * (this.offTrack ? 0.5 : 1) * control.throttle * dt;
    }
    if (control.brake) {
      vf -= (vf > 4 ? CAR.brakeAccel : CAR.engineAccel * 0.7) * dt;
      if (vf < -CAR.reverseMax) vf = -CAR.reverseMax;
    }
    vf -= vf * 0.5 * dt; // rolling + aero drag
    if (vf > env.topSpeed) vf -= (vf - env.topSpeed) * 2.4 * dt;
    if (this.offTrack) vf -= vf * CAR.grassDrag * dt;

    const kill = (control.drift ? CAR.driftKill : CAR.gripKill) * (env.rain ? CAR.rainGripFactor : 1);
    vl *= Math.exp(-kill * dt);
    this.drifting = control.drift && Math.abs(vl) > 26;

    this.vx = nfx * vf - nfy * vl;
    this.vy = nfy * vf + nfx * vl;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.throttle = control.throttle;

    // Track position: nearest sample, lateral offset, directed progress.
    const loc = locate(track, this.x, this.y, this.sIdx);
    this.sIdx = loc.idx;
    this.lat = loc.lat;
    this.offTrack = Math.abs(loc.lat) > track.halfWidth - 2;
    this.onKerb = !this.offTrack && Math.abs(loc.lat) > track.halfWidth - 11;
    const o = ((loc.s - track.startS) % track.total + track.total * 1.5) % track.total - track.total / 2;
    const newLapPos = env.dir > 0 ? ((o % track.total) + track.total) % track.total : ((-o % track.total) + track.total) % track.total;
    let delta = newLapPos - this.lapPos;
    if (delta > track.total / 2) delta -= track.total;
    if (delta < -track.total / 2) delta += track.total;
    // Standing on the line at race start (lapPos negative on the grid) must not
    // count as a crossing: only accumulate once the car is moving in-lap.
    this.raceDist += delta;
    this.lapPos = newLapPos;
    this.prevS = loc.s;

    const lapBefore = this.lapsDone;
    if (this.raceDist >= (this.lapsDone + 1) * track.total) this.lapsDone += 1;
    if (this.raceDist < this.lapsDone * track.total - track.total / 2 && this.lapsDone > 0) this.lapsDone -= 1;
    return { crossedLine: this.lapsDone > lapBefore };
  }
}

// Rival AI: aim at a point ahead on the racing line, brake for the curvature
// coming up, and rubber-band gently so the field stays close for a whole race.
export function aiControl(car, track, dir, rain, playerRaceDist, time) {
  const speed = Math.abs(car.forwardSpeed());
  const lookAhead = 74 + speed * 0.62;
  const wander = Math.sin(time * 0.35 + car.ai.phase) * car.ai.wander * 0.55
    + Math.sin(time * 0.11 + car.ai.phase * 2.7) * car.ai.wander * 0.45;
  const targetDist = car.raceDist + lookAhead;
  let s = (track.startS + dir * targetDist) % track.total;
  if (s < 0) s += track.total;
  const sm = sampleAt(track, s);
  const nx = -sm.ty * dir;
  const ny = sm.tx * dir;
  const tx = sm.x + nx * wander;
  const ty = sm.y + ny * wander;
  const desired = Math.atan2(ty - car.y, tx - car.x);
  const steer = clamp(angleDelta(car.angle, desired) * 2.4, -1, 1);

  const curve = curvatureAhead(track, car.raceDist, dir, 165);
  let top = CAR.baseTopSpeed * car.ai.topFactor;
  const band = clamp(1 + (playerRaceDist - car.raceDist) * 0.000045, 0.955, 1.05);
  top *= band;
  if (rain) top *= 0.97;
  const targetSpeed = top * clamp(1.18 - curve * 0.62 * car.ai.caution, 0.44, 1);
  const vf = car.forwardSpeed();
  return {
    steer,
    throttle: vf < targetSpeed ? 1 : 0,
    brake: vf > targetSpeed * 1.1 && curve > 0.35,
    drift: false,
    topSpeed: top,
  };
}

// The ghost of your previous lap: poses sampled while you drove it, replayed
// on the next lap. When the direction flips, the recording plays backwards
// and the car is drawn facing the way it now travels.
export class Ghost {
  constructor() {
    this.poses = [];
    this.sampleEvery = 0.05;
    this.timer = 0;
  }

  record(dt, car) {
    this.timer += dt;
    if (this.timer >= this.sampleEvery) {
      this.timer = 0;
      this.poses.push({ x: car.x, y: car.y, a: car.angle });
    }
  }

  // Pose at `elapsed` seconds into the lap, or null when there is no recording.
  poseAt(elapsed, reversed) {
    if (this.poses.length < 4) return null;
    const f = clamp(elapsed / this.sampleEvery, 0, this.poses.length - 1);
    let i = Math.floor(f);
    if (reversed) i = this.poses.length - 1 - i;
    const p = this.poses[clamp(i, 0, this.poses.length - 1)];
    return { x: p.x, y: p.y, a: reversed ? p.a + Math.PI : p.a };
  }
}

// Soft circle collisions between every pair of cars: push apart, share a
// little momentum, and report scrapes (for sparks and shake).
export function resolveCollisions(cars, onScrape) {
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      const min = CAR.collisionRadius * 2;
      if (d2 > min * min || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const push = (min - d) / 2;
      const ux = dx / d;
      const uy = dy / d;
      a.x -= ux * push;
      a.y -= uy * push;
      b.x += ux * push;
      b.y += uy * push;
      const rel = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
      if (rel < 0) {
        const impulse = -rel * 0.42;
        a.vx -= ux * impulse;
        a.vy -= uy * impulse;
        b.vx += ux * impulse;
        b.vy += uy * impulse;
        if (rel < -60 && onScrape) onScrape((a.x + b.x) / 2, (a.y + b.y) / 2);
      }
    }
  }
}
