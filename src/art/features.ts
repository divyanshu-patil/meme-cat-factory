// Expressions for the photoreal cats, made by moving the real pixels: eyelids uncover the fur beneath, pupils and lips are reshaped in place.
import type { Pixels } from '../pixels.ts';
import { type Eyes, FACES, type Face, type View, lidded } from './cats.ts';
import { UP } from './real.ts';
const { abs, atan2, cos, exp, floor, hypot, max, min, sin } = Math;
type RGB = [number, number, number];
interface Spec { lid?: number; lid2?: number; slant?: number; pup?: number; slit?: boolean; shut?: 'up' | 'down'; m: keyof typeof MOUTHS; blush?: number; wet?: boolean; gx?: number; gy?: number; big?: number }
/** lift: how far each corner of the mouth rises. open: height of the gap. wide: share of the mouth that opens. */
const MOUTHS = { w: {}, grin: { lift: [11, 11], open: 13, wide: 0.86 }, open: { lift: [2, 2], open: 24, wide: 0.82 }, frown: { lift: [-7, -7] }, fang: { lift: [-5, -5], open: 9, wide: 0.9, teeth: 1 }, wobble: { lift: [3, 3], wobble: 2.4 }, skew: { lift: [10, -5] }, o: { lift: [-3, -3], open: 25, wide: 0.6 }, flat: { lift: [7, 7] } } as Record<string, { lift?: [number, number]; open?: number; wide?: number; wobble?: number; teeth?: number }>;
/** Degrees each ear turns away from the head. */
const EARS: Partial<Record<Face, [number, number]>> = { sad: [26, 26], angry: [34, 34], embarrassed: [18, 18], sleepy: [14, 14], bored: [10, 10], confused: [24, -4], shocked: [-8, -8], asleep: [12, 12] };
const FLAT = 34;
export const earTurn = (face: Face, slot: string, side: boolean, own?: number) => { const k = own === undefined ? EARS[face] : [own * FLAT, own * FLAT]; return (side ? 0.45 : 1) * (slot === 'earL' ? -(k?.[0] ?? 0) : (k?.[1] ?? 0)); };
export const earsOf = (face: Face, o: Eyes) => o.ears ?? ((EARS[face]?.[0] ?? 0) + (EARS[face]?.[1] ?? 0)) / 2 / FLAT;
export const specOf = (f: Face) => FACES[f] as Spec;

const smooth = (a: number, b: number, v: number) => { const t = min(1, max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
function sample({ data, width: w, height: h }: Pixels, x: number, y: number, out: number[]) {
  const x0 = floor(x), y0 = floor(y), fx = x - x0, fy = y - y0; let r = 0, g = 0, b = 0, a = 0;
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const X = x0 + i, Y = y0 + j; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const k = (Y * w + X) * 4, q = (i ? fx : 1 - fx) * (j ? fy : 1 - fy) * data[k + 3]; r += data[k] * q; g += data[k + 1] * q; b += data[k + 2] * q; a += q; }
  out[0] = a ? r / a : 0; out[1] = a ? g / a : 0; out[2] = a ? b / a : 0; out[3] = a;
}
/** Paints c over a pixel. */
const over = (p: number[], c: RGB, a: number) => { const A = a * 255, k = A / (A + p[3] * (1 - a) || 1); for (let i = 0; i < 3; i++) p[i] += (c[i] - p[i]) * k; p[3] = A + p[3] * (1 - a); };

const PUPIL = 0.64;
export interface EyeBox { x: number; y: number; rx: number; ry: number; side: -1 | 1; lash: RGB }
export function paintEye(src: Pixels, e: EyeBox, face: Face, o: Eyes, blink: boolean): Pixels {
  const F = lidded(specOf(face), o), { width: w, height: h } = src, out = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }, p = [0, 0, 0, 0], shut = F.shut ?? (blink ? 'down' : undefined), s = e.side;
  const lid = (s > 0 ? F.lid2 ?? F.lid : F.lid) ?? 0, drop = -1.12 + lid * 1.75, pup = PUPIL * min(1.3, max(0.16, o.pupil * (F.pup && face !== 'blank' ? F.pup / 0.8 : 1))), gx = ((F.gx ?? 0) + o.gazeX - s * o.cross) * 0.3, gy = ((F.gy ?? 0) + o.gazeY) * 0.3;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let u = (x - e.x) / e.rx, v = (y - e.y) / e.ry; const r = hypot(u, v);
    if (shut) {
      p.fill(0); const line = shut === 'up' ? -0.3 + 0.62 * u * u : 0.34 - 0.5 * u * u, d = abs(v - line), t = 0.12 * (1 - 0.75 * u ** 4);
      if (abs(u) < 1.02) { over(p, e.lash, 0.2 * smooth(0.5, 0, d) * smooth(1.05, 0.6, r)); over(p, e.lash, smooth(t + 0.05, t - 0.03, d) * smooth(1.02, 0.86, abs(u))); }
    } else {
      if (r < 0.95 && (pup !== PUPIL || gx || gy || F.slit)) {
        const f = 1 - (r / 0.95) ** 2; u -= gx * f; v -= gy * f; const q = hypot(u, v), a = atan2(v, u), edge = F.slit ? 0.74 / hypot(cos(a) / 0.36, sin(a)) : pup, from = q < edge ? (q * PUPIL) / edge : PUPIL + ((q - edge) * (0.95 - PUPIL)) / (0.95 - edge);
        sample(src, e.x + cos(a) * from * e.rx, e.y + sin(a) * from * e.ry, p);
        // a smaller pupil leaves more iris showing, so let some light into it and keep the glint
        const glow = 1 + 0.8 * max(0, 1 - edge / PUPIL) * smooth(0.82, 0.55, q); const shine = max(p[0], p[1], p[2]) / 255; for (let i = 0; i < 3; i++) p[i] = min(255, p[i] * (1 + (glow - 1) * max(0, 1 - shine * 1.3)) + (glow - 1) * 14); over(p, [118, 90, 54], max(0, 1 - edge / PUPIL) * smooth(0.45, 0.85, shine) * smooth(1, 0.85, q) * 0.85); over(p, [14, 12, 13], p[3] / 255 * smooth(edge + 0.035, edge - 0.035, q)); over(p, [255, 255, 255], 0.92 * smooth(0.15, 0.09, hypot(u - 0.2, (v + 0.26) * 1.05))); u = (x - e.x) / e.rx; v = (y - e.y) / e.ry;
      } else sample(src, x, y, p);
      if (F.wet && r < 0.9) over(p, [225, 240, 255], 0.75 * smooth(0.1, 0.02, abs(v - 0.62 + u * u * 0.35)) * smooth(0.62, 0.3, abs(u)));
      if (lid || F.slant) {
        const line = drop + 0.3 * u * u * (1 - lid) + (F.slant ?? 0) * 0.85 * s * u, d = v - line; p[3] *= smooth(-0.05, 0.05, d);
        if (r < 1.03 && d < 0.05) over(p, e.lash, 0.3 * smooth(-0.75, 0, d) * smooth(1.03, 0.85, r)); // the lid's own shadow
        const t = 0.075 * (1 - 0.6 * u ** 4); if (r < 1.1) over(p, e.lash, smooth(t + 0.05, t - 0.02, abs(d)) * smooth(1.1, 0.98, r));
      }
    }
    out.data.set(p, (y * w + x) * 4);
  }
  return out;
}

