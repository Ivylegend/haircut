/**
 * Synthesises the demo soundtrack: an original, calm 96 BPM piece (pad, plucked arpeggio, sub bass, soft kick and hats)
 * with no samples, so there is nothing to license.
 *   npx tsx web/scripts/demo-music.mts <seconds> <out.wav>
 * Writes 48 kHz 16-bit stereo WAV. Loudness and fades are applied when it is mixed with the video.
 */
import { writeFileSync } from "node:fs";

const seconds = Number(process.argv[2] ?? 100);
const out = process.argv[3] ?? "demo-music.wav";
const SR = 48_000;
const BPM = 96;
const beat = 60 / BPM;
const bar = 4 * beat;
const N = Math.ceil((seconds + 1) * SR);

const L = new Float32Array(N);
const R = new Float32Array(N);
const send = new Float32Array(N); // reverb send (mono)
const echo = new Float32Array(N); // delay send (mono)

const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
const TAU = Math.PI * 2;

// Fmaj7 - Am7 - Cmaj7 - G6, two bars each. Voicings kept close for a soft pad.
const chords = [
  { bass: 41, pad: [53, 57, 60, 64], arp: [65, 69, 72, 76] },
  { bass: 45, pad: [55, 57, 60, 64], arp: [69, 72, 76, 79] },
  { bass: 36, pad: [55, 59, 60, 64], arp: [67, 71, 72, 76] },
  { bass: 43, pad: [55, 59, 62, 64], arp: [67, 71, 74, 79] },
];
const bars = Math.ceil(seconds / bar);

function add(buf: Float32Array, i: number, v: number) {
  if (i >= 0 && i < N) buf[i] += v;
}

// Pad: three detuned soft oscillators per note, slow attack and release, gently low-passed.
function pad(t0: number, dur: number, notes: number[], gain: number) {
  const a = 1.2, r = 1.6;
  const start = Math.floor(t0 * SR), len = Math.floor((dur + r) * SR);
  let lp = 0;
  const k = 1 - Math.exp((-TAU * 1400) / SR);
  for (let n = 0; n < len; n++) {
    const t = n / SR;
    const env = t < a ? t / a : t < dur ? 1 : Math.max(0, 1 - (t - dur) / r);
    let s = 0;
    for (const m of notes) {
      const f = hz(m);
      for (const d of [-0.0018, 0, 0.0021]) {
        const ph = TAU * f * (1 + d) * t;
        s += Math.sin(ph) + 0.28 * Math.sin(2 * ph) + 0.12 * Math.sin(3 * ph);
      }
    }
    lp += k * (s - lp);
    const v = lp * env * gain;
    const i = start + n;
    const wob = 0.5 + 0.08 * Math.sin(TAU * 0.13 * (t0 + t));
    add(L, i, v * (1.05 - wob * 0.1));
    add(R, i, v * (0.95 + wob * 0.1));
    add(send, i, v * 0.6);
  }
}

// Plucked string (Karplus-Strong), panned, into delay and reverb.
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
function pluck(t0: number, m: number, gain: number, pan: number) {
  const f = hz(m);
  const period = Math.max(2, Math.round(SR / f));
  const buf = new Float32Array(period);
  for (let i = 0; i < period; i++) buf[i] = rand();
  // Soften the attack by pre-filtering the noise burst.
  for (let p = 0; p < 2; p++) for (let i = 1; i < period; i++) buf[i] = 0.5 * (buf[i] + buf[i - 1]);
  const len = Math.floor(1.6 * SR);
  const start = Math.floor(t0 * SR);
  let idx = 0;
  for (let n = 0; n < len; n++) {
    const next = (idx + 1) % period;
    const s = buf[idx];
    buf[idx] = 0.4985 * (buf[idx] + buf[next]);
    idx = next;
    const env = Math.min(1, n / 96);
    const v = s * gain * env;
    add(L, start + n, v * (1 - pan));
    add(R, start + n, v * (1 + pan));
    add(echo, start + n, v * 0.5);
    add(send, start + n, v * 0.35);
  }
}

function bass(t0: number, dur: number, m: number, gain: number) {
  const f = hz(m);
  const start = Math.floor(t0 * SR), len = Math.floor(dur * SR);
  for (let n = 0; n < len; n++) {
    const t = n / SR;
    const env = Math.min(1, t / 0.02) * Math.exp(-t * 1.1) * Math.min(1, (dur - t) / 0.08);
    const v = (Math.sin(TAU * f * t) + 0.15 * Math.sin(TAU * 2 * f * t)) * env * gain;
    add(L, start + n, v);
    add(R, start + n, v);
  }
}

function kick(t0: number, gain: number) {
  const start = Math.floor(t0 * SR), len = Math.floor(0.45 * SR);
  let ph = 0;
  for (let n = 0; n < len; n++) {
    const t = n / SR;
    const f = 44 + 80 * Math.exp(-t * 28);
    ph += (TAU * f) / SR;
    const v = Math.sin(ph) * Math.exp(-t * 7.5) * gain;
    add(L, start + n, v);
    add(R, start + n, v);
  }
}

