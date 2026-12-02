// Ghost Revenge GP — game core: state machine, race rules, lap/ghost logic.
// Title → countdown → 3 laps → finish. Lap 1 forward, lap 2 REVERSE with
// your lap-1 ghost racing you backwards, lap 3 rain. The 80-second storm
// clock ends the run if you dawdle.

import { VIEW, RACE, RIVALS, PLAYER, CAR, TRACK } from './config.js';
import { clamp, mulberry32 } from './random.js';
import { buildTrack, sampleAt, nearestSample, progressAt } from './track.js';
import { createCar, stepCar, stepRival, recordPose, ghostPoseAt, collide, updateProgress } from './car.js';
import { createEffects, spawnSmoke, spawnSparks, spawnDust, spawnSpray, spawnConfetti, spawnRain, addSkid, showBanner, updateEffects } from './effects.js';
import { createInput, attachInput, consumeEnter, snapshot } from './input.js';
import { createSound, ensureAudio, setEngine, playCountdownBeep, playBump, playFanfare, playStormOut } from './sound.js';
import { render, formatRaceTime } from './render.js';

const GRID_SPACING = 46;

export function createGame(canvas, opts = {}) {
  const ctx = canvas ? canvas.getContext('2d') : null;
  const track = buildTrack();
  const fx = createEffects(opts.seed ?? 7);
  const game = {
    canvas, ctx, track, fx,
    phase: 'title',
    lap: 1,
    direction: 1,
    clock: RACE.stormSeconds,
    raceTime: 0,
    countdownT: 0,
    countdownText: '3',
    _lastBeep: 4,
    cars: [],
    player: null,
    ghosts: [], // {poses, reverse, label, pose, sample}
    recordings: { lap1: [], lap2: [] },
    bestLap: 0,
    ghostBestLap: 0,
    ghostBeat: false,
    stormOut: false,
    standings: { position: 4, order: ['VOLT', 'MIRA', 'JUNIPER', 'YOU'] },
    input: createInput(),
    sound: createSound(),
    statusEl: opts.statusEl ?? null,
    _statusT: 0,
    _prevRel: 0,
    _lapStart: 0,
    _raf: 0,
    _lastT: 0,
    _running: false,
    seed: opts.seed ?? 7,
  };
  game.placeOnGrid = () => placeOnGrid(game);
  game.startRace = () => startRace(game);
  game.step = (dt, inputSnap) => stepGame(game, dt, inputSnap);
  game.hudState = () => hudState(game);
  game.renderOnce = () => { if (ctx) render(ctx, game); };
  game.stop = () => { game._running = false; if (game._raf) cancelAnimationFrame(game._raf); };
  placeOnGrid(game);
  if (opts.autoStart !== false && typeof window !== 'undefined') {
    attachInput(game.input, canvas);
    game._running = true;
    game._lastT = performance.now();
    const loop = (t) => {
      if (!game._running) return;
      const dt = clamp((t - game._lastT) / 1000, 0, 0.05);
      game._lastT = t;
      stepGame(game, dt, snapshot(game.input));
      if (ctx) render(ctx, game);
      game._raf = requestAnimationFrame(loop);
    };
    game._raf = requestAnimationFrame(loop);
  }
  return game;
}

function gridSpot(track, slot) {
  // Slots behind the start line: P1 furthest ahead, P4 (the player) last.
  const idx = track.startIndex - (slot + 1) * GRID_SPACING / TRACK.sampleStep;
  const s = sampleAt(track, Math.round(idx));
  const lateral = slot === 3 ? -24 : slot === 0 ? 24 : slot === 1 ? -24 : 24;
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  return { x: s.x + nx * lateral, y: s.y + ny * lateral, angle: s.angle };
}

function placeOnGrid(game) {
  const { track } = game;
  game.cars = [];
  // Rivals take P1–P3, the player starts last.
  for (let i = 0; i < RIVALS.length; i++) {
    const spot = gridSpot(track, i);
    const car = createCar(RIVALS[i], spot.x, spot.y, spot.angle);
    car.sample = nearestSample(track, spot.x, spot.y, track.startIndex).index;
    game.cars.push(car);
  }
  const spot = gridSpot(track, 3);
  game.player = createCar(PLAYER, spot.x, spot.y, spot.angle);
  game.player.sample = nearestSample(track, spot.x, spot.y, track.startIndex).index;
  game.cars.push(game.player);
  for (const car of game.cars) {
    car._prevRel = relSample(car, track);
    car._distSinceCross = 0;
  }
  game.ghosts = [];
  game.recordings = { lap1: [], lap2: [] };
  game.lap = 1;
  game.direction = 1;
  game.bestLap = 0;
  game.ghostBestLap = 0;
  game.ghostBeat = false;
  game.stormOut = false;
}

