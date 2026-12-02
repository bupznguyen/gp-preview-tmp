// Keyboard input: arrows/WASD to drive, SPACE to drift, ENTER to start and
// restart. Works in the browser only; the headless sim feeds input objects
// straight into the game step instead.

const DRIVE_KEYS = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'drift',
};

export function createInput() {
  return {
    up: false, down: false, left: false, right: false, drift: false,
    enterPressed: false,
    attached: false,
    _down: null,
    _up: null,
  };
}

export function attachInput(input, element) {
  if (input.attached || typeof window === 'undefined') return input;
  const down = (e) => {
    const key = DRIVE_KEYS[e.code];
    if (key) { input[key] = true; e.preventDefault(); }
    if (e.code === 'Enter') input.enterPressed = true;
  };
  const up = (e) => {
    const key = DRIVE_KEYS[e.code];
    if (key) { input[key] = false; e.preventDefault(); }
  };
  const blur = () => {
    input.up = input.down = input.left = input.right = input.drift = false;
  };
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', blur);
  input._down = down;
  input._up = up;
  input._blur = blur;
  input.attached = true;
  if (element && element.focus) element.focus();
  return input;
}

export function consumeEnter(input) {
  const pressed = input.enterPressed;
  input.enterPressed = false;
  return pressed;
}

// A plain input snapshot the game step consumes (also what the sim passes).
export function snapshot(input) {
  return {
    up: input.up, down: input.down, left: input.left,
    right: input.right, drift: input.drift,
  };
}
