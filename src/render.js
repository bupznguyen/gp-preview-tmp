// Render: every pixel of the game on one canvas. Track first (grass,
// asphalt, edge lines, centre dashes, direction chevrons that flip with the
// lap, the checkered start line, lap-3 puddles), then skid marks, ghosts,
// cars, particles, rain, and the HUD last so it never hides the road.

import { PALETTE, VIEW, TRACK } from './config.js';
import { chevronList } from './track.js';
import { bannerAlpha } from './effects.js';
import { clamp } from './random.js';

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCarBody(ctx, car, ghost = false) {
  const L = 36;
  const W = 19;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  if (ghost) ctx.globalAlpha = 0.45;
  ctx.fillStyle = car.color;
  if (car.shape === 'wedge') {
    // A pointed nose: fast, aggressive.
    ctx.beginPath();
    ctx.moveTo(L / 2, 0);
    ctx.lineTo(-L / 2 + 4, -W / 2);
    ctx.lineTo(-L / 2, -W / 2 + 3);
    ctx.lineTo(-L / 2, W / 2 - 3);
    ctx.lineTo(-L / 2 + 4, W / 2);
    ctx.closePath();
    ctx.fill();
  } else if (car.shape === 'round') {
    roundedRect(ctx, -L / 2, -W / 2, L, W, 9);
    ctx.fill();
  } else {
    roundedRect(ctx, -L / 2, -W / 2, L, W, 3);
    ctx.fill();
  }
  // Cockpit + stripe so every car reads at a glance.
  ctx.fillStyle = 'rgba(10, 14, 18, 0.85)';
  ctx.beginPath();
  ctx.ellipse(-2, 0, 7, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  if (car.shape === 'stripe') {
    ctx.fillStyle = '#f5f5f5';
    ctx.fillRect(-L / 2 + 2, -2, L - 8, 4);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillRect(L / 2 - 8, -W / 2 + 2, 4, W - 4);
  }
  // Headlights.
  ctx.fillStyle = '#fff6c9';
  ctx.fillRect(L / 2 - 2, -W / 2 + 2, 2, 3);
  ctx.fillRect(L / 2 - 2, W / 2 - 5, 2, 3);
  ctx.restore();
}

function drawTrack(ctx, track, direction, lap) {
  // Grass with a subtle mow pattern.
  ctx.fillStyle = PALETTE.grass;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.fillStyle = PALETTE.grassDark;
  for (let y = 0; y < VIEW.height; y += 48) {
    if ((y / 48) % 2 === 0) ctx.fillRect(0, y, VIEW.width, 24);
  }
  const s = track.samples;
  const n = s.length;
  // Asphalt ribbon.
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const p = s[i % n];
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = PALETTE.asphalt;
  ctx.lineWidth = track.width;
  ctx.stroke();
  // Edge lines.
  ctx.strokeStyle = PALETTE.asphaltEdge;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const p = s[i % n];
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    const x = p.x + nx * (track.width / 2 - 4);
    const y = p.y + ny * (track.width / 2 - 4);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const p = s[i % n];
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    const x = p.x - nx * (track.width / 2 - 4);
    const y = p.y - ny * (track.width / 2 - 4);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();
  // Centre dashes.
  ctx.strokeStyle = PALETTE.centreDash;
  ctx.lineWidth = 3;
  ctx.setLineDash([18, 26]);
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const p = s[i % n];
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);
  // Direction chevrons — they flip when the lap runs backwards.
  ctx.fillStyle = PALETTE.chevron;
  for (const c of chevronList(track)) {
    const a = c.angle + (direction < 0 ? Math.PI : 0);
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(a);
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-6, -8);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-6, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // Checkered start line.
  const st = s[track.startIndex];
  ctx.save();
  ctx.translate(st.x, st.y);
  ctx.rotate(st.angle + Math.PI / 2);
  for (let r = -2; r < 2; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#f5f5f5';
      ctx.fillRect(-track.width / 2 + c * (track.width / 8), r * 7, track.width / 8, 7);
    }
  }
  ctx.restore();
  // Lap-3 puddles: glossy standing water on the racing line.
  if (lap >= 3) {
    for (const p of track.puddles) {
      ctx.save();
      ctx.fillStyle = PALETTE.puddle;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.radius, p.radius * 0.62, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = PALETTE.puddleShine;
      ctx.beginPath();
      ctx.ellipse(p.x - p.radius * 0.3, p.y - p.radius * 0.22, p.radius * 0.42, p.radius * 0.18, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

function drawSkids(ctx, fx) {
  ctx.save();
  ctx.strokeStyle = 'rgba(15, 15, 15, 0.5)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (const sk of fx.skids) {
    ctx.globalAlpha = clamp(sk.life / 2.2, 0, 1) * 0.6;
    ctx.beginPath();
    ctx.moveTo(sk.x1, sk.y1);
    ctx.lineTo(sk.x2, sk.y2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawParticles(ctx, fx) {
  for (const p of fx.particles) {
    const a = clamp(p.life / p.maxLife, 0, 1);
    if (p.kind === 'smoke' || p.kind === 'dust') {
      ctx.fillStyle = p.kind === 'smoke' ? `rgba(220,220,220,${0.45 * a})` : `rgba(190,170,130,${0.5 * a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'spark') {
      ctx.fillStyle = `rgba(255, 214, 90, ${a})`;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    } else if (p.kind === 'spray') {
      ctx.fillStyle = `rgba(150, 200, 240, ${0.8 * a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'confetti') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    }
  }
}

function drawRain(ctx, fx) {
  ctx.save();
  ctx.strokeStyle = PALETTE.rain;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (const r of fx.rain) {
    ctx.moveTo(r.x, r.y);
    ctx.lineTo(r.x - r.len * 0.12, r.y + r.len);
  }
  ctx.stroke();
  ctx.restore();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.hudPanel;
  roundedRect(ctx, x, y, w, h, 10);
  ctx.fill();
}

function drawHUD(ctx, state) {
  const { player, standings, clock, lap, direction, ghostGap, raceTime } = state;
  ctx.save();
  ctx.textBaseline = 'middle';
  // Top-left: lap + direction.
  panel(ctx, 16, 14, 250, 64);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${Math.min(lap, 3)}/3`, 30, 34);
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillStyle = direction > 0 ? '#8dff9e' : PALETTE.hudAccent;
  ctx.fillText(direction > 0 ? 'FORWARD ▶' : '◀ REVERSE', 30, 62);
  // Top-centre: storm clock + race time.
  panel(ctx, VIEW.width / 2 - 110, 14, 220, 64);
  ctx.textAlign = 'center';
  ctx.fillStyle = clock < 15 ? '#ff6b5e' : PALETTE.hudText;
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(formatClock(clock), VIEW.width / 2, 34);
  ctx.fillStyle = '#c9c9c9';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText(`race ${formatRaceTime(raceTime)}`, VIEW.width / 2, 62);
  // Top-right: position + standings.
  panel(ctx, VIEW.width - 266, 14, 250, 64);
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(`P${standings.position} / 4`, VIEW.width - 30, 34);
  ctx.fillStyle = '#c9c9c9';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText(standings.order.join('  '), VIEW.width - 30, 62);
  // Bottom-left: speed.
  panel(ctx, 16, VIEW.height - 78, 190, 64);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText(`${Math.round(Math.abs(player.speed) * 0.9)}`, 30, VIEW.height - 48);
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = '#c9c9c9';
  ctx.fillText('km/h', 118, VIEW.height - 46);
  // Bottom-right: ghost gap.
  if (ghostGap !== null) {
    panel(ctx, VIEW.width - 266, VIEW.height - 78, 250, 64);
    ctx.textAlign = 'right';
    ctx.fillStyle = ghostGap <= 0 ? '#8dff9e' : '#ff9d5c';
    ctx.font = 'bold 22px system-ui, sans-serif';
    const sign = ghostGap <= 0 ? '+' : '−';
    ctx.fillText(`GHOST ${sign}${Math.abs(ghostGap).toFixed(1)}s`, VIEW.width - 30, VIEW.height - 48);
    ctx.fillStyle = '#c9c9c9';
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText(ghostGap <= 0 ? 'ahead of your ghost' : 'behind your ghost', VIEW.width - 30, VIEW.height - 24);
  }
  ctx.restore();
}

function drawBanners(ctx, fx) {
  for (const b of fx.banners) {
    const a = bannerAlpha(b);
    if (a <= 0) continue;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 54px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    const w = ctx.measureText(b.text).width + 60;
    roundedRect(ctx, VIEW.width / 2 - w / 2, 250, w, 84, 14);
    ctx.fill();
    ctx.fillStyle = PALETTE.hudAccent;
    ctx.fillText(b.text, VIEW.width / 2, 282);
    if (b.sub) {
      ctx.font = '20px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.hudText;
      ctx.fillText(b.sub, VIEW.width / 2, 316);
    }
    ctx.restore();
  }
}

function drawTitle(ctx, state) {
  ctx.save();
  ctx.fillStyle = 'rgba(8, 12, 10, 0.62)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.font = 'bold 84px system-ui, sans-serif';
  ctx.fillText('GHOST REVENGE GP', VIEW.width / 2, 210);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = '26px system-ui, sans-serif';
  ctx.fillText('Lap 2 runs BACKWARDS — and your own ghost races you.', VIEW.width / 2, 268);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillStyle = '#c9c9c9';
  ctx.fillText('3 laps · 3 rivals · 80-second storm clock · lap 3 brings rain and a second ghost', VIEW.width / 2, 306);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText('Press ENTER to race', VIEW.width / 2, 380);
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillStyle = '#c9c9c9';
  ctx.fillText('Arrows / WASD drive · SPACE drift · ENTER start / restart', VIEW.width / 2, 420);
  ctx.restore();
}

function drawFinish(ctx, state) {
  ctx.save();
  ctx.fillStyle = 'rgba(8, 12, 10, 0.66)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  const won = state.standings.position === 1;
  ctx.fillStyle = won ? PALETTE.hudAccent : PALETTE.hudText;
  ctx.font = 'bold 72px system-ui, sans-serif';
  ctx.fillText(state.stormOut ? 'THE STORM TOOK THE RACE' : won ? 'VICTORY!' : `P${state.standings.position} — FINISH`, VIEW.width / 2, 220);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = '24px system-ui, sans-serif';
  ctx.fillText(`Race time ${formatRaceTime(state.raceTime)}   ·   Best lap ${formatRaceTime(state.bestLap)}`, VIEW.width / 2, 292);
  ctx.fillText(`Your ghost's best lap ${formatRaceTime(state.ghostBestLap)} — ${state.ghostBeat ? 'you beat your ghost' : 'your ghost still owns you'}`, VIEW.width / 2, 332);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillStyle = '#c9c9c9';
  ctx.fillText('Press ENTER to race again', VIEW.width / 2, 400);
  ctx.restore();
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function formatRaceTime(seconds) {
  if (!seconds || !Number.isFinite(seconds)) return '—';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

// The whole frame. `state` is the game state object from main.js.
export function render(ctx, game) {
  const { track, fx, phase } = game;
  ctx.clearRect(0, 0, VIEW.width, VIEW.height);
  drawTrack(ctx, track, game.direction, game.lap);
  drawSkids(ctx, fx);
  // Ghosts under the cars, translucent.
  for (const g of game.ghosts) {
    if (g.pose) drawCarBody(ctx, { ...g.pose, color: PALETTE.ghost, shape: 'round' }, true);
  }
  for (const car of game.cars) drawCarBody(ctx, car);
  drawParticles(ctx, fx);
  if (game.lap >= 3 && phase === 'race') drawRain(ctx, fx);
  if (phase === 'title') drawTitle(ctx, game);
  else if (phase === 'finish' || phase === 'stormout') drawFinish(ctx, game);
  else drawHUD(ctx, game.hudState());
  drawBanners(ctx, fx);
  if (phase === 'countdown') {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 120px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.hudAccent;
    ctx.fillText(game.countdownText, VIEW.width / 2, VIEW.height / 2 - 40);
    ctx.restore();
  }
}