// Lap tracking for one car (player and rivals alike): the grid sits behind
// the line, so the first wrap is just the race start — a crossing only
// counts as a lap after ~70% of the loop has been covered since the last one.
function updateCarLap(game, car) {
  const rel = relSample(car, game.track);
  const n = game.track.samples.length;
  let dc = game.track.samples[rel].cum - game.track.samples[car._prevRel].cum;
  if (dc > game.track.length / 2) dc -= game.track.length;
  if (dc < -game.track.length / 2) dc += game.track.length;
  car._distSinceCross += Math.abs(dc);
  const crossedForward = game.direction > 0 && car._prevRel > n * 0.9 && rel < n * 0.1;
  const crossedReverse = game.direction < 0 && car._prevRel < n * 0.1 && rel > n * 0.9;
  let crossed = false;
  if (crossedForward || crossedReverse) {
    if (car._distSinceCross > game.track.length * 0.7) {
      car.lap += 1;
      crossed = true;
    }
    car._distSinceCross = 0;
  }
  car._prevRel = rel;
  return crossed;
}

function relSample(car, track) {
  const n = track.samples.length;
  return ((car.sample - track.startIndex) % n + n) % n;
}

function startRace(game) {
  placeOnGrid(game);
  game.phase = 'countdown';
  game.countdownT = RACE.countdownSeconds;
  game.countdownText = '3';
  game._lastBeep = 4;
  game.clock = RACE.stormSeconds;
  game.raceTime = 0;
  game._lapStart = 0;
  ensureAudio(game.sound);
  game._statusT = 0;
}

function gripForLap(game) {
  return game.lap >= 3 ? 0.82 : 1; // rain grip on the last lap
}

function stepGame(game, dt, inputSnap) {
  if (consumeEnter(game.input) && (game.phase === 'title' || game.phase === 'finish' || game.phase === 'stormout')) {
    startRace(game);
    return;
  }
  if (game.phase === 'countdown') {
    game.countdownT -= dt;
    const n = Math.ceil(game.countdownT);
    game.countdownText = game.countdownT <= 0 ? 'GO!' : String(Math.max(1, n));
    if (n < game._lastBeep && n >= 1) { game._lastBeep = n; playCountdownBeep(game.sound); }
    if (game.countdownT <= 0) {
      game.phase = 'race';
      game._lapStart = 0;
      playCountdownBeep(game.sound, true);
      showBanner(game.fx, 'GO!', 'lap 1 — forward', 1.4);
    }
    updateEffects(game.fx, dt, VIEW.width, VIEW.height);
    return;
  }
  if (game.phase !== 'race') {
    updateEffects(game.fx, dt, VIEW.width, VIEW.height);
    updateStatusLine(game, dt);
    return;
  }

  game.raceTime += dt;
  game.clock -= dt;
  if (game.clock <= 0) {
    game.clock = 0;
    game.phase = 'stormout';
    game.stormOut = true;
    playStormOut(game.sound);
    showBanner(game.fx, 'THE STORM TOOK THE RACE', '', 3);
    return;
  }

  // Player.
  const prevX = game.player.x;
  const prevY = game.player.y;
  stepCar(game.player, inputSnap, dt, game.track, gripForLap(game));
  if (game.player.drifting) {
    addSkid(game.fx, prevX, prevY, game.player.x, game.player.y);
    spawnSmoke(game.fx, game.player.x, game.player.y, game.player.angle, 1);
  }
  if (game.player.offTrack) spawnDust(game.fx, game.player.x, game.player.y);
  if (game.player.inPuddle) spawnSpray(game.fx, game.player.x, game.player.y);
  setEngine(game.sound, Math.abs(game.player.speed) / CAR.maxSpeed, game.player.drifting);

  // Rivals.
  for (const car of game.cars) {
    if (car === game.player) continue;
    stepRival(car, dt, game.track, game.direction, game.player.progress);
  }

  // Collisions: player vs each rival.
  for (const car of game.cars) {
    if (car === game.player) continue;
    if (collide(game.player, car)) {
      spawnSparks(game.fx, (game.player.x + car.x) / 2, (game.player.y + car.y) / 2);
      playBump(game.sound);
    }
  }

  // Record this lap for the ghost that races the next one.
  const lapT = game.raceTime - game._lapStart;
  if (game.lap === 1) recordPose(game.recordings.lap1, game.player, lapT);
  if (game.lap === 2) recordPose(game.recordings.lap2, game.player, lapT);

  // Ghosts race the current lap: lap-1 recording reversed on lap 2, forward
  // again on lap 3.
  for (const g of game.ghosts) {
    g.pose = ghostPoseAt(g.poses, lapT, g.reverse);
    if (g.pose) g.sample = nearestSample(game.track, g.pose.x, g.pose.y, g.sample ?? 0).index;
  }

  // Progress + standings.
  for (const car of game.cars) updateProgress(car, game.track, game.direction);
  updateStandings(game);

  // Lap crossings for every car; the player's crossing drives the race.
  for (const car of game.cars) {
    if (updateCarLap(game, car) && car === game.player) onLapCross(game);
  }

  updateEffects(game.fx, dt, VIEW.width, VIEW.height);
  updateStatusLine(game, dt);
}

