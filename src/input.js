// input.js — keyboard state for the player car, plus the "any key" edges the
// title and finish screens use to start and restart.

export class Input {
  constructor() {
    this.keys = new Set();
    this.pressedEdges = new Set();
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (!e.repeat) this.pressedEdges.add(e.key.toLowerCase());
      this.keys.add(e.key.toLowerCase());
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
  }

  down(...names) {
    return names.some((n) => this.keys.has(n));
  }

  // True once per physical press; consumed by the caller each frame.
  pressed(...names) {
    return names.some((n) => this.pressedEdges.has(n));
  }

  endFrame() {
    this.pressedEdges.clear();
  }

  playerControl() {
    const steer = (this.down('arrowright', 'd') ? 1 : 0) - (this.down('arrowleft', 'a') ? 1 : 0);
    return {
      steer,
      throttle: this.down('arrowup', 'w') ? 1 : 0,
      brake: this.down('arrowdown', 's'),
      drift: this.down(' ', 'shift'),
    };
  }
}
