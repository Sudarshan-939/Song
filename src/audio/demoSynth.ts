import { encodeWav } from "./wav";

/**
 * The built-in demo track: a short original instrumental rendered in pure JS
 * (no audio files shipped) so the styles can always be seen in action.
 * 100 BPM, 4/4, 20 bars (48 s), chords Am–F–C–G cycling.
 */

export const DEMO_BPM = 100;
export const DEMO_BAR_S = (60 / DEMO_BPM) * 4; // 2.4 s
export const DEMO_BARS = 20;
export const DEMO_DURATION_S = DEMO_BAR_S * DEMO_BARS; // 48 s
export const DEMO_LYRIC_START_BAR = 3; // lyrics begin here (t = 4.8 s)
export const DEMO_LINES = 8;
export const DEMO_LINE_S = DEMO_BAR_S * 2; // one line per two bars

const SR = 44100;
// Chord roots as MIDI notes: Am, F, C, G.
const CHORD_ROOTS = [45, 41, 48, 43];
// A-minor pentatonic melody, one entry per beat, per lyric line (null = rest).
const MELODY: Array<Array<number | null>> = [
  [64, 67, 69, 67, 64, 62, 60, 62],
  [69, 72, 74, 72, 69, 67, 64, 67],
  [67, 69, 72, 74, 72, 69, 67, 64],
  [64, 67, 69, 72, 69, 67, 64, 62],
  [72, 74, 76, 74, 72, 69, 67, 69],
  [76, 74, 72, 69, 67, 69, 72, 74],
  [74, 72, 69, 67, 69, 72, 74, 77],
  [76, 74, 72, 69, 72, 69, 67, 69],
];

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

let cachedUrl: string | null = null;

/** Render (once) and return an object URL for the demo track. */
export function demoSongUrl(): string {
  if (cachedUrl) return cachedUrl;
  const { left, right } = renderDemoSong();
  cachedUrl = URL.createObjectURL(encodeWav([left, right], SR));
  return cachedUrl;
}

