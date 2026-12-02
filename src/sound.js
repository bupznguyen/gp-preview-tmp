// Synthesized sound: no audio files, everything is WebAudio oscillators and
// filtered noise. The engine hum follows speed; skids, bumps, countdown
// beeps and the finish fanfare are one-shots. Silent until the first gesture.

export function createSound() {
  return {
    ctx: null,
    engineOsc: null,
    engineGain: null,
    skidSrc: null,
    enabled: true,
    _master: null,
  };
}

export function ensureAudio(sound) {
  if (typeof window === 'undefined' || sound.ctx) return sound.ctx;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    sound.ctx = new Ctx();
    sound._master = sound.ctx.createGain();
    sound._master.gain.value = 0.35;
    sound._master.connect(sound.ctx.destination);
    // Engine: two detuned saws through a lowpass, pitch tracks speed.
    sound.engineOsc = sound.ctx.createOscillator();
    sound.engineOsc.type = 'sawtooth';
    sound.engineOsc.frequency.value = 55;
    const sub = sound.ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 28;
    const subGain = sound.ctx.createGain();
    subGain.gain.value = 0.4;
    sound.engineGain = sound.ctx.createGain();
    sound.engineGain.gain.value = 0;
    const filter = sound.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    sound.engineOsc.connect(filter);
    sub.connect(subGain);
    subGain.connect(filter);
    filter.connect(sound.engineGain);
    sound.engineGain.connect(sound._master);
    sound.engineOsc.start();
    sub.start();
    sound._sub = sub;
  } catch {
    sound.ctx = null;
  }
  return sound.ctx;
}

export function setEngine(sound, speedRatio, drifting) {
  if (!sound.ctx || !sound.engineOsc) return;
  const t = sound.ctx.currentTime;
  const freq = 55 + speedRatio * 165 + (drifting ? 18 : 0);
  sound.engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
  if (sound._sub) sound._sub.frequency.setTargetAtTime(freq / 2, t, 0.05);
  sound.engineGain.gain.setTargetAtTime(0.05 + speedRatio * 0.06, t, 0.08);
}

function beep(sound, freq, dur, type = 'sine', vol = 0.25, when = 0) {
  if (!sound.ctx) return;
  const t0 = sound.ctx.currentTime + when;
  const osc = sound.ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const gain = sound.ctx.createGain();
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain);
  gain.connect(sound._master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

export function playCountdownBeep(sound, final = false) {
  ensureAudio(sound);
  beep(sound, final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.2);
}

export function playBump(sound) {
  ensureAudio(sound);
  beep(sound, 110, 0.12, 'triangle', 0.3);
}

export function playFanfare(sound) {
  ensureAudio(sound);
  const notes = [523, 659, 784, 1047];
  notes.forEach((f, i) => beep(sound, f, 0.35, 'triangle', 0.22, i * 0.13));
}

export function playStormOut(sound) {
  ensureAudio(sound);
  beep(sound, 220, 0.6, 'sawtooth', 0.18);
  beep(sound, 165, 0.9, 'sawtooth', 0.15, 0.25);
}