function updateStandings(game) {
  const order = [...game.cars].sort((a, b) => b.progress - a.progress);
  game.standings = {
    position: order.indexOf(game.player) + 1,
    order: order.map((c) => c.name),
  };
}

function onLapCross(game) {
  const lapTime = game.raceTime - game._lapStart;
  if (game.lap >= 1 && lapTime > 3) {
    game.player.lapTimes.push(lapTime);
    if (!game.bestLap || lapTime < game.bestLap) game.bestLap = lapTime;
  }
  game.lap += 1;
  game._lapStart = game.raceTime;
  if (game.lap === 2) {
    game.direction = -1;
    game.ghosts = [{ poses: game.recordings.lap1, reverse: true, label: 'LAP 1 GHOST', pose: null, sample: 0 }];
    game.ghostBestLap = game.player.lapTimes[0] || 0;
    showBanner(game.fx, 'LAP 2 — REVERSE!', 'the chevrons flip — your ghost races you backwards', 2.6);
  } else if (game.lap === 3) {
    game.direction = 1;
    // Two ghosts race the rain lap: your lap-1 run forward, and your lap-2
    // run flipped back to forward — both of your past selves at once.
    game.ghosts = [
      { poses: game.recordings.lap1, reverse: false, label: 'LAP 1 GHOST', pose: null, sample: 0 },
      { poses: game.recordings.lap2, reverse: true, label: 'LAP 2 GHOST', pose: null, sample: 0 },
    ];
    spawnRain(game.fx, VIEW.width, VIEW.height, 70);
    showBanner(game.fx, 'LAP 3 — RAIN!', 'two ghosts now — and puddles steal your grip', 2.6);
  } else if (game.lap > RACE.laps) {
    finishRace(game);
  }
}

function finishRace(game) {
  game.phase = 'finish';
  game.player.finished = true;
  game.player.finishTime = game.raceTime;
  // Recompute progress with the final lap counts before ranking: the last
  // step's values are from before the crossing and would rank the winner P4.
  for (const car of game.cars) updateProgress(car, game.track, game.direction);
  const ghostLap = game.player.lapTimes[0] || 0;
  game.ghostBeat = game.bestLap > 0 && ghostLap > 0 && game.bestLap < ghostLap;
  playFanfare(game.sound);
  spawnConfetti(game.fx, VIEW.width / 2, 200, 120);
  updateStandings(game);
}

function hudState(game) {
  let ghostGap = null;
  const g = game.ghosts[0];
  if (g && g.pose && game.phase === 'race') {
    const ghostProgress = progressAt(game.track, g.sample ?? 0, game.lap, game.direction);
    const gapPx = (game.player.progress - ghostProgress) * game.track.length;
    ghostGap = -gapPx / Math.max(60, Math.abs(game.player.speed));
  }
  return {
    player: game.player,
    standings: game.standings,
    clock: game.clock,
    lap: game.lap,
    direction: game.direction,
    ghostGap,
    raceTime: game.raceTime,
  };
}

function updateStatusLine(game, dt) {
  game._statusT += dt;
  if (!game.statusEl || game._statusT < 0.25) return;
  game._statusT = 0;
  const pos = game.standings.position;
  const speed = Math.round(Math.abs(game.player.speed) * 0.9);
  game.statusEl.textContent = game.phase === 'title'
    ? 'Ghost Revenge GP. Press Enter to race.'
    : `Lap ${Math.min(game.lap, 3)} of 3, position ${pos} of 4, speed ${speed} kilometres per hour.`;
}

// Browser bootstrap: the page loads this module and the game starts.
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const params = new URLSearchParams(window.location.search);
  const canvas = document.getElementById('game');
  const statusEl = document.getElementById('status');
  const game = createGame(canvas, { statusEl });
  if (params.has('shot')) {
    import('./shots.js').then((m) => m.runShot(params.get('shot'), game, canvas));
  }
  game.bestLapText = formatRaceTime;
}
