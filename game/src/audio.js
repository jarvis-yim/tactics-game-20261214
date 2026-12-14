// Bannerfall Tactics — tiny WebAudio synth for sound effects.
// No audio files: every sound is oscillators + filtered noise, created on
// first user gesture. Mute toggle persists for the session only.

let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ensureCtx() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  return ctx;
}

function tone(freq, dur, { type = 'sine', gain = 0.12, slide = 0, delay = 0 } = {}) {
  const ac = ensureCtx();
  if (!ac || muted) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur, { gain = 0.1, freq = 1200, delay = 0 } = {}) {
  const ac = ensureCtx();
  if (!ac || muted) return;
  const t0 = ac.currentTime + delay;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  const amp = ac.createGain();
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start(t0);
}

export const sfx = {
  select() { tone(660, 0.07, { type: 'triangle', gain: 0.06 }); },
  move() { noise(0.12, { gain: 0.05, freq: 500 }); tone(220, 0.1, { type: 'triangle', gain: 0.04, slide: 60 }); },
  attack() { noise(0.14, { gain: 0.14, freq: 2400 }); tone(180, 0.16, { type: 'square', gain: 0.05, slide: -90 }); },
  shoot() { noise(0.1, { gain: 0.1, freq: 3200 }); tone(880, 0.12, { type: 'sawtooth', gain: 0.03, slide: -500 }); },
  hit() { tone(120, 0.18, { type: 'square', gain: 0.09, slide: -50 }); noise(0.1, { gain: 0.08, freq: 700 }); },
  miss() { noise(0.16, { gain: 0.06, freq: 1800 }); },
  crit() { tone(990, 0.12, { type: 'square', gain: 0.08 }); tone(1320, 0.18, { type: 'square', gain: 0.08, delay: 0.07 }); },
  death() { tone(320, 0.4, { type: 'sawtooth', gain: 0.07, slide: -240 }); noise(0.3, { gain: 0.07, freq: 400 }); },
  heal() { tone(523, 0.16, { type: 'sine', gain: 0.08 }); tone(659, 0.16, { delay: 0.1, gain: 0.08 }); tone(784, 0.24, { delay: 0.2, gain: 0.08 }); },
  blast() { noise(0.45, { gain: 0.2, freq: 300 }); tone(70, 0.45, { type: 'sine', gain: 0.16, slide: -30 }); },
  shield() { tone(392, 0.2, { type: 'triangle', gain: 0.09 }); tone(587, 0.28, { type: 'triangle', gain: 0.09, delay: 0.09 }); },
  poison() { tone(440, 0.25, { type: 'sine', gain: 0.06, slide: -180 }); },
  turn() { tone(440, 0.12, { type: 'triangle', gain: 0.07 }); tone(587, 0.18, { type: 'triangle', gain: 0.07, delay: 0.1 }); },
  victory() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.3, { type: 'triangle', gain: 0.1, delay: i * 0.14 })); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.36, { type: 'triangle', gain: 0.1, delay: i * 0.18 })); },
  click() { tone(520, 0.05, { type: 'triangle', gain: 0.05 }); },
  error() { tone(160, 0.16, { type: 'square', gain: 0.06 }); },
};
