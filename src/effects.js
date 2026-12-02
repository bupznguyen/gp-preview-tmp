// Effects: particles (smoke, sparks, dust, confetti, rain, spray), fading
// skid marks, and floating banners. All state lives here; nothing here reads
// the DOM, so a headless sim can drive it too.

import { mulberry32, range, clamp } from './random.js';

export function createEffects(seed = 7) {
  return {
    rng: mulberry32(seed),
    particles: [],
    skids: [], // {x1,y1,x2,y2,life}
    rain: [],
    banners: [], // {text, sub, t, life}
  };
}

function addParticle(fx, p) {
  if (fx.particles.length > 420) fx.particles.shift();
  fx.particles.push(p);
}

export function spawnSmoke(fx, x, y, angle, strength = 1) {
  const n = Math.round(2 * strength);
  for (let i = 0; i < n; i++) {
    addParticle(fx, {
      kind: 'smoke',
      x: x + range(fx.rng, -6, 6),
      y: y + range(fx.rng, -6, 6),
      vx: Math.cos(angle + Math.PI / 2) * range(fx.rng, -14, 14),
      vy: Math.sin(angle + Math.PI / 2) * range(fx.rng, -14, 14),
      life: range(fx.rng, 0.5, 0.9),
      maxLife: 0.9,
      size: range(fx.rng, 5, 10) * strength,
    });
  }
}

export function spawnSparks(fx, x, y) {
  for (let i = 0; i < 10; i++) {
    const a = fx.rng() * Math.PI * 2;
    const s = range(fx.rng, 60, 220);
    addParticle(fx, {
      kind: 'spark',
      x, y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      life: range(fx.rng, 0.15, 0.4),
      maxLife: 0.4,
      size: range(fx.rng, 1.5, 3),
    });
  }
}

export function spawnDust(fx, x, y) {
  addParticle(fx, {
    kind: 'dust',
    x: x + range(fx.rng, -8, 8),
    y: y + range(fx.rng, -8, 8),
    vx: range(fx.rng, -10, 10),
    vy: range(fx.rng, -10, 10),
    life: 0.6,
    maxLife: 0.6,
    size: range(fx.rng, 6, 12),
  });
}

export function spawnSpray(fx, x, y) {
  for (let i = 0; i < 3; i++) {
    addParticle(fx, {
      kind: 'spray',
      x: x + range(fx.rng, -10, 10),
      y: y + range(fx.rng, -10, 10),
      vx: range(fx.rng, -30, 30),
      vy: range(fx.rng, -50, -10),
      life: range(fx.rng, 0.25, 0.5),
      maxLife: 0.5,
      size: range(fx.rng, 1.5, 3),
    });
  }
}

export function spawnConfetti(fx, x, y, count = 90) {
  const colors = ['#ffd94d', '#e8352c', '#57e6ff', '#a259ff', '#19c2b8', '#f5f5f5'];
  for (let i = 0; i < count; i++) {
    addParticle(fx, {
      kind: 'confetti',
      x: x + range(fx.rng, -160, 160),
      y: y + range(fx.rng, -30, 10),
      vx: range(fx.rng, -40, 40),
      vy: range(fx.rng, 40, 160),
      life: range(fx.rng, 1.2, 2.4),
      maxLife: 2.4,
      size: range(fx.rng, 3, 6),
      color: colors[Math.floor(fx.rng() * colors.length)],
      spin: range(fx.rng, -6, 6),
      rot: fx.rng() * Math.PI,
    });
  }
}

export function spawnRain(fx, width, height, count = 60) {
  fx.rain = [];
  for (let i = 0; i < count; i++) {
    fx.rain.push({
      x: fx.rng() * width,
      y: fx.rng() * height,
      speed: range(fx.rng, 500, 800),
      len: range(fx.rng, 10, 22),
    });
  }
}

export function addSkid(fx, x1, y1, x2, y2) {
  fx.skids.push({ x1, y1, x2, y2, life: 2.2 });
  if (fx.skids.length > 240) fx.skids.shift();
}

export function showBanner(fx, text, sub = '', life = 2.2) {
  fx.banners.push({ text, sub, t: 0, life });
  if (fx.banners.length > 2) fx.banners.shift();
}

export function updateEffects(fx, dt, width, height) {
  for (const p of fx.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 1 - 1.2 * dt;
    p.vy *= 1 - 1.2 * dt;
    if (p.kind === 'confetti') { p.vy += 60 * dt; p.rot += p.spin * dt; }
    p.life -= dt;
  }
  fx.particles = fx.particles.filter((p) => p.life > 0);
  for (const s of fx.skids) s.life -= dt;
  fx.skids = fx.skids.filter((s) => s.life > 0);
  for (const b of fx.banners) b.t += dt;
  fx.banners = fx.banners.filter((b) => b.t < b.life);
  for (const r of fx.rain) {
    r.y += r.speed * dt;
    r.x += r.speed * 0.12 * dt;
    if (r.y > height) { r.y = -20; r.x = fx.rng() * width; }
    if (r.x > width) r.x = -10;
  }
}

export function bannerAlpha(b) {
  const fadeIn = clamp(b.t / 0.25, 0, 1);
  const fadeOut = clamp((b.life - b.t) / 0.5, 0, 1);
  return Math.min(fadeIn, fadeOut);
}