export function renderDemoSong(): { left: Float32Array; right: Float32Array } {
  const n = Math.round(DEMO_DURATION_S * SR);
  const left = new Float32Array(n);
  const right = new Float32Array(n);

  const add = (fn: (i: number, t: number) => number, from: number, to: number, gain: number, pan = 0) => {
    const s0 = Math.max(0, Math.round(from * SR));
    const s1 = Math.min(n, Math.round(to * SR));
    const gl = gain * Math.min(1, 1 - pan * 0.7);
    const gr = gain * Math.min(1, 1 + pan * 0.7);
    for (let i = s0; i < s1; i++) {
      const v = fn(i, i / SR);
      left[i] += v * gl;
      right[i] += v * gr;
    }
  };

  const barStart = (bar: number) => (bar - 1) * DEMO_BAR_S;
  const chordOf = (bar: number) => CHORD_ROOTS[(bar - 1) % 4];

  // ---- Pad: soft detuned sines on the triad, one per bar. ----
  for (let bar = 1; bar <= DEMO_BARS; bar++) {
    const t0 = barStart(bar);
    const root = chordOf(bar);
    const freqs = [root, root + (root === 41 ? 4 : 3), root + 7].map(mtof);
    for (let k = 0; k < freqs.length; k++) {
      const f = freqs[k];
      const det = k === 0 ? 0 : k === 1 ? 0.4 : -0.35;
      add(
        (_i, t) => {
          const local = t - t0;
          const env = Math.min(1, local / 0.25) * Math.min(1, Math.max(0, (DEMO_BAR_S + 0.3 - local) / 0.35));
          const vib = 1 + 0.0015 * Math.sin(2 * Math.PI * 4.7 * t);
          return (Math.sin(2 * Math.PI * (f + det) * vib * t) + 0.35 * Math.sin(2 * Math.PI * f * 2 * t)) * env * 0.05;
        },
        t0,
        t0 + DEMO_BAR_S + 0.35,
        1,
        k === 1 ? 0.4 : k === 2 ? -0.4 : 0,
      );
    }
  }

  // ---- Bass: root eighths with a small pattern. ----
  for (let bar = 1; bar <= DEMO_BARS - 1; bar++) {
    const root = chordOf(bar);
    const t0 = barStart(bar);
    for (let e = 0; e < 8; e++) {
      if (bar <= 2 && e % 2 === 1) continue; // sparse intro
      const note = e === 6 ? root + 7 : root;
      const start = t0 + e * (DEMO_BAR_S / 8);
      add(
        (_i, t) => {
          const local = t - start;
          const dur = 0.22;
          if (local > dur) return 0;
          const env = Math.min(1, local / 0.01) * Math.exp(-local * 6) * Math.min(1, (dur - local) / 0.03);
          const f = mtof(note - 12);
          const ph = 2 * Math.PI * f * t;
          return (Math.sin(ph) + 0.3 * Math.sin(2 * ph)) * env * 0.16;
        },
        start,
        start + 0.24,
        1,
      );
    }
  }

  // ---- Kick: pitch-swept sine on beats 1 and 3. ----
  for (let bar = 3; bar <= DEMO_BARS - 1; bar++) {
    for (const beat of [0, 2]) {
      const start = barStart(bar) + beat * (DEMO_BAR_S / 4);
      add(
        (_i, t) => {
          const local = t - start;
          if (local > 0.22) return 0;
          const env = Math.exp(-local * 18) * Math.min(1, local / 0.004);
          const f = 45 + 90 * Math.exp(-local * 28);
          return Math.sin(2 * Math.PI * f * local) * env * 0.5;
        },
        start,
        start + 0.23,
        1,
      );
    }
  }

  // ---- Hats: short noise ticks on eighths. ----
  for (let bar = 2; bar <= DEMO_BARS - 1; bar++) {
    for (let e = 0; e < 8; e++) {
      if (bar === 2 && e < 4) continue;
      const start = barStart(bar) + e * (DEMO_BAR_S / 8);
      const amp = e % 2 === 0 ? 0.05 : 0.03;
      add(
        (i, t) => {
          const local = t - start;
          if (local > 0.05) return 0;
          const env = Math.exp(-local * 90);
          const noise = Math.sin(i * 12.9898) * 43758.5453;
          const hi = noise - Math.floor(noise);
          return (hi * 2 - 1) * env * amp;
        },
        start,
        start + 0.055,
        1,
        0.25,
      );
    }
  }

  // ---- Snare-ish clap on beats 2 and 4 (second half, for lift). ----
  for (let bar = 9; bar <= DEMO_BARS - 2; bar++) {
    for (const beat of [1, 3]) {
      const start = barStart(bar) + beat * (DEMO_BAR_S / 4);
      add(
        (i, t) => {
          const local = t - start;
          if (local > 0.16) return 0;
          const env = Math.exp(-local * 30);
          const noise = Math.sin((i + 7777) * 78.233) * 12345.678;
          const hi = noise - Math.floor(noise);
          const body = Math.sin(2 * Math.PI * 190 * local) * 0.4;
          return ((hi * 2 - 1) + body) * env * 0.13;
        },
        start,
        start + 0.17,
        1,
        -0.15,
      );
    }
  }

  // ---- Lead "vocal" melody during the lyric lines. ----
  for (let line = 0; line < DEMO_LINES; line++) {
    const lineT = DEMO_LYRIC_START_BAR * DEMO_BAR_S - DEMO_BAR_S + line * DEMO_LINE_S; // bar 3 → t=4.8
    const pattern = MELODY[line];
    for (let b = 0; b < 8; b++) {
      const note = pattern[b];
      if (note == null) continue;
      const start = lineT + b * (DEMO_BAR_S / 4);
      const dur = b % 4 === 3 ? 0.85 : 0.5; // longer on bar-ends
      const isPeak = line >= 4;
      add(
        (_i, t) => {
          const local = t - start;
          if (local > dur + 0.1) return 0;
          const atk = Math.min(1, local / 0.03);
          const rel = Math.min(1, Math.max(0, (dur + 0.08 - local) / 0.1));
          const vibDepth = local > 0.14 ? 0.006 : 0;
          const vib = 1 + vibDepth * Math.sin(2 * Math.PI * 5.6 * local);
          const f = mtof(note) * vib;
          const ph = 2 * Math.PI * f * local;
          // Triangle-ish voice with a touch of octave.
          const v = Math.sin(ph) + 0.22 * Math.sin(2 * ph) + 0.08 * Math.sin(3 * ph);
          return v * atk * rel * (isPeak ? 0.16 : 0.14);
        },
        start,
        start + dur + 0.12,
        1,
        0.08,
      );
    }
  }

  // ---- Master: gentle low shelf on intro/outro fade, soft clip, normalize. ----
  const fadeIn = Math.round(0.4 * SR);
  const fadeOut = Math.round(1.6 * SR);
  let peak = 1e-6;
  for (let i = 0; i < n; i++) {
    let g = 1;
    if (i < fadeIn) g = i / fadeIn;
    else if (i > n - fadeOut) g = (n - i) / fadeOut;
    left[i] = Math.tanh(left[i] * 1.35) * g;
    right[i] = Math.tanh(right[i] * 1.35) * g;
    peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  }
  const norm = 0.88 / peak;
  for (let i = 0; i < n; i++) {
    left[i] *= norm;
    right[i] *= norm;
  }
  return { left, right };
}
