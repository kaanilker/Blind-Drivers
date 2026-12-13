/**
 * sound.js
 * 100% procedural Web Audio API sound effects (zero external audio files, zero AI audio).
 * Opt-in via top-bar Sound toggle; respects browser autoplay policy gracefully.
 */

let ctx = null;
let enabled = false;
let lastCrashTime = 0;
let lastPingTime = 0;

function ensureCtx() {
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) ctx = new AudioCtx();
  }
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

export function isSoundEnabled() {
  return enabled;
}

export function toggleSound() {
  enabled = !enabled;
  if (enabled) {
    ensureCtx();
    playClickTick(520);
  }
  return enabled;
}

/**
 * Subtle tactile mechanical tick for sliders, inline numbers, and toggles.
 */
export function playClickTick(freq = 680) {
  if (!enabled) return;
  const ac = ensureCtx();
  if (!ac) return;
  const now = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.55, now + 0.035);
  gain.gain.setValueAtTime(0.05, now);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.04);
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(now);
  osc.stop(now + 0.045);
}

/**
 * Pentatonic crystal chime when beating a record, clearing a sector, or unlocking a discovery.
 */
export function playMilestoneChime(stepIndex = 0) {
  if (!enabled) return;
  const ac = ensureCtx();
  if (!ac) return;
  const notes = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5]; // C5 D5 E5 G5 A5 C6
  const freq = notes[Math.abs(stepIndex) % notes.length];
  const now = ac.currentTime;

  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.08, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.32);

  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(now);
  osc.stop(now + 0.34);
}

/**
 * Soft rate-limited crash spark crackle + muted thud.
 */
export function playCrashSpark() {
  if (!enabled) return;
  const ac = ensureCtx();
  if (!ac) return;
  const now = ac.currentTime;
  if (now - lastCrashTime < 0.09) return;
  lastCrashTime = now;

  // Short filtered white-noise spark
  const len = Math.floor(ac.sampleRate * 0.07);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  }
  const noise = ac.createBufferSource();
  noise.buffer = buf;

  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1100;
  filter.Q.value = 1.4;

  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.07, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(ac.destination);
  noise.start(now);
}

/**
 * Submarine/parking-sensor sonar ping for Blindfold Mode:
 * Faster and higher-pitched as the nearest wall gets closer.
 */
export function playBlindfoldPing(minNorm) {
  if (!enabled) return;
  const ac = ensureCtx();
  if (!ac) return;
  const now = ac.currentTime;
  const interval = 0.12 + Math.max(0, Math.min(1, minNorm)) * 0.42;
  if (now - lastPingTime < interval) return;
  lastPingTime = now;

  const freq = 920 - Math.max(0, Math.min(1, minNorm)) * 460;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.045, now);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.08);
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(now);
  osc.stop(now + 0.085);
}
