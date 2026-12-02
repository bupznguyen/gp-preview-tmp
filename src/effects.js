// effects.js — the juice that makes speed readable without sound: skid marks
// that fade, drift smoke, kerb scrape sparks, rain streaks and finish-line
// confetti. All particles live in plain arrays the race updates and the
// renderer draws.

import { randRange } from './random.js';

export class Effects {
  constructor(rng) {
    this.rng = rng;
    this.skids = []; // { x1, y1, x2, y2, life }
    this.parts = []; // { x, y, vx, vy, life, maxLife, size, color, gravity, drag }
    this.rainDrops = [];
    this.shake = 0;
  }

  addSkid(x1, y1, x2, y2) {
    this.skids.push({ x1, y1, x2, y2, life: 9 });
    if (this.skids.length > 700) this.skids.splice(0, this.skids.length - 700);
  }

  burst(x, y, n, opts) {
    for (let i = 0; i < n; i += 1) {
      const a = this.rng() * Math.PI * 2;
      const sp = randRange(this.rng, opts.spLo, opts.spHi);
      this.parts.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0,
        maxLife: randRange(this.rng, opts.lifeLo, opts.lifeHi),
        size: randRange(this.rng, opts.sizeLo, opts.sizeHi),
        color: opts.colors[Math.floor(this.rng() * opts.colors.length)],
        gravity: opts.gravity || 0,
        drag: opts.drag || 0,
      });
    }
    if (this.parts.length > 900) this.parts.splice(0, this.parts.length - 900);
  }

  smoke(x, y) {
    this.burst(x, y, 1, {
      spLo: 4, spHi: 22, lifeLo: 0.4, lifeHi: 0.9, sizeLo: 3, sizeHi: 7,
      colors: ['rgba(225,225,225,0.35)', 'rgba(200,200,200,0.28)'], drag: 1.4,
    });
  }

  sparks(x, y) {
    this.burst(x, y, 5, {
      spLo: 40, spHi: 130, lifeLo: 0.15, lifeHi: 0.4, sizeLo: 1, sizeHi: 2.4,
      colors: ['#ffd166', '#ffb703', '#fff3b0'], gravity: 160, drag: 0.4,
    });
    this.shake = Math.min(this.shake + 2.2, 5);
  }

  confetti(x, y) {
    this.burst(x, y, 90, {
      spLo: 30, spHi: 190, lifeLo: 0.9, lifeHi: 2.1, sizeLo: 2.5, sizeHi: 5,
      colors: ['#ffd166', '#e63946', '#00b4d8', '#9b5de5', '#80ed99', '#f4a261'], gravity: 120, drag: 1.1,
    });
  }

  update(dt, raining, viewW, viewH) {
    for (const s of this.skids) s.life -= dt;
    this.skids = this.skids.filter((s) => s.life > 0);
    for (const p of this.parts) {
      p.life += dt;
      p.vy += (p.gravity || 0) * dt;
      if (p.drag) { p.vx -= p.vx * p.drag * dt; p.vy -= p.vy * p.drag * dt; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.parts = this.parts.filter((p) => p.life < p.maxLife);
    this.shake = Math.max(0, this.shake - dt * 9);
    if (raining) {
      for (let i = 0; i < 5; i += 1) {
        this.rainDrops.push({
          x: this.rng() * (viewW + 120) - 60,
          y: -12,
          vx: -68,
          vy: 660,
          len: randRange(this.rng, 11, 20),
        });
      }
    }
    for (const d of this.rainDrops) { d.x += d.vx * dt; d.y += d.vy * dt; }
    this.rainDrops = this.rainDrops.filter((d) => d.y < viewH + 16);
  }
}
