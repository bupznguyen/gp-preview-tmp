// Staging scenes for screenshots: ?shot=title|race|reverse|end.
// Each scene puts the game into one frozen, deterministic pose, renders a
// single frame and raises window.__shotReady for the capture driver. Only
// active with a ?shot= URL parameter; harmless in normal play.

import { sampleAt, nearestSample } from './track.js';
import { ghostPoseAt } from './car.js';
import { addSkid, spawnSmoke, spawnConfetti, showBanner } from './effects.js';
import { mulberry32 } from './random.js';

function placeCarAt(car, track, sampleIndex, lateral) {
  const s = sampleAt(track, sampleIndex);
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  car.x = s.x + nx * lateral;
  car.y = s.y + ny * lateral;
  car.angle = s.angle;
  car.sample = nearestSample(track, car.x, car.y, sampleIndex).index;
}

// A synthetic lap-1 recording built from the centreline: one pose per frame
// at race speed, so the ghost has something to replay in the reverse scene.
function syntheticRecording(track, seconds = 13) {
  const poses = [];
  const n = track.samples.length;
  const stepPx = 5.4; // ~324 px/s
  let idx = track.startIndex;
  let x = track.samples[idx].x;
  let y = track.samples[idx].y;
  for (let f = 0; f < seconds * 60; f++) {
    const s = sampleAt(track, idx);
    x = s.x;
    y = s.y;
    poses.push({ x, y, angle: s.angle, t: f / 60 });
    idx = (idx + Math.round(stepPx / 4)) % n;
  }
  return poses;
}

function sceneTitle(game) {
  game.phase = 'title';
  // Cars sit on the grid behind the title card.
  game.cars.forEach((car, i) => {
    car.speed = 0;
  });
}

function sceneRace(game) {
  const { track } = game;
  const rng = mulberry32(7);
  game.phase = 'race';
  game.lap = 1;
  game.direction = 1;
  game.clock = 62.4;
  game.raceTime = 17.6;
  game._lapStart = 0;
  // Pack fight in the S-curves: rivals ahead, player closing in.
  const base = Math.floor(track.samples.length * 0.62);
  const spots = [
    { car: game.cars[0], off: 0, lat: -24, speed: 318 },
    { car: game.cars[1], off: -14, lat: 22, speed: 312 },
    { car: game.cars[2], off: -30, lat: 0, speed: 300 },
    { car: game.player, off: -52, lat: -18, speed: 326 },
  ];
  for (const s of spots) {
    placeCarAt(s.car, track, base + s.off, s.lat);
    s.car.speed = s.speed;
    s.car.drifting = s.car === game.player;
  }
  // Skid marks and smoke behind the player for speed you can see.
  for (let i = 0; i < 8; i++) {
    const p = sampleAt(track, base - 52 - i * 3);
    addSkid(game.fx, p.x + (rng() - 0.5) * 8, p.y + (rng() - 0.5) * 8, p.x, p.y);
  }
  spawnSmoke(game.fx, game.player.x, game.player.y, game.player.angle, 1.4);
  game.player.progress = 0.62;
  game.cars.forEach((c) => { c.progress = 0.62; });
  game.standings = { position: 4, order: ['VOLT', 'MIRA', 'JUNIPER', 'YOU'] };
}

function sceneReverse(game) {
  const { track } = game;
  game.phase = 'race';
  game.lap = 2;
  game.direction = -1;
  game.clock = 44.8;
  game.raceTime = 28.3;
  game._lapStart = 15.2;
  // Hairpin: the ghost of lap 1, translucent, right beside you.
  const rec = syntheticRecording(track, 13);
  const ghost = { poses: rec, reverse: true, label: 'LAP 1 GHOST', pose: null, sample: 0 };
  ghost.pose = ghostPoseAt(rec, 4.2, true);
  if (ghost.pose) ghost.sample = nearestSample(track, ghost.pose.x, ghost.pose.y, 0).index;
  game.ghosts = [ghost];
  const hairpin = Math.floor(track.samples.length * 0.24);
  placeCarAt(game.player, track, hairpin, -10);
  game.player.speed = 210;
  game.player.angle = sampleAt(track, hairpin).angle + Math.PI; // running backwards
  placeCarAt(game.cars[0], track, hairpin - 40, 20);
  game.cars[0].speed = 240;
  game.cars[0].angle = sampleAt(track, hairpin - 40).angle + Math.PI;
  game.cars[1].speed = 0;
  game.cars[2].speed = 0;
  showBanner(game.fx, 'LAP 2 — REVERSE!', 'the chevrons flip — your ghost races you backwards', 60);
  game.player.progress = 1.24;
  game.standings = { position: 2, order: ['VOLT', 'YOU', 'MIRA', 'JUNIPER'] };
}

function sceneEnd(game) {
  game.phase = 'finish';
  game.lap = 3;
  game.direction = 1;
  game.raceTime = 40.1;
  game.bestLap = 12.4;
  game.ghostBestLap = 12.9;
  game.ghostBeat = true;
  game.stormOut = false;
  game.clock = 39.9;
  game.standings = { position: 1, order: ['YOU', 'VOLT', 'MIRA', 'JUNIPER'] };
  // Winner crosses the line with confetti in the air.
  const st = sampleAt(game.track, game.track.startIndex + 6);
  placeCarAt(game.player, game.track, game.track.startIndex + 6, 0);
  game.player.speed = 180;
  game.player.angle = st.angle;
  spawnConfetti(game.fx, 640, 180, 110);
}

export function runShot(scene, game, canvas) {
  if (scene === 'title') sceneTitle(game);
  else if (scene === 'race') sceneRace(game);
  else if (scene === 'reverse') sceneReverse(game);
  else if (scene === 'end') sceneEnd(game);
  else sceneTitle(game);
  game.renderOnce();
  if (typeof window !== 'undefined') window.__shotReady = true;
  return game;
}
