// main.js — the race director and the game loop. Owns the state machine
// (title → countdown → racing → finish), the lap/direction rules that make
// the twist work, ghost recording and playback, the race clock, standings,
// banners and sound cues. shots.js stages deterministic scenes on top of a
// Race for the screenshots.

import { VIEW_W, VIEW_H, TOTAL_LAPS, RACE_CLOCK_SECONDS, RACE_SEED_DEFAULT, LAP_DIRECTIONS, LAP_RAIN, PLAYER_STYLE, RIVAL_STYLES, CAR } from './config.js';
import { makeRng } from './random.js';
import { buildTrack } from './track.js';
import { Car, Ghost, aiControl, resolveCollisions } from './car.js';
import { Effects } from './effects.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { Sound } from './sound.js';
import { stageShot } from './shots.js';

export class Race {
  constructor(seed) {
    this.seed = seed;
    this.rng = makeRng(seed);
    this.track = buildTrack();
    this.effects = new Effects(makeRng(seed * 31 + 5));
    this.mode = 'title';
    this.raceTime = 0;
    this.clock = RACE_CLOCK_SECONDS;
    this.countdownT = 0;
    this.countStep = -1;
    this.banner = null;
    this.result = null;
    this.autopilot = false;
    this.buildField();
    this.resetToGrid();
  }

  buildField() {
    this.player = new Car(this.track, PLAYER_STYLE, { isPlayer: true });
    this.playerAiProfile = { topFactor: 1.0, wander: 4, caution: 0.98, phase: 0 };
    this.cars = [this.player];
    RIVAL_STYLES.forEach((style, i) => {
      const car = new Car(this.track, style, {
        ai: { topFactor: style.topFactor, wander: style.wander, caution: style.caution, phase: i * 2.13 + 0.7 },
      });
      this.cars.push(car);
    });
  }

  resetToGrid() {
    const dir = LAP_DIRECTIONS[0];
    const gaps = [26, 62, 98, 134];
    const lats = [-17, 17, -17, 17];
    // Player starts last on the grid: the whole field is the first hill to climb.
    const order = [this.cars[1], this.cars[2], this.cars[3], this.player];
    order.forEach((car, i) => car.placeOnGrid(dir, gaps[i], lats[i]));
    this.lapTimes = [];
    this.lapStartTime = 0;
    this.recorder = new Ghost();
    this.ghostSource = null;
    this.ghostReversed = false;
    this.ghostLapDuration = 0;
    this.clock = RACE_CLOCK_SECONDS;
    this.raceTime = 0;
    this.banner = null;
    this.result = null;
  }

  get playerDir() {
    return LAP_DIRECTIONS[Math.min(this.player.lapsDone, TOTAL_LAPS - 1)];
  }

  get raining() {
    return LAP_RAIN[Math.min(this.player.lapsDone, TOTAL_LAPS - 1)];
  }

  startRace(sound) {
    this.resetToGrid();
    this.mode = 'countdown';
    this.countdownT = 0;
    this.countStep = -1;
    if (sound) sound.ensure();
  }

  setBanner(text, sub, color, duration = 2.6) {
    this.banner = { text, sub, color, t: 0, duration };
  }

  standings() {
    return [...this.cars].sort((a, b) => b.raceDist - a.raceDist);
  }

  playerPosition() {
    return this.standings().indexOf(this.player) + 1;
  }

  ghostPoseNow() {
    if (!this.ghostSource || this.player.lapsDone === 0 || this.player.finished) return null;
    const elapsed = this.raceTime - this.lapStartTime;
    return this.ghostSource.poseAt(elapsed, this.ghostReversed);
  }

  ghostGapSeconds() {
    if (!this.ghostSource || this.player.lapsDone === 0 || this.ghostLapDuration <= 0) return null;
    const elapsed = this.raceTime - this.lapStartTime;
    const ghostDist = Math.min(elapsed / this.ghostLapDuration, 1) * this.track.total;
    const speed = Math.max(this.player.speedPx(), 60);
    return (this.player.lapPos - ghostDist) / speed;
  }

