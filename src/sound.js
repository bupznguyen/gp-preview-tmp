// sound.js — tiny WebAudio bleeps, no audio files: countdown beeps, a finish
// arpeggio, scrape noise and a soft engine hum that follows the player's
// speed. Everything is guarded: no context, no sound, never an error.

export class Sound {
  constructor() {
    this.ctx = null;
    this.engineOsc = null;
    this.engineGain = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.engineOsc = this.ctx.createOscillator();
      this.engineGain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(filter).connect(this.engineGain).connect(this.ctx.destination);
      this.engineOsc.start();
    } catch {
      this.ctx = null;
    }
  }

  beep(freq, seconds, type = 'square', volume = 0.05, when = 0) {
    if (!this.ctx) return;
    try {
      const t0 = this.ctx.currentTime + when;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(volume, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + seconds + 0.02);
    } catch { /* sound is decoration */ }
  }

  countBeep(final) {
    this.beep(final ? 880 : 440, final ? 0.34 : 0.14, 'square', 0.06);
  }

  lapJingle(reverse) {
    this.beep(reverse ? 660 : 523, 0.1, 'triangle', 0.06);
    this.beep(reverse ? 440 : 784, 0.16, 'triangle', 0.06, 0.09);
  }

  finishJingle() {
    [523, 659, 784, 1047].forEach((f, i) => this.beep(f, 0.22, 'triangle', 0.06, i * 0.11));
  }

  setEngine(speedRatio, racing) {
    if (!this.ctx || !this.engineOsc) return;
    try {
      const target = racing ? 0.028 + speedRatio * 0.02 : 0;
      this.engineGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
      this.engineOsc.frequency.setTargetAtTime(52 + speedRatio * 105, this.ctx.currentTime, 0.06);
    } catch { /* ignore */ }
  }
}