function hat(t0: number, gain: number, pan: number) {
  const start = Math.floor(t0 * SR), len = Math.floor(0.09 * SR);
  let prev = 0;
  for (let n = 0; n < len; n++) {
    const w = rand();
    const hp = w - prev; // crude high-pass
    prev = w;
    const v = hp * Math.exp((-n / SR) * 55) * gain;
    add(L, start + n, v * (1 - pan));
    add(R, start + n, v * (1 + pan));
  }
}

// ---- Arrangement ------------------------------------------------------------------------------------------------
const arpPatterns = [
  [0, 1, 2, 3, 2, 1, 2, 3],
  [0, 2, 1, 3, 2, 3, 1, 2],
];
const lastBar = bars - 1;
for (let b = 0; b < bars; b++) {
  const c = chords[Math.floor(b / 2) % 4];
  const t = b * bar;
  const outro = b >= lastBar - 1;
  if (b % 2 === 0) pad(t, 2 * bar - 0.2, c.pad, 0.018);
  // Arpeggio from bar 2, eighth notes, a second pattern on alternate passes.
  if (b >= 1 && !outro) {
    const pat = arpPatterns[Math.floor(b / 8) % 2];
    for (let e = 0; e < 8; e++) {
      const accent = e % 2 === 0 ? 1 : 0.72;
      pluck(t + (e * beat) / 2, c.arp[pat[e]], 0.16 * accent * (b < 3 ? 0.6 : 1), e % 2 ? 0.25 : -0.25);
    }
  }
  // Rhythm section from bar 4.
  if (b >= 3 && !outro) {
    bass(t, 2 * beat - 0.05, c.bass, 0.22);
    bass(t + 2 * beat, 2 * beat - 0.05, c.bass, 0.17);
    kick(t, 0.38);
    kick(t + 2 * beat, 0.3);
    for (let e = 0; e < 4; e++) hat(t + e * beat + beat / 2, 0.05, e % 2 ? 0.3 : -0.3);
  }
}
// Final chord rings out.
const end = lastBar * bar;
pad(end - bar, bar * 2, chords[0].pad, 0.02);
pluck(end - bar, chords[0].arp[0], 0.14, 0);
pluck(end - bar + beat, chords[0].arp[2], 0.1, 0.2);

// ---- Effects ----------------------------------------------------------------------------------------------------
// Dotted-eighth ping-pong delay.
{
  const d = Math.round(0.75 * beat * SR);
  const fb = 0.38;
  const dl = new Float32Array(N), dr = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    dl[i] = echo[i] + (i >= d ? dr[i - d] * fb : 0);
    dr[i] = i >= d ? dl[i - d] : 0;
    L[i] += 0.35 * (i >= d ? dl[i - d] : 0);
    R[i] += 0.35 * dr[i];
    send[i] += 0.2 * (dl[i] + dr[i]);
  }
}
// Schroeder-style reverb: four damped combs and two all-passes per side.
function reverb(input: Float32Array, spread: number) {
  const scale = SR / 44_100;
  const combs = [1557, 1617, 1491, 1422].map((d) => Math.round((d + spread) * scale));
  const aps = [556, 441].map((d) => Math.round((d + spread) * scale));
  const y = new Float32Array(N);
  for (const d of combs) {
    const buf = new Float32Array(d);
    let p = 0, filt = 0;
    for (let i = 0; i < N; i++) {
      const o = buf[p];
      filt = o * 0.6 + filt * 0.4;
      buf[p] = input[i] + filt * 0.86;
      p = (p + 1) % d;
      y[i] += o * 0.25;
    }
  }
  for (const d of aps) {
    const buf = new Float32Array(d);
    let p = 0;
    for (let i = 0; i < N; i++) {
      const b = buf[p];
      const v = -y[i] + b;
      buf[p] = y[i] + b * 0.5;
      p = (p + 1) % d;
      y[i] = v;
    }
  }
  return y;
}
const revL = reverb(send, 0), revR = reverb(send, 23);
for (let i = 0; i < N; i++) {
  L[i] += 0.32 * revL[i];
  R[i] += 0.32 * revR[i];
}

// ---- Master: normalise, gentle saturation, 16-bit WAV ------------------------------------------------------------
let peak = 0;
for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
const g = 0.9 / (peak || 1);
const pcm = Buffer.alloc(44 + N * 4);
pcm.write("RIFF", 0);
pcm.writeUInt32LE(36 + N * 4, 4);
pcm.write("WAVEfmt ", 8);
pcm.writeUInt32LE(16, 16);
pcm.writeUInt16LE(1, 20);
pcm.writeUInt16LE(2, 22);
pcm.writeUInt32LE(SR, 24);
pcm.writeUInt32LE(SR * 4, 28);
pcm.writeUInt16LE(4, 32);
pcm.writeUInt16LE(16, 34);
pcm.write("data", 36);
pcm.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) {
  const l = Math.tanh(L[i] * g * 1.1) / Math.tanh(1.1);
  const r = Math.tanh(R[i] * g * 1.1) / Math.tanh(1.1);
  pcm.writeInt16LE(Math.round(l * 32767), 44 + i * 4);
  pcm.writeInt16LE(Math.round(r * 32767), 46 + i * 4);
}
writeFileSync(out, pcm);
console.log(`wrote ${out}: ${(N / SR).toFixed(1)} s, ${bars} bars at ${BPM} BPM`);