/** The mouth line on each view of the muzzle: middle (x, y) from its hinge, then reach to the left and right, in sheet pixels. */
const LIPS: Record<View, [number, number, number, number] | null> = { front: [0, 9, 23, 23], 'front-left': [-12, 9, 13, 28], 'front-right': [14, 9, 25, 14], left: [-15, 10, 4, 14], right: [15, 10, 14, 4], rear: null };
/** Extra room below the muzzle for an open mouth, in picture pixels. */
export const JAW = 30 * UP;
export function paintMouth(src: Pixels, px: number, py: number, view: View, face: Face, meow: boolean, own?: Eyes): Pixels {
  const L = LIPS[view], was = MOUTHS[meow ? 'open' : specOf(face).m], M = meow || !own ? was : { ...was, ...(own.open !== undefined && { open: own.open * 27, wide: was.wide ?? 0.82 }), ...(own.smile !== undefined && { lift: [own.smile * 11, own.smile * 11] as [number, number] }) }; if (!L || !Object.keys(M).length) return src;
  const [ax, ay, l, r] = L, { width: w } = src, h = src.height + JAW, out = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }, p = [0, 0, 0, 0], open = M.open ?? 0, wide = M.wide ?? 1;
  for (let Y = 0; Y < h; Y++) for (let X = 0; X < w; X++) {
    const x = (X - px) / UP, y = (Y - py) / UP, s = x < ax ? 0 : 1, u = abs(x - ax) / (s ? r : l), rest = ay + 11 * min(1.2, u), rise = (M.lift?.[s] ?? 0) * smooth(0.12, 1, u) * smooth(2, 1.15, u) + (M.wobble ? sin(x * 0.55) * M.wobble * smooth(1.2, 0.6, u) : 0);
    const lip = rest - rise, gap = u < wide ? open * Math.sqrt(1 - (u / wide) ** 2) : 0; let at = y;
    if (y > lip && y < lip + gap) {
      const q = (y - lip) / (gap || 1), v = (x - ax) / ((s ? r : l) * wide); p[0] = 96 - 52 * exp(-q * 2.2) - 22 * abs(v); p[1] = 24 - 12 * exp(-q * 2.2); p[2] = 34 - 14 * exp(-q * 2.2); p[3] = 255;
      const t = hypot(v / 0.72, (q - 1.12) / 0.66); if (open > 10) over(p, [226 - 40 * abs(v), 122 - 26 * abs(v), 132 - 26 * abs(v)], smooth(1, 0.86, t) * 0.96);
      const tooth = min(9, gap * (M.teeth ? 0.8 : 0.42)); for (const m of [-0.46, 0.46]) { const e = abs(v - m) / 0.13, d = (y - lip) / tooth; if (gap > 5 && e < 1 && d < 1 - e) over(p, [250, 246, 238], smooth(0, 0.25, 1 - e - d)); }
      over(p, [30, 8, 12], 0.55 * smooth(1.6, 0, (y - lip) * 0.9)); if (gap - (y - lip) < 1.2) over(p, [120, 60, 62], 0.5);
    } else {
      if (y >= lip + gap) at = y - gap; // the chin drops with the jaw
      at += rise * exp(-(((at - lip) / 15) ** 2)); sample(src, px + x * UP, py + at * UP, p); if (y > lip && gap) over(p, [60, 25, 25], p[3] / 255 * 0.35 * smooth(3, 0, y - lip - gap));
    }
    out.data.set(p, (Y * w + X) * 4);
  }
  return out;
}
