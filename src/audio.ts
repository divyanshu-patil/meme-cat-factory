// Sound as plain numbers: the built-in cat noises, and laying one clip along a video. No browser parts here, so it can be tested on its own.
const { PI, abs, exp, max, min, round, sin, tanh } = Math;
export const RATE = 48_000;
export type Channels = Float32Array<ArrayBuffer>[];
/** id: a built-in noise or one of the creator's own files. at: when it starts. from: how much of the clip is skipped. again: repeats to the end. */
export interface Sound { id: string; name: string; at: number; from: number; gain: number; again: boolean }

type Curve = [at: number, value: number][];
const along = (c: Curve, u: number) => { let i = 1; while (i < c.length - 1 && c[i][0] < u) i++; const [a, b] = [c[i - 1], c[i]], k = min(1, max(0, (u - a[0]) / (b[0] - a[0] || 1))), e = k * k * (3 - 2 * k); return a[1] + (b[1] - a[1]) * e; };
/** pitch and the first two mouth resonances over the length of the call, how loud it is, how much breath is in it, a wobble, and a roll like a purred r */
interface Voice { secs: number; pitch: Curve; f1: Curve; f2: Curve; loud: Curve; breath: number; wobble?: number; roll?: number }
const VOICES: Record<string, Voice> = {
  meow: { secs: 0.78, pitch: [[0, 470], [0.22, 700], [0.5, 660], [1, 360]], f1: [[0, 380], [0.25, 900], [0.6, 1050], [1, 480]], f2: [[0, 1700], [0.2, 2500], [0.6, 1500], [1, 850]], loud: [[0, 0], [0.1, 0.35], [0.3, 1], [0.65, 0.85], [1, 0]], breath: 0.05 },
  mew: { secs: 0.36, pitch: [[0, 880], [0.3, 1240], [1, 930]], f1: [[0, 700], [0.4, 1300], [1, 900]], f2: [[0, 2600], [0.4, 3100], [1, 2300]], loud: [[0, 0], [0.2, 1], [0.6, 0.8], [1, 0]], breath: 0.07 },
  yowl: { secs: 1.7, pitch: [[0, 380], [0.2, 560], [0.55, 690], [0.8, 600], [1, 290]], f1: [[0, 420], [0.3, 850], [0.7, 1000], [1, 430]], f2: [[0, 1500], [0.35, 1900], [0.7, 1350], [1, 760]], loud: [[0, 0], [0.12, 0.6], [0.5, 1], [0.8, 0.8], [1, 0]], breath: 0.08, wobble: 0.035 },
  chirp: { secs: 0.42, pitch: [[0, 340], [0.5, 480], [1, 860]], f1: [[0, 450], [1, 900]], f2: [[0, 1500], [1, 2300]], loud: [[0, 0], [0.12, 0.8], [0.8, 1], [1, 0]], breath: 0.04, roll: 27 },
};
function call(v: Voice): Float32Array<ArrayBuffer> {
  const n = round(v.secs * RATE), out = new Float32Array(n), noise = dice(), ring = (f: number, at: number, wide: number) => 1 / (1 + ((f - at) / wide) ** 2); let phase = 0, air = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n, f0 = along(v.pitch, u) * (1 + (v.wobble ?? 0) * sin((i / RATE) * 2 * PI * 5.5) * min(1, u * 3)), a = along(v.f1, u), b = along(v.f2, u); phase += f0 / RATE; let s = 0, all = 0;
    for (let h = 1; h * f0 < 9000; h++) { const f = h * f0, g = (ring(f, a, 260) + 0.7 * ring(f, b, 420) + 0.22 * ring(f, 4100, 900) + 0.03) / h ** 0.55; s += g * sin(2 * PI * h * phase + h * h * 0.3); all += g; } // overtones, shaped by an opening and closing mouth
    air += (noise() - air) * 0.45; out[i] = (s / all ** 0.72 + air * v.breath * 2) * along(v.loud, u) * (v.roll ? 0.45 + 0.55 * abs(sin(PI * v.roll * (i / RATE))) : 1);
  }
  return level(out);
}
/** The same noise every time, so a preview and its export match. */
const dice = () => { let s = 7; return () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return (s >>> 8) / 8388608 - 1; }; };
const level = (x: Float32Array<ArrayBuffer>) => { let top = 0; for (const v of x) top = max(top, abs(v)); for (let i = 0; i < x.length; i++) x[i] = (x[i] / (top || 1)) * 0.86; return x; };
/** Soft thumps about 26 times a second, fuller breathing out than in. One breath in and out, so it repeats without a seam. */
function purr() {
  const secs = 2, n = secs * RATE, out = new Float32Array(n), noise = dice(); let low = 0, body = 0;
  for (let i = 0; i < n; i++) { const t = i / RATE, u = t / secs, beat = (t * 26) % 1, swell = u < 0.55 ? sin((u / 0.55) * PI) : 0.62 * sin(((u - 0.55) / 0.45) * PI); low += (noise() - low) * 0.06; body += (low - body) * 0.25; out[i] = (body * 3 + sin(2 * PI * 52 * t) * 0.35 + sin(2 * PI * 104 * t) * 0.2) * exp(-beat * 4.2) * min(1, beat * 14) * (0.12 + 0.88 * swell); }
  return level(out);
}
function hiss() { const n = round(0.9 * RATE), out = new Float32Array(n), noise = dice(), loud: Curve = [[0, 0], [0.06, 1], [0.5, 0.75], [1, 0]]; let a = 0, b = 0; for (let i = 0; i < n; i++) { const x = noise(); a += (x - a) * 0.75; b += (x - b) * 0.28; out[i] = tanh((a - b) * 2.2) * along(loud, i / n); } return level(out); }
export const NOISES: { id: string; name: string; make: () => Float32Array<ArrayBuffer> }[] = [
  { id: 'meow', name: 'Meow', make: () => call(VOICES.meow) }, { id: 'mew', name: 'Tiny mew', make: () => call(VOICES.mew) }, { id: 'yowl', name: 'Long meow', make: () => call(VOICES.yowl) }, { id: 'chirp', name: 'Chirp', make: () => call(VOICES.chirp) }, { id: 'purr', name: 'Purr', make: purr }, { id: 'hiss', name: 'Hiss', make: hiss },
];

/** One clip laid along a video of so many seconds, played through so many times. */
export function lay(clip: Channels, s: Sound, secs: number, times = 1): Channels {
  const n = max(1, round(secs * RATE)), at = round(s.at * RATE), from = min(clip[0].length, round(s.from * RATE)), long = clip[0].length - from, fade = min(480, n);
  return [0, 1].map((c) => {
    const src = clip[c] ?? clip[0], one = new Float32Array(n);
    if (long > 0) for (let i = max(0, at); i < n; i++) { const k = i - at; if (k >= long && !s.again) break; one[i] = min(1, max(-1, src[from + (k % long)] * s.gain)) * min(1, (n - i) / fade); } // a short fade, so a clip cut off by the end doesn't click
    if (times === 1) return one; const all = new Float32Array(n * times); for (let k = 0; k < times; k++) all.set(one, k * n); return all;
  });
}
