// Ghost Revenge GP — configuration: canvas, track, cars, race rules.
// Every number here is tuned so a clean lap takes ~12s and the 80s storm
// clock is beatable but never comfortable.

export const VIEW = { width: 1280, height: 720 };

export const RACE = {
  laps: 3,
  stormSeconds: 80,
  countdownSeconds: 3,
  ghostGapWindow: 6, // seconds of ghost history compared for the gap panel
};

// Control points of the circuit, clockwise. The loop has a fast top straight,
// a tight hairpin on the right, an S-curve along the bottom and a kink on the
// left — corners that reward braking early, straights that reward courage.
export const TRACK_POINTS = [
  [240, 150], [520, 110], [820, 120], [1060, 170],
  [1130, 330], [1040, 470], [1120, 580], [880, 620],
  [640, 600], [470, 630], [260, 600], [150, 470], [190, 300],
];

export const TRACK = {
  width: 112,
  sampleStep: 4, // px between resampled centreline points
  chevronEvery: 34, // samples between direction chevrons
  startPoint: [400, 620], // the sample nearest this point is the start line
};

// Lap-3 puddle hazards: [centreline sample index fraction, radius px].
// They sit on the racing line, so the rain lap forces a real choice.
export const PUDDLES = [
  { at: 0.18, radius: 30 },
  { at: 0.52, radius: 26 },
  { at: 0.86, radius: 30 },
];

export const CAR = {
  length: 36,
  width: 19,
  radius: 16, // collision circle
  accel: 420, // px/s^2
  brake: 620,
  reverseAccel: 220,
  maxSpeed: 355,
  maxReverse: 120,
  turnRate: 3.1, // rad/s at full lock, scaled by speed
  driftTurn: 4.4,
  offTrackGrip: 0.45, // grip multiplier off the asphalt
  puddleGrip: 0.55, // grip multiplier inside a puddle
  rainGrip: 0.82, // lap-3 rain grip multiplier
  drag: 0.35, // 1/s speed decay
};

// The field. The player starts last (P4) and must carve through.
export const RIVALS = [
  { name: 'VOLT', color: '#ff7a1a', shape: 'wedge', topFactor: 0.985, caution: 1.0, lateral: -26 },
  { name: 'MIRA', color: '#a259ff', shape: 'round', topFactor: 0.976, caution: 1.0, lateral: 24 },
  { name: 'JUNIPER', color: '#19c2b8', shape: 'boxy', topFactor: 0.955, caution: 1.05, lateral: 0 },
];

export const PLAYER = { name: 'YOU', color: '#e8352c', shape: 'stripe', topFactor: 1.0 };

export const PALETTE = {
  grass: '#2e5d33',
  grassDark: '#274e2c',
  asphalt: '#3a3f46',
  asphaltEdge: '#f2ede0',
  centreDash: '#ffd94d',
  chevron: '#ffd94d',
  startLine: '#f5f5f5',
  puddle: '#4aa8dd',
  puddleShine: '#bfe6ff',
  ghost: '#57e6ff',
  hudPanel: 'rgba(12, 16, 20, 0.78)',
  hudText: '#f5f5f5',
  hudAccent: '#ffd94d',
  rain: 'rgba(180, 210, 235, 0.5)',
};