  onPlayerLap(sound) {
    const lapTime = this.raceTime - this.lapStartTime;
    this.lapTimes.push(lapTime);
    this.lapStartTime = this.raceTime;
    // The lap just driven becomes the ghost of the next one.
    this.ghostSource = this.recorder;
    this.ghostLapDuration = lapTime;
    this.recorder = new Ghost();
    const done = this.player.lapsDone;
    this.ghostReversed = LAP_DIRECTIONS[Math.min(done, TOTAL_LAPS - 1)] !== LAP_DIRECTIONS[done - 1];
    if (done >= TOTAL_LAPS) {
      this.finishRace(sound);
      return;
    }
    if (LAP_DIRECTIONS[done] < 0) {
      this.setBanner('LAP 2 — REVERSE!', 'The track runs backwards. Your ghost joins the race.', '#ff5964');
    } else {
      this.setBanner('FINAL LAP — RAIN!', 'The storm arrives. Grip is low — brake early.', '#ffd166');
    }
    if (sound) sound.lapJingle(LAP_DIRECTIONS[done] < 0);
  }

  finishRace(sound) {
    this.mode = 'finish';
    const position = this.playerPosition();
    const won = position === 1;
    const total = this.lapTimes.reduce((a, b) => a + b, 0);
    const best = Math.min(...this.lapTimes);
    const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
    this.result = {
      won,
      position,
      headline: won
        ? 'You outran the field — and yourself.'
        : position === 2
          ? 'Beaten by a nose. The ghost sends its regards.'
          : 'The revenge lap giveth, and it taketh away.',
      timeText: fmt(total),
      bestLapText: fmt(best),
      ghostLine: this.lapTimes.length >= 2
        ? `Your lap-1 ghost ran ${fmt(this.lapTimes[0])} — your final lap: ${fmt(this.lapTimes[this.lapTimes.length - 1])}.`
        : 'No ghost finished forming. Suspicious.',
    };
    const sm = { x: this.player.x, y: this.player.y };
    this.effects.confetti(sm.x, sm.y);
    if (sound) sound.finishJingle();
  }

  timeOut(sound) {
    if (this.mode !== 'racing') return;
    this.mode = 'finish';
    const position = this.playerPosition();
    const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
    this.result = {
      won: false,
      position,
      headline: 'Out of time — the storm took the race.',
      timeText: '—',
      bestLapText: this.lapTimes.length ? fmt(Math.min(...this.lapTimes)) : '—',
      ghostLine: 'Finish all 3 laps before the clock dies to settle the score.',
    };
    void sound;
  }

  // Advance the whole race by dt seconds (fixed-step friendly).
  update(dt, input, sound) {
    if (this.banner) {
      this.banner.t += dt;
      if (this.banner.t >= this.banner.duration) this.banner = null;
    }
    this.effects.update(dt, this.mode === 'racing' && this.raining, VIEW_W, VIEW_H);

    if (this.mode === 'countdown') {
      this.countdownT += dt;
      const step = Math.floor(this.countdownT);
      if (step !== this.countStep && step <= 3) {
        this.countStep = step;
        if (sound) sound.countBeep(step >= 3);
      }
      if (this.countdownT >= 3.4) {
        this.mode = 'racing';
        this.lapStartTime = 0;
        this.raceTime = 0;
      }
      return;
    }
    if (this.mode !== 'racing') return;

    this.raceTime += dt;
    this.clock -= dt;
    if (this.clock <= 0) {
      this.clock = 0;
      this.timeOut(sound);
      return;
    }

    for (const car of this.cars) {
      const carDir = LAP_DIRECTIONS[Math.min(car.lapsDone, TOTAL_LAPS - 1)];
      const carRain = LAP_RAIN[Math.min(car.lapsDone, TOTAL_LAPS - 1)];
      let control;
      let topSpeed;
      if (car.isPlayer && !this.autopilot) {
        control = input ? input.playerControl() : { steer: 0, throttle: 0, brake: false, drift: false };
        topSpeed = CAR.baseTopSpeed;
      } else if (car.isPlayer && this.autopilot) {
        car.ai = this.playerAiProfile; // aiControl only reads the car
        control = aiControl(car, this.track, carDir, carRain, this.player.raceDist, this.raceTime);
        topSpeed = control.topSpeed;
      } else {
        control = aiControl(car, this.track, carDir, carRain, this.player.raceDist, this.raceTime);
        topSpeed = control.topSpeed;
      }
      const wasLaps = car.lapsDone;
      const ev = car.update(dt, control, { dir: carDir, rain: carRain, topSpeed });
      if (car.isPlayer && ev.crossedLine && car.lapsDone > wasLaps) this.onPlayerLap(sound);
      if (!car.isPlayer && car.lapsDone >= TOTAL_LAPS && !car.finished) {
        car.finished = true;
        car.finishTime = this.raceTime;
      }
      // Tyre feedback: skid marks and smoke while sliding, sparks on the kerb.
      const fx = Math.cos(car.angle);
      const fy = Math.sin(car.angle);
      const vl = -car.vx * fy + car.vy * fx;
      const spd = car.speedPx();
      const rearX = car.x - fx * CAR.length * 0.32;
      const rearY = car.y - fy * CAR.length * 0.32;
      if ((car.drifting || Math.abs(vl) > 42) && spd > 70) {
        const nx = -fy;
        const ny = fx;
        const w = CAR.width / 2 - 2;
        if (car.prevRear) {
          this.effects.addSkid(car.prevRear.lx, car.prevRear.ly, rearX + nx * w, rearY + ny * w);
          this.effects.addSkid(car.prevRear.rx, car.prevRear.ry, rearX - nx * w, rearY - ny * w);
        }
        car.prevRear = { lx: rearX + nx * w, ly: rearY + ny * w, rx: rearX - nx * w, ry: rearY - ny * w };
        if (car.drifting && Math.random() < 0.5) this.effects.smoke(rearX, rearY);
      } else {
        car.prevRear = null;
      }
      if (car.onKerb && spd > 210 && Math.random() < 0.3) this.effects.sparks(car.x, car.y);
    }
    resolveCollisions(this.cars, (x, y) => this.effects.sparks(x, y));
    if (!this.player.finished) this.recorder.record(dt, this.player);
    if (sound) sound.setEngine(Math.abs(this.player.forwardSpeed()) / CAR.baseTopSpeed, true);
  }

