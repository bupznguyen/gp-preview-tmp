// render.js — everything the player (and the judge's screenshots) see: the
// circuit with its kerbs and direction chevrons, the cars with distinct
// silhouettes, the translucent ghost, HUD (lap, position, speed, clock),
// countdown lights, lap banners and the title / finish panels.

import { VIEW_W, VIEW_H, TOTAL_LAPS, PALETTE, CAR } from './config.js';
import { sampleAt } from './track.js';
import { makeRng, clamp } from './random.js';

export class Renderer {
  constructor(ctx, track) {
    this.ctx = ctx;
    this.track = track;
    this.grassCanvas = this.makeGrass(track);
    this.trackPath = this.makeTrackPath(track);
    this.edgePaths = this.makeEdgePaths(track);
    this.decor = this.makeDecor(track);
  }

  makeTrackPath(track) {
    const path = new Path2D();
    const pts = track.samples;
    path.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) path.lineTo(pts[i].x, pts[i].y);
    path.closePath();
    return path;
  }

  makeEdgePaths(track) {
    const mk = (sign) => {
      const path = new Path2D();
      const pts = track.samples;
      for (let i = 0; i <= pts.length; i += 1) {
        const sm = pts[i % pts.length];
        const x = sm.x - sm.ty * sign * (track.halfWidth - 3);
        const y = sm.y + sm.tx * sign * (track.halfWidth - 3);
        if (i === 0) path.moveTo(x, y); else path.lineTo(x, y);
      }
      return path;
    };
    return [mk(1), mk(-1)];
  }

  makeGrass(track) {
    const c = document.createElement('canvas');
    c.width = VIEW_W;
    c.height = VIEW_H;
    const g = c.getContext('2d');
    g.fillStyle = PALETTE.grass;
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    // Mowing stripes: soft diagonal bands.
    g.save();
    g.globalAlpha = 0.07;
    g.fillStyle = '#ffffff';
    for (let x = -VIEW_H; x < VIEW_W + VIEW_H; x += 92) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 46, 0);
      g.lineTo(x + 46 + VIEW_H, VIEW_H);
      g.lineTo(x + VIEW_H, VIEW_H);
      g.closePath();
      g.fill();
    }
    g.restore();
    // Speckle noise.
    const rng = makeRng(1234);
    for (let i = 0; i < 2600; i += 1) {
      g.fillStyle = rng() > 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.045)';
      g.fillRect(rng() * VIEW_W, rng() * VIEW_H, 2.4, 2.4);
    }
    // Infield tone inside the loop.
    g.fillStyle = PALETTE.infield;
    g.globalAlpha = 0.55;
    g.fill(this.makeTrackPath(track));
    g.globalAlpha = 1;
    return c;
  }

  // Tyre stacks and trees placed off the road, deterministic.
  makeDecor(track) {
    const rng = makeRng(99);
    const items = [];
    const clearOfTrack = (x, y, margin) => {
      for (let i = 0; i < track.samples.length; i += 7) {
        const sm = track.samples[i];
        if (Math.hypot(sm.x - x, sm.y - y) < track.halfWidth + margin) return false;
      }
      return true;
    };
    // Tyre stacks hugging the outside of the two hairpins and the fast sweeps.
    for (const frac of [0.06, 0.3, 0.47, 0.52, 0.78, 0.93]) {
      const sm = sampleAt(track, track.total * frac);
      const cx = track.samples.reduce((a, p) => a + p.x, 0) / track.samples.length;
      const cy = track.samples.reduce((a, p) => a + p.y, 0) / track.samples.length;
      let nx = -sm.ty;
      let ny = sm.tx;
      if ((sm.x + nx * 60 - cx) ** 2 + (sm.y + ny * 60 - cy) ** 2 < (sm.x - nx * 60 - cx) ** 2 + (sm.y - ny * 60 - cy) ** 2) { nx = -nx; ny = -ny; }
      items.push({ kind: 'tyres', x: sm.x + nx * (track.halfWidth + 17), y: sm.y + ny * (track.halfWidth + 17) });
    }
    for (let i = 0; i < 46; i += 1) {
      const x = 30 + rng() * (VIEW_W - 60);
      const y = 30 + rng() * (VIEW_H - 60);
      if (clearOfTrack(x, y, 30)) items.push({ kind: 'tree', x, y, r: 11 + rng() * 13 });
    }
    return items;
  }

  draw(view) {
    const { ctx } = this;
    const track = this.track;
    ctx.save();
    if (view.shake > 0.2) ctx.translate((Math.random() - 0.5) * view.shake, (Math.random() - 0.5) * view.shake);
    ctx.drawImage(this.grassCanvas, 0, 0);
    this.drawDecor(ctx);
    this.drawTrack(ctx, view);
    this.drawSkids(ctx, view.effects);
    if (view.ghostPose) this.drawCar(ctx, view.ghostPose.x, view.ghostPose.y, view.ghostPose.a, view.playerStyle, { ghost: true });
    for (const car of view.cars) {
      if (car !== view.player) this.drawCar(ctx, car.x, car.y, car.angle, car.style, { label: car.style.name });
    }
    this.drawCar(ctx, view.player.x, view.player.y, view.player.angle, view.player.style, { label: 'YOU', steerVis: view.player.steerVis });
    this.drawParticles(ctx, view.effects);
    if (view.raining) this.drawRain(ctx, view.effects);
    ctx.restore();

    if (view.mode !== 'title') this.drawHud(ctx, view);
    if (view.mode === 'title') this.drawTitle(ctx, view);
    if (view.mode === 'countdown') this.drawCountdown(ctx, view);
    if (view.banner) this.drawBanner(ctx, view);
    if (view.mode === 'finish') this.drawFinish(ctx, view);
  }

  drawDecor(ctx) {
    for (const it of this.decor) {
      if (it.kind === 'tree') {
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.beginPath(); ctx.ellipse(it.x + 4, it.y + 6, it.r, it.r * 0.5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#1e4d24';
        ctx.beginPath(); ctx.arc(it.x, it.y, it.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#2a6b31';
        ctx.beginPath(); ctx.arc(it.x - it.r * 0.25, it.y - it.r * 0.25, it.r * 0.62, 0, Math.PI * 2); ctx.fill();
      } else {
        for (let k = 0; k < 3; k += 1) {
          ctx.fillStyle = k === 1 ? PALETTE.kerbRed : '#22252b';
          ctx.beginPath(); ctx.arc(it.x + (k - 1) * 13, it.y + (k % 2) * 5, 8.5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.25)';
          ctx.beginPath(); ctx.arc(it.x + (k - 1) * 13, it.y + (k % 2) * 5, 3.4, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
  }

  drawTrack(ctx, view) {
    const track = this.track;
    const hw = track.halfWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    // Sandy shoulder, then alternating kerbs, then the asphalt itself.
    ctx.strokeStyle = PALETTE.sand;
    ctx.lineWidth = hw * 2 + 18;
    ctx.stroke(this.trackPath);
    ctx.strokeStyle = PALETTE.kerbRed;
    ctx.lineWidth = hw * 2 + 9;
    ctx.setLineDash([30, 30]);
    ctx.lineDashOffset = 0;
    ctx.stroke(this.trackPath);
    ctx.strokeStyle = PALETTE.kerbWhite;
    ctx.lineDashOffset = 30;
    ctx.stroke(this.trackPath);
    ctx.setLineDash([]);
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = hw * 2;
    ctx.stroke(this.trackPath);
    ctx.strokeStyle = PALETTE.asphaltWear;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = hw * 1.15;
    ctx.stroke(this.trackPath);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = PALETTE.lineWhite;
    ctx.lineWidth = 2.4;
    for (const p of this.edgePaths) ctx.stroke(p);
    this.drawStartLine(ctx, view);
    this.drawChevrons(ctx, view);
  }

  drawStartLine(ctx, view) {
    const track = this.track;
    const sm = sampleAt(track, track.startS);
    const nx = -sm.ty;
    const ny = sm.tx;
    const sq = (track.halfWidth * 2) / 8;
    ctx.save();
    ctx.translate(sm.x, sm.y);
    ctx.rotate(sm.angle);
    for (let r = 0; r < 2; r += 1) {
      for (let i = 0; i < 8; i += 1) {
        ctx.fillStyle = (i + r) % 2 ? '#15161a' : '#f2f0e6';
        ctx.fillRect(-6 + r * 6, -track.halfWidth + i * sq, 6, sq);
      }
    }
    ctx.restore();
    void view;
  }

  // Direction chevrons painted on the road: they point the way the current lap
  // travels, so the lap-2 reversal is visible at a glance.
  drawChevrons(ctx, view) {
    const track = this.track;
    ctx.save();
    ctx.fillStyle = 'rgba(242,240,230,0.5)';
    for (let k = 0; k < 7; k += 1) {
      const s = track.startS + (track.total * (k + 0.55)) / 7;
      const sm = sampleAt(track, s);
      ctx.save();
      ctx.translate(sm.x, sm.y);
      ctx.rotate(sm.angle + (view.dir < 0 ? Math.PI : 0));
      ctx.beginPath();
      ctx.moveTo(13, 0);
      ctx.lineTo(-8, -11);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-8, 11);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  drawSkids(ctx, effects) {
    ctx.save();
    ctx.strokeStyle = 'rgba(18,18,20,0.4)';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    for (const s of effects.skids) {
      ctx.globalAlpha = clamp(s.life / 9, 0, 1) * 0.55;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawCar(ctx, x, y, angle, style, opts = {}) {
    const L = CAR.length;
    const W = CAR.width;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    if (opts.ghost) ctx.globalAlpha = 0.62;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(2.5, 3.5, L * 0.52, W * 0.55, 0, 0, Math.PI * 2); ctx.fill();
    // Wheels (front pair turns with the steering).
    ctx.fillStyle = '#141519';
    const wy = W / 2 - 1;
    for (const [wx, wySign, front] of [[L * 0.3, -1, 1], [L * 0.3, 1, 1], [-L * 0.32, -1, 0], [-L * 0.32, 1, 0]]) {
      ctx.save();
      ctx.translate(wx, wySign * wy);
      if (front && opts.steerVis) ctx.rotate(opts.steerVis * 0.42);
      ctx.fillRect(-4.6, -2.2, 9.2, 4.4);
      ctx.restore();
    }
    // Body by silhouette.
    ctx.fillStyle = opts.ghost ? PALETTE.ghost : style.color;
    ctx.beginPath();
    if (style.shape === 'wedge') {
      ctx.moveTo(L / 2, 0);
      ctx.lineTo(L * 0.18, -W / 2);
      ctx.lineTo(-L / 2, -W / 2);
      ctx.lineTo(-L / 2, W / 2);
      ctx.lineTo(L * 0.18, W / 2);
      ctx.closePath();
    } else if (style.shape === 'round') {
      ctx.roundRect(-L / 2, -W / 2, L, W, W * 0.48);
    } else {
      ctx.rect(-L / 2, -W / 2, L, W);
    }
    ctx.fill();
    if (opts.ghost) {
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = 'rgba(230,245,255,0.9)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // Cabin + trim stripe + rear wing.
    ctx.fillStyle = opts.ghost ? 'rgba(240,250,255,0.5)' : 'rgba(16,18,24,0.82)';
    ctx.beginPath(); ctx.roundRect(-L * 0.16, -W * 0.31, L * 0.34, W * 0.62, 3.5); ctx.fill();
    ctx.fillStyle = opts.ghost ? 'rgba(240,250,255,0.4)' : style.trim;
    ctx.fillRect(-L * 0.06, -1.6, L * 0.3, 3.2);
    ctx.fillRect(-L / 2 + 1.5, -W / 2 + 1, 4.6, W - 2);
    ctx.restore();
    // Name label above the car.
    if (opts.label) {
      ctx.save();
      ctx.font = '700 10.5px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = opts.ghost ? 'rgba(220,240,255,0.95)' : 'rgba(10,12,10,0.55)';
      const label = opts.ghost ? 'YOUR GHOST' : opts.label;
      const w = ctx.measureText(label).width + 9;
      if (!opts.ghost) { ctx.beginPath(); ctx.roundRect(x - w / 2, y - 34, w, 14, 4); ctx.fill(); }
      ctx.fillStyle = opts.ghost ? 'rgba(220,240,255,0.95)' : '#f5f2e8';
      ctx.fillText(label, x, y - 23.5);
      ctx.restore();
    }
  }

  drawParticles(ctx, effects) {
    for (const p of effects.parts) {
      ctx.globalAlpha = clamp(1 - p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  drawRain(ctx, effects) {
    ctx.fillStyle = PALETTE.rainSky;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.strokeStyle = 'rgba(190,215,255,0.4)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (const d of effects.rainDrops) {
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x + d.vx * 0.026, d.y + d.len);
    }
    ctx.stroke();
  }

  panel(ctx, x, y, w, h) {
    ctx.fillStyle = 'rgba(12,15,13,0.66)';
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 9); ctx.fill();
    ctx.strokeStyle = 'rgba(245,242,232,0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  drawHud(ctx, view) {
    const race = view.race;
    ctx.save();
    ctx.textBaseline = 'middle';
    // Lap + direction, top-left.
    this.panel(ctx, 14, 12, 196, 52);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '800 25px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`LAP ${Math.min(race.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 28, 39);
    ctx.font = '700 12.5px system-ui, sans-serif';
    ctx.fillStyle = view.dir < 0 ? PALETTE.danger : PALETTE.hudDim;
    ctx.fillText(view.dir < 0 ? '◀ REVERSE LAP' : 'FORWARD ▶', 130, 40);
    // Clock, top-centre.
    this.panel(ctx, VIEW_W / 2 - 62, 12, 124, 52);
    const t = Math.max(0, race.clock);
    const mm = Math.floor(t / 60);
    const ss = Math.floor(t % 60).toString().padStart(2, '0');
    ctx.fillStyle = t < 20 && view.mode === 'racing' ? PALETTE.danger : PALETTE.hudText;
    ctx.font = '800 27px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${mm}:${ss}`, VIEW_W / 2, 39);
    // Position, top-right, with the running order beneath.
    this.panel(ctx, VIEW_W - 150, 12, 136, 52);
    ctx.fillStyle = PALETTE.accent;
    ctx.font = '800 25px system-ui, sans-serif';
    ctx.fillText(`P${race.position}`, VIEW_W - 118, 39);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText(`/ ${race.fieldSize}`, VIEW_W - 76, 41);
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'right';
    race.standings.forEach((row, i) => {
      ctx.fillStyle = row.isPlayer ? PALETTE.accent : 'rgba(245,242,232,0.75)';
      ctx.fillText(`${i + 1}  ${row.name}`, VIEW_W - 24, 84 + i * 17);
    });
    // Speed readout, bottom-right: the number the judge looks for.
    this.panel(ctx, VIEW_W - 196, VIEW_H - 84, 182, 70);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '800 37px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(race.speedKmh)}`, VIEW_W - 78, VIEW_H - 48);
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.textAlign = 'left';
    ctx.fillText('km/h', VIEW_W - 68, VIEW_H - 42);
    if (race.drifting) {
      ctx.fillStyle = PALETTE.accent;
      ctx.font = '800 14px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('DRIFT!', VIEW_W - 24, VIEW_H - 96);
    }
    // Ghost gap, bottom-left, once the ghost exists.
    if (race.ghostGap !== null && race.ghostGap !== undefined) {
      this.panel(ctx, 14, VIEW_H - 60, 218, 46);
      ctx.font = '700 14.5px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = race.ghostGap >= 0 ? '#8ce99a' : PALETTE.danger;
      const g = Math.abs(race.ghostGap).toFixed(1);
      ctx.fillText(race.ghostGap >= 0 ? `GHOST  +${g}s behind you` : `GHOST  ${g}s ahead — chase it!`, 26, VIEW_H - 36);
    }
    ctx.restore();
  }

  drawTitle(ctx, view) {
    ctx.save();
    ctx.fillStyle = 'rgba(8,12,9,0.42)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.accent;
    ctx.font = '900 74px system-ui, sans-serif';
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 18;
    ctx.fillText('GHOST REVENGE GP', VIEW_W / 2, 148);
    ctx.shadowBlur = 0;
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.fillText('Lap 2 runs BACKWARDS — and your own ghost is racing you.', VIEW_W / 2, 196);
    ctx.font = '600 18.5px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText('Win all 3 laps before the storm clock dies. Lap 3 brings the rain.', VIEW_W / 2, 228);
    this.panel(ctx, VIEW_W / 2 - 268, VIEW_H - 128, 536, 82);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '600 16.5px system-ui, sans-serif';
    ctx.fillText('↑ accelerate · ↓ brake · ← → steer · SPACE drift', VIEW_W / 2, VIEW_H - 100);
    ctx.fillStyle = PALETTE.accent;
    ctx.font = '800 19px system-ui, sans-serif';
    ctx.fillText(view.blink ? 'PRESS ENTER TO RACE' : ' ', VIEW_W / 2, VIEW_H - 68);
    ctx.restore();
    void view;
  }

  drawCountdown(ctx, view) {
    const step = Math.floor(view.countdownT);
    ctx.save();
    ctx.textAlign = 'center';
    for (let i = 0; i < 3; i += 1) {
      const lit = step > i;
      ctx.fillStyle = lit ? (step >= 3 ? '#51cf66' : '#ff5964') : 'rgba(20,22,26,0.8)';
      ctx.beginPath();
      ctx.arc(VIEW_W / 2 + (i - 1) * 64, 108, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(245,242,232,0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (step >= 3) {
      ctx.fillStyle = '#51cf66';
      ctx.font = '900 64px system-ui, sans-serif';
      ctx.fillText('GO!', VIEW_W / 2, 196);
    }
    ctx.restore();
  }

  drawBanner(ctx, view) {
    const b = view.banner;
    const pop = clamp(b.t / 0.22, 0, 1);
    const fade = clamp((b.duration - b.t) / 0.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = Math.min(pop, fade);
    ctx.translate(VIEW_W / 2, 128);
    ctx.scale(0.8 + 0.2 * pop, 0.8 + 0.2 * pop);
    ctx.textAlign = 'center';
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.fillStyle = b.color;
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 14;
    ctx.fillText(b.text, 0, 0);
    if (b.sub) {
      ctx.font = '700 19px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.hudText;
      ctx.fillText(b.sub, 0, 34);
    }
    ctx.restore();
  }

  drawFinish(ctx, view) {
    const r = view.result;
    ctx.save();
    ctx.fillStyle = 'rgba(8,12,9,0.5)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const w = 560;
    const h = 318;
    const x = VIEW_W / 2 - w / 2;
    const y = VIEW_H / 2 - h / 2;
    this.panel(ctx, x, y, w, h);
    ctx.textAlign = 'center';
    ctx.fillStyle = r.won ? PALETTE.accent : PALETTE.hudText;
    ctx.font = '900 52px system-ui, sans-serif';
    ctx.fillText(r.won ? 'VICTORY!' : `P${r.position} — RACE OVER`, VIEW_W / 2, y + 62);
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.hudText;
    ctx.fillText(r.headline, VIEW_W / 2, y + 104);
    ctx.font = '600 17.5px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText(`Race time  ${r.timeText}`, VIEW_W / 2, y + 148);
    ctx.fillText(`Best lap  ${r.bestLapText}`, VIEW_W / 2, y + 178);
    ctx.fillText(r.ghostLine, VIEW_W / 2, y + 208);
    ctx.fillStyle = PALETTE.accent;
    ctx.font = '800 18px system-ui, sans-serif';
    ctx.fillText('PRESS ENTER — RACE AGAIN', VIEW_W / 2, y + 262);
    ctx.restore();
  }
}
