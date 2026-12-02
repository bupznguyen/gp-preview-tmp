// config.js — every constant that tunes Ghost Revenge GP lives here: canvas, race
// structure, physics, the circuit's control points and the palette.

export const VIEW_W = 1280;
export const VIEW_H = 720;

export const TOTAL_LAPS = 3;
export const RACE_CLOCK_SECONDS = 80;
export const RACE_SEED_DEFAULT = 7;

// Direction of travel per lap (index 0 = lap 1). The twist: lap 2 runs the
// circuit backwards, lap 3 flips forward again — and from lap 2 on, the ghost
// of your own previous lap races beside you.
export const LAP_DIRECTIONS = [1, -1, 1];
// Rain arrives on the final lap: less grip, a darker sky, streaks on screen.
export const LAP_RAIN = [false, false, true];

export const TRACK_HALF_WIDTH = 46;
export const TRACK_SAMPLES = 720;

// Circuit control points (screen space, y down), listed in lap-1 travel order:
// bottom start straight, a sweeping climb on the east side, a tight hairpin that
// folds the track back on itself, S-curves across the top, a long west descent.
export const TRACK_CONTROL_POINTS = [
  { x: 300, y: 602 },
  { x: 560, y: 616 },
  { x: 830, y: 606 },
  { x: 1010, y: 556 },
  { x: 1130, y: 428 },
  { x: 1096, y: 292 },
  { x: 958, y: 238 },
  { x: 872, y: 330 },
  { x: 742, y: 196 },
  { x: 540, y: 138 },
  { x: 322, y: 142 },
  { x: 178, y: 268 },
  { x: 168, y: 452 },
  { x: 208, y: 566 },
];

export const CAR = {
  length: 36,
  width: 19,
  engineAccel: 305,
  brakeAccel: 430,
  reverseMax: 82,
  baseTopSpeed: 302,
  steerRate: 2.65,
  gripKill: 8.5, // lateral velocity killed per second on tarmac
  driftKill: 2.1, // ...while handbraking: the tail steps out
  rainGripFactor: 0.55,
  grassDrag: 1.7,
  grassTopSpeed: 128,
  collisionRadius: 17,
};

// The field: the player plus three rivals with distinct silhouettes, colours
// and temperaments (top speed / racing-line wander / corner caution).
export const PLAYER_STYLE = { name: 'YOU', color: '#e63946', trim: '#ffd166', shape: 'wedge' };
export const RIVAL_STYLES = [
  { name: 'VOLT', color: '#f4a261', trim: '#264653', shape: 'wedge', topFactor: 0.965, wander: 15, caution: 1.0 },
  { name: 'MIRA', color: '#9b5de5', trim: '#f1fa8c', shape: 'round', topFactor: 0.982, wander: 10, caution: 0.97 },
  { name: 'JUNIPER', color: '#00b4d8', trim: '#ffffff', shape: 'boxy', topFactor: 0.948, wander: 20, caution: 1.08 },
];

export const PALETTE = {
  grass: '#2e6b34',
  grassDark: '#275c2d',
  infield: '#35793c',
  asphalt: '#3b4048',
  asphaltWear: '#454b55',
  kerbRed: '#d64550',
  kerbWhite: '#e8e6df',
  lineWhite: '#f2f0e6',
  sand: '#c2a878',
  hudText: '#f5f2e8',
  hudDim: '#b9c4b1',
  accent: '#ffd166',
  danger: '#ff5964',
  ghost: 'rgba(210, 235, 255, 0.55)',
  rainSky: 'rgba(24, 34, 58, 0.28)',
};