  view(blink) {
    const race = {
      lap: Math.min(this.player.lapsDone + 1, TOTAL_LAPS),
      clock: this.clock,
      position: this.playerPosition(),
      fieldSize: this.cars.length,
      standings: this.standings().map((c) => ({ name: c.style.name, isPlayer: c.isPlayer })),
      speedKmh: Math.abs(this.player.forwardSpeed()) * 0.62,
      drifting: this.player.drifting,
      ghostGap: this.ghostGapSeconds(),
    };
    return {
      mode: this.mode,
      track: this.track,
      cars: this.cars,
      player: this.player,
      playerStyle: PLAYER_STYLE,
      ghostPose: this.mode === 'racing' || this.mode === 'finish' ? this.ghostPoseNow() : null,
      effects: this.effects,
      dir: this.playerDir,
      raining: this.mode === 'racing' && this.raining,
      race,
      banner: this.banner,
      countdownT: this.countdownT,
      result: this.result,
      blink,
      shake: this.effects.shake,
    };
  }
}

// ---- boot (browser only) -------------------------------------------------

function boot() {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const params = new URLSearchParams(window.location.search);
  const seed = Number(params.get('seed') || RACE_SEED_DEFAULT);
  const race = new Race(seed);
  const renderer = new Renderer(ctx, race.track);
  const input = new Input();
  const sound = new Sound();
  const shotName = params.get('shot');
  if (shotName) {
    stageShot(race, shotName, renderer);
    return;
  }
  let last = performance.now();
  let acc = 0;
  const STEP = 1 / 60;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25;
    acc += dt;
    while (acc >= STEP) {
      if (race.mode === 'title' && input.pressed('enter')) { sound.ensure(); race.startRace(sound); }
      if (race.mode === 'finish' && input.pressed('enter')) race.startRace(sound);
      race.update(STEP, input, sound);
      acc -= STEP;
    }
    input.endFrame();
    const blink = Math.floor(now / 550) % 2 === 0;
    renderer.draw(race.view(blink));
    const status = document.getElementById('status');
    if (status) {
      status.textContent = race.mode === 'racing'
        ? `Lap ${Math.min(race.player.lapsDone + 1, TOTAL_LAPS)} of ${TOTAL_LAPS}, position ${race.playerPosition()} of ${race.cars.length}, speed ${Math.round(Math.abs(race.player.forwardSpeed()) * 0.62)} kilometres per hour.`
        : `Ghost Revenge GP — ${race.mode}.`;
    }
  }
  requestAnimationFrame(frame);
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') boot();
