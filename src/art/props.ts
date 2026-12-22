// Original props, hats and clothes. Wearables are sculpted on the cat's own body so they fit from every view.
import { type CatSpec, type Slot, HEAD_Y, armSdf, partShape, skull, torsoSdf } from './cats.ts';
import { type Colour, type Shape, type Vec, box, clamp, cone, cyl, ell, hypot, mix, mixc, noise, smax, smin, step } from './sdf.ts';
const { abs, atan2, cos, floor, max, min, round, sin, sqrt } = Math;

/** part: just above the body part it sits on. neck: over the arms, under the chin. top: in front of the whole cat. */
export type Layer = 'back' | 'part' | 'neck' | 'top';
export interface PropSpec {
  id: string; name: string; tags: string; group: 'wear' | 'hold' | 'scene';
  color?: string; layer?: Layer;
  /** body part it attaches to, and where on that part */
  on?: Slot; at?: [number, number]; yaw?: number;
  /** wearables: one piece per covered body part */
  covers?: Slot[]; fit?: (cat: CatSpec, slot: Slot, c: Colour) => Shape;
  shape?: (c: Colour) => Shape;
  /** where typed text goes, in prop units: x, y, max width, max height */
  label?: [number, number, number, number];
}

export const hex = (h: string): Colour => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Vec;
const shade = (c: Colour, m: number): Colour => [clamp(c[0] * m, 0, 255), clamp(c[1] * m, 0, 255), clamp(c[2] * m, 0, 255), c[3]];
const len = (c: Colour, l: number): Colour => [c[0], c[1], c[2], l];
const CREAM: Colour = [252, 244, 230], INK: Colour = [48, 44, 56];
/** tip a shape so its top faces the camera a little */
const look = (a: number, s: Shape): Shape => {
  const c = cos(a), n = sin(a);
  return { ...s, sdf: (x, y, z) => s.sdf(x, y * c - z * n, y * n + z * c), col: (x, y, z, nx, ny, nz) => s.col(x, y * c - z * n, y * n + z * c, nx, ny * c - nz * n, ny * n + nz * c) };
};
const paw = (x: number, y: number) => min(hypot(x, (y - 8) * 1.2) - 15, ...[[-20, -8], [-8, -20], [8, -20], [20, -8]].map(([a, b]) => hypot(x - a, (y - b) * 0.85) - 6.5));
const rib = (x: number, z: number, n: number) => 0.88 + 0.12 * sin(atan2(x, z) * n);
const wool = (x: number, y: number, z: number) => 0.9 + 0.1 * sin(atan2(x, z) * 90 + abs(((y / 9) % 2) - 1) * 3) * sin(y * 0.7);
const down = (x: number, _y: number, z: number): Vec => [x * 0.3, 100, z * 0.3];

const onHead = (cat: CatSpec, s: Omit<Shape, 'box' | 'zr'> & Partial<Shape>): Shape => {
  const head = partShape(cat, 'head').sdf;
  return { box: [-345, HEAD_Y - 440, 345, HEAD_Y + 236], zr: 340, hide: head, ...s,
    sdf: (x, y, z) => s.sdf(x, y - HEAD_Y, z), col: (x, y, z, a, b, c) => s.col(x, y - HEAD_Y, z, a, b, c) };
};
const onTorso = (cat: CatSpec, s: Omit<Shape, 'box' | 'zr'> & Partial<Shape>): Shape => ({ box: [-290 * cat.belly, -225, 290 * cat.belly, 270], zr: 290, ...s });
const chestZ = (cat: CatSpec, y: number) => { let z = 260; while (z > 0) { const d = torsoSdf(cat, 0, y, z); if (d < 0.5) break; z -= d; } return z; };

const specs = (lens: Colour) => (cat: CatSpec, _s: Slot, c: Colour): Shape => {
  const w = cat.headW, E = 100 * w, Z = 208;
  const glass = (x: number, y: number, z: number) => max(hypot(abs(x) - E, y - 14) - 63, abs(z - Z) - 2);
  return onHead(cat, { gloss: 0.8, shine: 60, sdf: (x, y, z) => {
    const X = abs(x), rim = hypot(hypot(X - E, y - 14) - 64, z - Z) - 6.5;
    return min(rim, glass(x, y, z), cone(x, y, z, -E + 62, 4, Z, E - 62, 4, Z, 6), cone(X, y, z, E + 63, 4, Z - 2, 262 * w, -6, 70, 5.5));
  }, col: (x, y, z) => (glass(x, y, z) < 1 && hypot(abs(x) - E, y - 14) < 58 ? lens : len(c, 1)) });
};

/** Thin oval frames with a flick at the corners, worn low on the nose. */
const slim = (cat: CatSpec, _s: Slot, c: Colour): Shape => {
  const w = cat.headW, E = 92 * w, Y = 34, Z = 214, a = 0.16, oval = (x: number, y: number) => { const u = abs(x) - E, v = y - Y; return ell(u * cos(a) - v * sin(a), u * sin(a) + v * cos(a), 0, 0, 0, 0, 70 * w, 45, 9); };
  return onHead(cat, { gloss: 0.7, shine: 40, sdf: (x, y, z) => { const X = abs(x), o = oval(x, y); return min(hypot(o, z - Z) - 7, max(o, abs(z - Z) - 1.5), cone(x, y, z, -E + 66 * w, Y + 4, Z, E - 66 * w, Y + 4, Z, 7), cone(X, y, z, E + 60 * w, Y - 22, Z - 2, E + 92 * w, Y - 34, Z - 22, 9, 6), cone(X, y, z, E + 88 * w, Y - 33, Z - 20, 262 * w, -8, 70, 6)); },
    col: (x, y) => (oval(x, y) < -6 ? [255, 246, 246, 0.1] : len(c, 1)) });
};

const knitTop = (cat: CatSpec, slot: Slot, paint: (x: number, y: number, z: number) => Colour, neck: number): Shape => {
  if (slot !== 'torso') {
    const s = slot === 'armL' ? -1 : 1;
    return { ...partShape(cat, slot), fur: 5, dense: 0.3, flow: down,
      sdf: (x, y, z) => { const d = armSdf(s, x, y, z); return smin(max(d - 9, y - 100), smax(d - 15, abs(y - 92) - 15, 12), 8); },
      col: (x, y, z) => len(abs(y - 92) < 15 ? shade(paint(x, 0, z), 0.86 * rib(x, z, 22)) : shade(paint(x, y - 40, z), wool(x, y, z)), 0.8) };
  }
  return onTorso(cat, { fur: 5, dense: 0.3, flow: down,
    sdf: (x, y, z) => { const d = torsoSdf(cat, x, y, z); return smin(smin(max(d - 10, y - 128, -y - 160), smax(d - 16, abs(y - 120) - 17, 14), 8), smax(d - neck - 3, abs(y + 86) - 20, 26), 14); },
    col: (x, y, z) => len(abs(y - 120) < 17 || abs(y + 88) < 18 ? shade(paint(x, 0, z), 0.86 * rib(x, z, 46)) : shade(paint(x, y, z), wool(x, y, z)), 0.8) });
};

/** A town pigeon in profile, facing right. */
const pigeon = (c: Colour): Shape => {
  const a = 0.5, C = cos(a), N = sin(a), along = (x: number, y: number) => x * C - y * N, across = (x: number, y: number) => x * N + y * C; // the body's own axis, chest up
  const wing = (u: number, v: number, z: number) => ell(u, v, abs(z), -22, -2, 40, 98, 40, 24), neck = (x: number, y: number, z: number) => cone(x, y, z, 52, -34, 0, 78, -112, 0, 47, 25);
  const leg = (x: number, y: number, z: number) => { const Z = abs(z) - 21; return min(cone(x, y, Z, 4, 48, 0, 10, 122, 0, 9, 6), cone(x, y, Z, 10, 124, 0, 46, 129, 4, 6, 4), cone(x, y, Z, 10, 124, 0, 36, 130, 19, 6, 4), cone(x, y, Z, 10, 124, 0, -16, 129, 0, 6, 4)); };
  const beak = (x: number, y: number, z: number) => cone(x, y, z, 102, -124, 0, 131, -113, 0, 9, 3), eye = (x: number, y: number, z: number) => hypot(x - 93, y + 134, abs(z) - 19) - 7;
  return { box: [-215, -175, 150, 145], zr: 190, fur: 7, dense: 0.24, flow: (x, y) => (x > 40 && y < -30 ? [-20, 90, 0] : [-100, 55, 0]), sdf: (x, y, z) => {
    const u = along(x, y), v = across(x, y); let d = smin(ell(u, v, z, 0, 0, 0, 104, 63, 58), neck(x, y, z), 34); d = smin(d, ell(x, y, z, 86, -129, 0, 29, 26, 25), 12); d = smin(d, ell(u, v, z, -138, 0, 0, 74, 13, 31), 26);
    return min(smin(d, wing(u, v, z), 5), leg(x, y, z), beak(x, y, z), eye(x, y, z)) * 0.9;
  }, col: (x, y, z, _nx, ny) => {
    if (eye(x, y, z) < 1) return hypot(x - 94, y + 134) < 3.6 ? [18, 16, 20, 0] : [224, 112, 38, 0]; if (leg(x, y, z) < 1.5) return [206, 92, 98, 0]; if (beak(x, y, z) < 1) return x < 112 ? [226, 224, 226, 0] : [62, 60, 68, 0];
    const u = along(x, y), v = across(x, y), n = 0.92 + noise(x * 0.06, y * 0.06, z * 0.06) * 0.16;
    if (wing(u, v, z) < 3) return len(u < -104 ? shade(c, 0.42) : (abs(u + 40 + v * 0.35) < 8 && v > -20) || (abs(u + 74 + v * 0.35) < 9 && v > -16) ? [52, 52, 62] : shade(c, 1.14 * n), 0.5);
    if (u < -150) return len(shade(c, 0.4), 0.6); if (y < -106) return len(shade([104, 114, 132], n), 0.3); if (neck(x, y, z) < 6) return len(mixc([66, 124, 104], [134, 84, 140], clamp(0.5 + 0.5 * sin(y * 0.07 + ny * 2.4 + z * 0.02) + step(-70, -30, y) * 0.6)), 0.4); // the sheen turns from green to purple
    return len(shade(mixc(c, [128, 106, 134], step(30, 90, u) * 0.6), n), 0.7);
  } };
};
const spun = (s: Shape, a: number): Shape => { const c = cos(a), n = sin(a); return { ...s, sdf: (x, y, z) => s.sdf(x * c - z * n, y, x * n + z * c), col: (x, y, z, nx, ny, nz) => s.col(x * c - z * n, y, x * n + z * c, nx * c - nz * n, ny, nx * n + nz * c) }; };

export const PROPS: PropSpec[] = [
  // ---- head
  { id: 'glasses', name: 'Round glasses', tags: 'specs nerd reading', group: 'wear', on: 'head', color: '#2f2a35', covers: ['head'], fit: specs([235, 245, 255, 0.16]) },
  { id: 'shades', name: 'Sunglasses', tags: 'cool dark glasses', group: 'wear', on: 'head', color: '#1d1a22', covers: ['head'], fit: specs([26, 24, 34, 0.93]) },
  { id: 'slim', name: 'Slim glasses', tags: 'specs oval red reading nerd', group: 'wear', on: 'head', color: '#d3202c', covers: ['head'], fit: slim },
  { id: 'partyhat', name: 'Party hat', tags: 'birthday cone', group: 'wear', on: 'head', color: '#ef5f86', covers: ['head'], fit: (cat, _s, c) => onHead(cat, {
    fur: 24, dense: 0.2, flow: (x, y, z) => [x, y + 372, z],
    sdf: (x, y, z) => min(cyl(x, y, z, -272, 96, 4, 78, 3), hypot(x, y + 374, z) - 20),
    col: (x, y, z) => (y < -354 ? [255, 214, 92, 1] : len(sin(atan2(x, z) * 2 + y * 0.075) > 0.1 ? c : CREAM, 0)) }) },
  { id: 'tophat', name: 'Top hat', tags: 'fancy gentleman', group: 'wear', on: 'head', color: '#8d2b45', covers: ['head'], fit: (cat, _s, c) => onHead(cat, {
    gloss: 0.25, shine: 18, sdf: (x, y, z) => min(cyl(x, y, z, -190, 6, 122, 122, 5), cyl(x, y, z, -272, 84, 92, 80, 8)),
    col: (_x, y) => (y > -228 && y < -198 ? c : INK) }) },
  { id: 'crown', name: 'Crown', tags: 'king queen royal gold', group: 'wear', on: 'head', color: '#f4bd3a', covers: ['head'], fit: (cat, _s, c) => onHead(cat, {
    gloss: 0.9, shine: 30, sdf: (x, y, z) => { const a = (atan2(x, z) / Math.PI) * 4 + 0.5, t = abs(a - floor(a) - 0.5) * 2; return max(abs(hypot(x, z) - 90) - 6, y + 182, -(y + 206 + (1 - t) * 66)) * 0.62; },
    col: (x, y, z) => { const a = (atan2(x, z) / Math.PI) * 4 + 0.5, t = a - floor(a) - 0.5; return hypot(t * 70, y + 206) < 10 ? [226, 60, 92] : c; } }) },
  { id: 'beanie', name: 'Beanie', tags: 'hat winter knit wool', group: 'wear', on: 'head', color: '#3f8f8b', covers: ['head'], fit: (cat, _s, c) => onHead(cat, {
    fur: 24, dense: 0.26, flow: (x, y, z) => (y < -212 ? [x, y + 240, z] : [x * 0.3, 60, z * 0.3]),
    sdf: (x, y, z) => { const d = skull(cat, x, y, z); return min(smin(max(d - 15, y + 92), smax(d - 26, abs(y + 104) - 22, 24), 8), hypot(x, y + 240, z) - 30); },
    col: (x, y, z) => (y < -216 ? len(CREAM, 1) : len(shade(c, abs(y + 104) < 22 ? 0.9 * rib(x, z, 60) : rib(x, z, 34)), 0.17)) }) },
  { id: 'headphones', name: 'Headphones', tags: 'music dj gamer', group: 'wear', on: 'head', color: '#ef5f86', covers: ['head'], fit: (cat, _s, c) => { const w = cat.headW; return onHead(cat, {
    gloss: 0.6, sdf: (x, y, z) => { const X = abs(x); return min(max(hypot(ell(x, y, 0, 0, 0, 0, 266 * w, 214, 900), (z - 40) * 0.55) - 9, y - 10), ell(X, y, z, 272 * w, 22, 34, 30, 68, 62), ell(X, y, z, 252 * w, 22, 34, 22, 76, 70)); },
    col: (x, y, z) => (y > -50 && abs(x) > 240 * w ? (ell(abs(x), y, z, 272 * w, 22, 34, 30, 68, 62) < 1.5 ? c : INK) : [236, 234, 240]) }); } },
  { id: 'daisy', name: 'Ear flower', tags: 'daisy spring cute', group: 'wear', on: 'head', color: '#ffffff', covers: ['head'], fit: (cat, _s, c) => { const X = 168 * cat.headW, Y = -122, Z = 112; return onHead(cat, {
    hide: undefined, gloss: 0.15, sdf: (x, y, z) => { let d = ell(x, y, z, X, Y, Z + 12, 17, 17, 12); for (let i = 0; i < 7; i++) { const a = i * 0.898; d = min(d, ell(x, y, z, X + cos(a) * 33, Y + sin(a) * 33, Z, 19, 19, 7)); } return d; },
    col: (x, y) => (hypot(x - X, y - Y) < 17 ? [250, 190, 50] : c) }); } },
  { id: 'lampshade', name: 'Lampshade', tags: 'lamp light hat disguise hiding', group: 'wear', on: 'head', color: '#ffcf7a', covers: ['head'], fit: (cat, _s, c) => { const w = cat.headW, tc = cos(0.17), tn = sin(0.17);
    const parts = (x: number, y: number, z: number) => { const v = y * tc + z * tn, d = z * tc - y * tn, k = clamp((v + 350) / 318), r = hypot(x / w, d) - mix(128, 308, k) - sin(atan2(x, d) * 46) * 1.6; let cord = 1e9; const n = clamp(round((y + 30) / 13), 0, 9); cord = min(hypot(x - 268 * w, y + 30 - n * 13, z - 128) - 5.5, ell(x, y, z, 268 * w, 106, 128, 13, 19, 13)); return { v, wall: max(abs(r) - 5, abs(v + 191) - 159) * 0.86, trim: min(hypot(r, v + 33) - 9, hypot(r, v + 349) - 8, hypot(x, v + 372, d) - 17, cone(x, v, d, -128, -349, 0, 128, -349, 0, 5)), cord }; };
    return onHead(cat, { hide: (x, y, z) => skull(cat, x, y - HEAD_Y, z), gloss: 0.03, box: [-355, HEAD_Y - 440, 355, HEAD_Y + 140], zr: 360, sdf: (x, y, z) => { const p = parts(x, y, z); return min(p.wall, p.trim, p.cord); },
      col: (x, y, z) => { const p = parts(x, y, z); if (p.cord < 1.5) return [214, 170, 84]; if (p.trim < 1.5) return [150, 92, 44]; const g = Math.exp(-(((p.v + 150) / 120) ** 2) - (x / (230 * w)) ** 2); return shade(mixc(c, [255, 240, 190], g * 0.8), 0.94 + g * 0.3); } }); } }, // lit from inside
  { id: 'aerial', name: 'TV aerial', tags: 'antenna signal rabbit ears radio tape', group: 'wear', on: 'head', color: '#c3c8d2', covers: ['head'], fit: (cat, _s, c) => {
    const tape = (x: number, y: number, z: number) => (z < 0 ? 999 : max(skull(cat, x, y, z) - 6, min(abs(x * 0.86 + (y + 176) * 0.5), abs(x * 0.86 - (y + 176) * 0.5)) - 18, y + 74 + sin(x * 0.7) * 2)), foil = (x: number, y: number, z: number) => hypot(x + 214, y + 398, z - 10) - 34 + noise(x * 0.07, y * 0.07, z * 0.07) * 20;
    const puck = (x: number, y: number, z: number) => cyl(x, y, z - 20, -206, 17, 44, 56, 8), rods = (x: number, y: number, z: number) => min(cone(x, y, z, -14, -214, 20, -120, -312, 14, 12, 11), cone(x, y, z, -120, -312, 14, -214, -398, 10, 8, 7), cone(x, y, z, 14, -214, 20, 116, -352, 14, 12, 10), cone(x, y, z, 116, -352, 14, 252, -322, 6, 8, 7), hypot(x - 252, y + 322, z - 6) - 16);
    return onHead(cat, { gloss: 0.8, shine: 26, sdf: (x, y, z) => min(tape(x, y, z), puck(x, y, z), rods(x, y, z), foil(x, y, z) * 0.7),
      col: (x, y, z) => (puck(x, y, z) < 1.5 ? INK : foil(x, y, z) < 2 ? shade([226, 230, 238], 0.7 + noise(x * 0.09, y * 0.09, z * 0.09) * 0.6) : tape(x, y, z) < 1.5 ? shade([150, 155, 164], 0.92 + 0.1 * sin(x * 0.9) * sin(y * 0.9)) : c) }); } },
  { id: 'mop', name: 'Mop hair', tags: 'wig fringe cleaning strings hat', group: 'wear', on: 'head', color: '#2f74d0', covers: ['head'], fit: (cat, _s, c) => { const w = cat.headW;
    // two rings of separate strings, the inner one filling the gaps. They hang straight down once past the widest part of the head.
    const string = (x: number, y: number, z: number, ring: number) => { const a = (atan2(x / w, z) / Math.PI) * 13 + ring * 0.5 + sin(y * 0.02 + x * 0.014 + ring) * 0.22, i = floor(a), n = noise(i * 1.37 + 40.5, 3.5 + ring * 9, 7.5), side = step(105, 205, abs(x) / w), across = (a - i - 0.5) * 2 * Math.PI * hypot(x, z) / 26; return { n, across, d: smax(hypot(across, skull(cat, x, min(y, 24), z) - (ring ? 4 : 20)) - mix(29, 21, step(-120, 60, y)), y - mix(66, 160, side) - n * mix(46, 80, side), 8) }; };
    const hair = (x: number, y: number, z: number) => min(string(x, y, z, 0).d, string(x, y, z, 1).d);
    const clamped = (x: number, y: number, z: number) => cyl(x, y, z, -246, 24, 70, 96, 9), stick = (x: number, y: number, z: number) => max(cone(x, y, z, 0, -230, 0, 74, -452, 0, 17), -y - 402 + noise(x * 0.16, 1, z * 0.16) * 44);
    return onHead(cat, { hide: (x, y, z) => skull(cat, x, min(y - HEAD_Y, 24), z) + 14, fur: 6, dense: 0.3, flow: (x, y, z) => (y < -150 ? [x, 30, z] : [x * 0.12, 100, z * 0.12]), box: [-345, HEAD_Y - 420, 345, HEAD_Y + 236], sdf: (x, y, z) => min(hair(x, y, z) * 0.6, clamped(x, y, z), stick(x, y, z)),
      col: (x, y, z) => { if (clamped(x, y, z) < 2) return len(c, 0); if (stick(x, y, z) < 2) return len(mixc([222, 176, 112], [178, 124, 70], noise(x * 0.2, y * 0.02, z * 0.2)), 0); const o = string(x, y, z, 0), q = string(x, y, z, 1), r = o.d < q.d ? o : q; return len(shade(mixc([255, 249, 232], [206, 198, 182], step(70, 230, y) * 0.6), (r === o ? 1.24 : 0.96) * (0.92 + r.n * 0.12) * (0.94 + 0.09 * sin(y * 0.3 + r.across * 0.34))), 0.6); } }); } },
  { id: 'receipt', name: 'Receipt from the mouth', tags: 'till paper bill money shopping tongue print', group: 'wear', on: 'head', layer: 'top', color: '#fbf9f2', covers: ['head'], fit: (cat, _s, c) => {
    const along = (x: number, y: number, z: number) => { const u = x - sin((y - 106) * 0.017) * 10, v = z - 216 - step(106, 150, y) * 22 - sin((y - 106) * 0.024) * 13; return { u, d: min(max(abs(v) - 2.5, y - 500), max(abs(hypot(y - 500, v - 27) - 27) - 2.5, 500 - y - (v > 27 ? 60 : 0))) }; };
    return onHead(cat, { hide: undefined, gloss: 0.03, box: [-270, HEAD_Y + 96, 270, HEAD_Y + 560], zr: 330, sdf: (x, y, z) => { const p = along(x, y, z); return max(p.d, abs(p.u) - 40, 106 - y) * 0.8; },
      col: (x, y, z) => { const { u } = along(x, y, z), row = floor(y / 12.5), t = y / 12.5 - row, n = noise(row * 1.7 + 0.5, 4.5, 2.5), total = row % 17 === 14; return (total ? t > 0.05 && abs(u) < 31 && abs(u - 3) > 6 : t > 0.28 && t < 0.68 && n > 0.28 && ((u > -31 && u < -14 + n * 36 && noise(u * 0.2, row * 3.1, 1) > 0.3) || (n > 0.45 && u > 16 && u < 31))) ? (total ? [48, 48, 60] : [112, 112, 128]) : c; } }); } },
  { id: 'pillow', name: 'Pillow', tags: 'sleep bed nap tired cushion', group: 'wear', on: 'head', layer: 'back', color: '#8aa9dc', covers: ['head'], fit: (cat, _s, c) => { const w = cat.headW; return onHead(cat, {
    hide: undefined, fur: 3, dense: 0.2, flow: down, box: [-430 * w, HEAD_Y - 330, 430 * w, HEAD_Y + 230], zr: 420, sdf: (x, y, z) => { const a = (abs(x) / (356 * w)) * (1 + 0.06 * (1 - ((y + 50) / 236) ** 2)), b = (abs(y + 50) / 236) * (1 + 0.08 * (1 - (x / (356 * w)) ** 2)), full = 64 * sqrt(max(0, (1 - clamp(a) ** 4) * (1 - clamp(b) ** 4))) + 5 + noise(x * 0.014, y * 0.014, 2) * 12; return max(abs(z + 66) - full, ((a ** 9 + b ** 9) ** (1 / 9) - 1) * 230) * 0.5; },
    col: (x, _y, _z, nx, ny) => { const s = max(abs(nx), abs(ny)) > 0.8 ? 6 : abs(((x / w + 900) % 58) - 29); return len(s < 4 ? c : s > 9 && s < 11 ? mixc(c, CREAM, 0.45) : [250, 247, 240], 0.3); } }); } },
  { id: 'strap', name: 'Head strap', tags: 'belt buckle leather headband', group: 'wear', on: 'head', color: '#8a4f2c', covers: ['head'], fit: (cat, _s, c) => { const X = 84 * cat.headW, tilt = (x: number, y: number) => y + 104 - x * 0.1, buckle = (x: number, y: number, z: number) => { const q = hypot(max(abs(x - X) - 16, 0), max(abs(tilt(x, y)) - 14, 0)) - 12; return max(abs(q) - 4.5, skull(cat, x, y, z) - 17, 10 - z); }; return onHead(cat, {
    gloss: 0.3, shine: 18, sdf: (x, y, z) => min(max(skull(cat, x, y, z) - 9, abs(tilt(x, y)) - 18), buckle(x, y, z)),
    col: (x, y, z) => { if (buckle(x, y, z) < 1.5) return [232, 190, 88]; const v = tilt(x, y); return x > X + 40 && hypot(((x - X) % 30) - 15, v) < 3.6 ? shade(c, 0.35) : shade(c, abs(abs(v) - 13) < 1.3 ? 1.45 : 0.9 + noise(x * 0.05, y * 0.05, z * 0.05) * 0.2); } }); } },
  { id: 'snorkel', name: 'Dive mask and snorkel', tags: 'swim water sea goggles beach', group: 'wear', on: 'head', color: '#ffc21f', covers: ['head'], fit: (cat, _s, c) => { const w = cat.headW, Z = 226;
    const pane = (x: number, y: number) => hypot(max(abs(x) - 104 * w, 0), max(abs(y - 20) - 16, 0)) - 66, rim = (x: number, y: number, z: number) => min(hypot(pane(x, y), z - Z) - 13, max(abs(pane(x, y) - 3) - 7, z - Z, 90 - z)), glass = (x: number, y: number, z: number) => max(pane(x, y), abs(z - Z) - 2);
    const tube = (x: number, y: number, z: number) => min(cone(x, y, z, 176 * w, 130, 168, 282 * w, 96, 96, 16), cone(x, y, z, 282 * w, 96, 96, 306 * w, 40, 70, 16), cone(x, y, z, 306 * w, 40, 70, 300 * w, -392, 40, 16)), bite = (x: number, y: number, z: number) => cone(x, y, z, 44, 128, 214, 176 * w, 130, 168, 17, 15), band = (x: number, y: number, z: number) => max(skull(cat, x, y, z) - 7, abs(y - 12) - 17, z - 150, 70 - z);
    return onHead(cat, { gloss: 0.7, shine: 34, sdf: (x, y, z) => min(rim(x, y, z), glass(x, y, z), tube(x, y, z), bite(x, y, z), band(x, y, z)),
      col: (x, y, z) => { if (glass(x, y, z) < 1 && pane(x, y) < -9) { const s = x * 0.8 + y; return [226, 244, 255, (s > -120 && s < -78) || (s > -62 && s < -48) ? 0.36 : 0.05]; } if (bite(x, y, z) < 1 || band(x, y, z) < 1) return [40, 42, 52, 1]; return y < -318 && x > 200 ? [240, 84, 48, 1] : len(c, 1); } }); } },
  // ---- body
  { id: 'sweater', name: 'Striped sweater', tags: 'jumper knit clothes outfit', group: 'wear', on: 'torso', color: '#d9524e', covers: ['torso', 'armL', 'armR'], fit: (cat, s, c) => knitTop(cat, s, (_x, y) => (sin(y * 0.105) > 0 ? c : CREAM), 19) },
  { id: 'hoodie', name: 'Hoodie', tags: 'sweatshirt clothes outfit', group: 'wear', on: 'torso', color: '#7d86d6', covers: ['torso', 'armL', 'armR'], fit: (cat, s, c) => knitTop(cat, s, (x, y, z) => {
    if (s !== 'torso' || z < 0) return c;
    if (abs(abs(x) - 24) < 4.5 && y > -78 && y < -14 + (x > 0 ? 9 : 0)) return CREAM;
    const p = max(abs(x) - 84 + max(0, 44 - y) * 0.8, abs(y - 56) - 36); return abs(p) < 3 ? shade(c, 0.68) : c;
  }, 31) },
  { id: 'shorts', name: 'Shorts', tags: 'trousers pants clothes outfit', group: 'wear', on: 'torso', color: '#1b1a1f', covers: ['torso'], fit: (cat, _s, c) => { const b = cat.belly; return onTorso(cat, {
    fur: 4, dense: 0.3, flow: down, box: [-290 * b, 60, 290 * b, 290], sdf: (x, y, z) => { const X = abs(x); return min(max(torsoSdf(cat, x, y, z) - 9, 108 - y), smax(ell(X, y, z, 94 * b, 176, 44, 84, 74, 96), y - 226, 10)); },
    col: (x, y, z) => len(shade(c, abs(y - 220) < 5 || abs(y - 116) < 9 ? 1.5 : wool(x, y, z)), 0.7) }); } },
  { id: 'belly', name: 'Round belly', tags: 'fat bare tummy chubby big', group: 'wear', on: 'torso', color: '#f8ebe4', covers: ['torso'], fit: (cat, _s, c) => { const b = cat.belly, N = 84, body = (x: number, y: number, z: number) => smin(smax(torsoSdf(cat, x, y, z) - 7, y - 150, 30), ell(x, y, z, 0, 62, 92, 192 * b, 140, 214 * b), 60); let Z = 380; while (Z > 0 && body(0, N, Z) > 0.5) Z -= body(0, N, Z); return onTorso(cat, {
    gloss: 0.06, shine: 6, zr: 390, box: [-370 * b, -225, 370 * b, 250], sdf: (x, y, z) => smax(body(x, y, z), -ell(x, y, z, 0, N, Z, 9, 13, 15), 9),
    col: (x, y, z, _nx, ny) => { const blush = clamp(ny * 0.16 + noise(x * 0.02, y * 0.02, z * 0.02) * 0.16) + (hypot(x, (y - N) * 0.8, z - Z) < 17 ? 0.5 : 0); return len(mixc(c, [214, 150, 132], clamp(blush)), 1); } }); } },
  { id: 'scarf', name: 'Scarf', tags: 'winter wool clothes', group: 'wear', on: 'torso', layer: 'neck', color: '#e0a02f', covers: ['torso'], fit: (cat, _s, c) => onTorso(cat, {
    fur: 7, dense: 0.28, flow: down, sdf: (x, y, z) => { const d = torsoSdf(cat, x, y, z); return smin(smax(d - 34, abs(y + 80 - x * 0.05) - 28, 36), z < 0 ? 999 : max(smax(d - 24, abs(x - 62) - 32, 18), y - 78, -y - 90), 12); },
    col: (x, y, z) => len(shade(y > 58 ? CREAM : sin((y > -54 ? y : x * 0.8) * 0.13) > 0.55 ? CREAM : c, wool(x, y, z)), y > 62 ? 1.4 : 0.9) }) },
  { id: 'bowtie', name: 'Bow tie', tags: 'fancy formal clothes', group: 'wear', on: 'torso', layer: 'neck', color: '#d33f5c', covers: ['torso'], fit: (cat, _s, c) => { const Y = -70, Z = chestZ(cat, Y) + 12; return onTorso(cat, {
    hide: (x, y, z) => torsoSdf(cat, x, y, z), gloss: 0.3, shine: 16, sdf: (x, y, z) => min(cone(abs(x), y, (z - Z) / 0.5, 12, Y, 0, 56, Y, 0, 9, 32) * 0.55, ell(x, y, z, 0, Y, Z + 6, 16, 17, 14)),
    col: (x, y) => (abs(x) > 17 && hypot(((x + 200) % 22) - 11, ((y + 200) % 22) - 11) < 4 ? CREAM : c) }); } },
  { id: 'tie', name: 'Necktie', tags: 'office work formal clothes', group: 'wear', on: 'torso', layer: 'neck', color: '#3b5fae', covers: ['torso'], fit: (cat, _s, c) => { const Z = chestZ(cat, -76) + 6; return onTorso(cat, {
    gloss: 0.2, shine: 14, sdf: (x, y, z) => min(ell(x, y, z, 0, -76, Z, 20, 16, 14), z < 0 ? 999 : max(torsoSdf(cat, x, y, z) - 9, abs(x) - mix(11, 30, clamp((y + 70) / 120)), abs(x) + y - 88, -y - 74) * 0.9),
    col: (x, y) => (sin((x + y) * 0.2) > 0.62 && y > -62 ? CREAM : c) }); } },
  { id: 'apron', name: 'Apron', tags: 'cooking chef kitchen clothes', group: 'wear', on: 'torso', color: '#5aa27a', covers: ['torso'], fit: (cat, _s, c) => onTorso(cat, {
    gloss: 0.05, sdf: (x, y, z) => { const d = torsoSdf(cat, x, y, z) - 21; return z < -10 ? 999 : max(d, abs(x) - (y < 6 ? 74 : 74 + min(56, (y - 6) * 3)), y - 158, -y - 74); },
    col: (x, y) => { const p = max(abs(x) - 54, abs(y - 62) - 34); if (abs(p) < 2.5) return CREAM; return (floor((x + 500) / 17) + floor((y + 500) / 17)) % 2 ? mixc(c, CREAM, 0.2) : c; } }) },
  { id: 'cape', name: 'Cape', tags: 'hero super clothes', group: 'wear', on: 'torso', color: '#c93348', covers: ['torso'], fit: (cat, _s, c) => { const b = cat.belly; return onTorso(cat, {
    hide: (x, y, z) => torsoSdf(cat, x, y, z) - 6, gloss: 0.12, shine: 10,
    sdf: (x, y, z) => { const t = clamp((y + 110) / 330), a = atan2(x, -z - 10); return max(abs(hypot(x, (z + 10) * 1.05) - mix(118, 246, t ** 0.8) * b - sin(a * 11) * 9 * t) - 5, z + 14 - t * 20, y - 214, -y - 112) * 0.72; },
    col: () => c }); } },
  { id: 'blanket', name: 'Blanket wrap', tags: 'cozy burrito sleep warm', group: 'wear', on: 'torso', layer: 'neck', color: '#8fb4e3', covers: ['torso'], fit: (cat, _s, c) => { const b = cat.belly; return onTorso(cat, {
    fur: 8, dense: 0.3, flow: down, box: [-290 * b, -200, 290 * b, 300], zr: 300,
    sdf: (x, y, z) => { const fold = x * 0.75 + (y - 40) + 40; return max(ell(x, y, z, 0, 74, 18, 232 * b, 212, 205) - (z > 0 ? step(-8, 8, fold) * 13 : 0) - sin(x * 0.045 + y * 0.03) * 3, -y - 98 - abs(x) * 0.12) * 0.85; },
    col: (x, y, z) => { const u = ((x + y * 0.4 + 900) % 74) - 37, v = ((y - x * 0.4 + 900) % 74) - 37; return len(shade(hypot(u, v) < 13 ? CREAM : c, wool(x, y, z)), 0.9); } }); } },
  // ---- hold
  { id: 'mug', name: 'Mug', tags: 'coffee tea drink cup', group: 'hold', on: 'armR', at: [-26, 116], color: '#f3f0ea', yaw: 0.35, shape: (c) => look(0.36, {
    box: [-75, -90, 95, 90], zr: 120, gloss: 0.8, shine: 50,
    sdf: (x, y, z) => { const wall = max(cyl(x, y, z, 0, 54, 50, 46, 7), -cyl(x, y, z, -14, 54, 43, 40, 3)); return min(wall, cyl(x, y, z, 6, 40, 44), max(hypot(hypot(x - 52, (y - 2) * 0.86) - 25, z) - 8, 47 - hypot(x, z))); },
    col: (x, y, z) => (hypot(x, z) < 43 && y < -20 ? [104, 62, 38] : z > 0 && paw(x + 2, y - 4) < 0 ? [239, 120, 146] : c) }) },
  { id: 'phone', name: 'Phone', tags: 'selfie scrolling mobile', group: 'hold', on: 'armR', at: [-14, 104], color: '#2f3342', yaw: -0.3, shape: (c) => ({
    box: [-70, -125, 70, 65], zr: 80, gloss: 0.7, shine: 30, sdf: (x, y, z) => min(box(x, y, z, 0, -30, 0, 46, 88, 7, 6), box(x, y, z, -22, -90, 8, 17, 19, 4, 4)),
    col: (x, y, z) => (z > 9 ? (min(hypot(x + 29, y + 98), hypot(x + 15, y + 82)) < 7 ? [16, 16, 24] : shade(c, 1.2)) : paw(x, y + 24) < 0 ? shade(c, 1.7) : c) }) },
  { id: 'laptop', name: 'Laptop', tags: 'computer work office typing', group: 'hold', on: 'torso', layer: 'top', at: [0, 196], color: '#c4c8d2', shape: (c) => look(0.22, {
    box: [-185, -205, 185, 45], zr: 200, gloss: 0.35, shine: 22, sdf: (x, y, z) => min(box(x, y * 0.97 - z * 0.24, z * 0.97 + y * 0.24, 0, -98, 0, 164, 98, 6, 6), box(x, y, z, 0, 8, -78, 164, 7, 90, 6)),
    col: (x, y) => (paw(x / 1.5, (y + 98) / 1.5) < 0 ? [255, 255, 255] : c) }) },
  { id: 'sign', name: 'Little sign', tags: 'protest board text message', group: 'hold', on: 'armR', at: [0, 130], color: '#fffaf0', label: [0, -152, 236, 130], shape: (c) => ({
    box: [-150, -250, 150, 90], zr: 60, gloss: 0.08, sdf: (x, y, z) => min(box(x, y, z, 0, -152, 8, 138, 84, 7, 5), cone(x, y, z, 0, -90, -4, 0, 72, -4, 9)),
    col: (x, y, z) => (z > 1 && y < -66 ? (max(abs(x) - 128, abs(y + 152) - 74) > 0 ? [214, 170, 118] : c) : mixc([206, 158, 106], [178, 128, 80], noise(x * 0.3, y * 0.03, 1))) }) },
  { id: 'pizza', name: 'Pizza slice', tags: 'food eat snack', group: 'hold', on: 'armR', at: [-22, 116], yaw: 0.2, shape: () => ({
    box: [-88, -105, 88, 100], zr: 70, gloss: 0.35, shine: 18, sdf: (x, y, z) => smin(max(abs(x) * 0.93 + (y - 84) * 0.36, -y - 62, abs(z) - 9), cone(x, y, z, -62, -66, 0, 62, -66, 0, 17), 8),
    col: (x, y, z) => { if (y < -52 + sin(x * 0.2) * 4 || z < 0) return mixc([226, 160, 82], [190, 116, 52], noise(x * 0.06, y * 0.06, z * 0.06)); for (const [a, b] of [[-24, -26], [22, -12], [-2, 28]]) if (hypot(x - a, y - b) < 15) return hypot(x - a, y - b) > 12 ? [160, 36, 30] : [206, 62, 48]; return mixc([255, 206, 92], [255, 178, 62], noise(x * 0.07, y * 0.07, 4)); } }) },
  { id: 'donut', name: 'Donut', tags: 'food eat snack sweet', group: 'hold', on: 'armR', at: [-20, 122], color: '#f58fb4', yaw: 0.3, shape: (c) => ({
    box: [-90, -90, 90, 90], zr: 60, gloss: 0.7, shine: 34, sdf: (x, y, z) => hypot(hypot(x, y) - 46, z * 0.95) - 29,
    col: (x, y, z) => { const a = atan2(y, x), r = hypot(x, y); if (z < 4 + sin(a * 7) * 5) return [226, 164, 92]; const u = floor(a * 4), v = floor(r / 17), h = noise(u * 1.7 + 0.5, v * 2.3 + 0.5, 5.5), t = h * 9, p = (a - (u + 0.5) / 4) * r, q = r - (v + 0.5) * 17; if (hypot(max(abs(p * cos(t) + q * sin(t)) - 4.5, 0), q * cos(t) - p * sin(t)) < 2.4 && z > 14 && h > 0.3) return ([[255, 255, 255], [255, 214, 80], [110, 190, 240], [140, 214, 140]] as Colour[])[floor(h * 40) % 4]; return c; } }) },
  { id: 'burger', name: 'Burger', tags: 'food eat lunch', group: 'hold', on: 'armR', at: [-34, 122], yaw: 0.2, shape: () => look(0.16, {
    box: [-92, -76, 92, 70], zr: 100, gloss: 0.4, shine: 18, sdf: (x, y, z) => { const a = atan2(x, z); return min(max(ell(x, y, z, 0, -10, 0, 74, 52, 74), y + 12), cyl(x, y, z, 12, 10, 73, 73, 8), cyl(x, y, z, 40, 13, 70, 62, 10), cyl(x, y + sin(a * 9) * 4, z, -6, 4, 82, 82, 3) * 0.8, max(cyl(x, y, z, 1, 3, 78, 78, 2), hypot(x, z) - 84)); },
    col: (x, y, z) => { if (y < -13) { const h = noise(x * 0.16, y * 0.16, z * 0.16); return y < -28 && h > 0.76 ? [255, 238, 200] : [224, 146, 66]; } if (y < -1) return [126, 188, 74]; if (y < 4) return [255, 196, 60]; return y < 24 ? mixc([112, 62, 40], [80, 42, 28], noise(x * 0.1, y * 0.1, z * 0.1)) : [232, 164, 88]; } }) },
  { id: 'fish', name: 'Fish', tags: 'food eat snack', group: 'hold', on: 'armR', at: [-30, 126], color: '#7fb2d8', yaw: 0.15, shape: (c) => ({
    box: [-130, -70, 130, 70], zr: 50, gloss: 0.8, shine: 26, sdf: (x, y, z) => min(smin(ell(x, y, z, 18, 0, 0, 88, 42, 26), cone(x, abs(y), z / 0.4, -72, 0, 0, -108, 28, 0, 9, 14) * 0.45, 18), ell(x, y, z, 6, -40, 0, 34, 16, 6)),
    col: (x, y) => { const e = hypot(x - 74, y + 8); if (e < 6) return [20, 20, 28]; if (e < 11) return [255, 255, 255]; if (abs(hypot(x - 72, y) - 30) < 2 && x < 56) return shade(c, 0.7); const sc = x < 40 && x > -56 ? 0.92 + 0.12 * step(0.3, 0.9, abs(sin(x * 0.17 + (floor((y + 80) / 12) % 2) * 1.57))) : 1; return shade(mixc(c, CREAM, step(2, 26, y)), sc); } }) },
  { id: 'heart', name: 'Heart', tags: 'love valentine', group: 'hold', on: 'armR', at: [-30, 116], color: '#ee4466', yaw: 0.2, shape: (c) => ({
    box: [-95, -80, 95, 85], zr: 60, gloss: 0.9, shine: 30, sdf: (x, y, z) => { const X = abs(x) - 24, Y = y + 4; return smin(ell(X * 0.77 + Y * 0.64, Y * 0.77 - X * 0.64, z, 0, 0, 0, 40, 64, 34), ell(-(abs(x) + 24) * 0.77 + Y * 0.64, Y * 0.77 + (abs(x) + 24) * 0.64, z, 0, 0, 0, 40, 64, 34), 10); }, col: () => c }) },
  { id: 'flower', name: 'Flower', tags: 'gift love spring tulip', group: 'hold', on: 'armR', at: [-4, 124], color: '#f27f5e', yaw: 0.2, shape: (c) => ({
    box: [-80, -190, 80, 80], zr: 70, gloss: 0.3, shine: 16, sdf: (x, y, z) => { let d = min(cone(x, y, z, 0, -90, 0, 4, 66, 0, 6), cone(x, y, z / 0.4, 3, 20, 0, 40, -34, 0, 5, 13) * 0.45); for (const [a, k] of [[-0.42, 0], [0.42, 0], [0, 18]]) { const X = x * cos(a) - (y + 90) * sin(a), Y = x * sin(a) + (y + 90) * cos(a); d = min(d, ell(X, Y, z, 0, -40, k, 25, 50, 18)); } return d; },
    col: (x, y, z) => (y > -86 && !(z > 16 && y < -80) ? [92, 158, 84] : shade(mixc(c, [255, 224, 140], step(-90, -170, y) * 0.35), 1 - 0.1 * abs(sin(x * 0.2)))) }) },
  // ---- scene
  { id: 'baguette', name: 'Baguette', tags: 'food bread loaf long', group: 'scene', color: '#d9923f', shape: (c) => { const cut = (x: number, y: number) => step(0.45, 0.8, sin((x + y * 1.5) * 0.047)) * step(46, 20, abs(y + 6)); return look(0.12, {
    box: [-290, -90, 290, 90], zr: 110, gloss: 0.1, shine: 10, sdf: (x, y, z) => (cone(x, y, z, -205, 0, 0, 205, 0, 0, 66) + (x / 205) ** 4 * 12 - (z > 0 ? cut(x, y) * 7 : 0)) * 0.8,
    col: (x, y, z) => mixc(shade(c, 0.78 + noise(x * 0.05, y * 0.05, z * 0.05) * 0.4 - clamp((y - 10) / 160)), [252, 226, 168], z > 0 ? cut(x, y) * 0.92 : 0) }); } },
  { id: 'burrito', name: 'Burrito', tags: 'food wrap foil lunch', group: 'scene', color: '#e3bd86', yaw: 0.3, shape: (c) => { const torn = (x: number, z: number) => -34 + sin(atan2(x, z) * 9) * 9 + noise(x * 0.09, z * 0.09, 3) * 22, foil = (x: number, y: number, z: number) => cyl(x, y, z, 60, 150, 104, 84, 40) - noise(x * 0.05, y * 0.045, z * 0.05) * 11; return look(0.24, {
    box: [-150, -170, 150, 250], zr: 170, gloss: 0.22, shine: 14, sdf: (x, y, z) => min(max(foil(x, y, z), torn(x, z) - y), max(abs(cyl(x, y, z, 30, 160, 90, 66, 6) + 5) - 5, -y - 118), cyl(x, y, z, -78, 30, 68, 68, 16) - noise(x * 0.08, y * 0.08, z * 0.08) * 14) * 0.7,
    col: (x, y, z) => { if (y > torn(x, z) && foil(x, y, z) < 2) return shade([206, 210, 217], 0.8 + noise(x * 0.06, y * 0.05, z * 0.06) * 0.42); if (hypot(x, z) > 80) return shade(c, noise(x * 0.06, y * 0.06, z * 0.06) > 0.66 ? 0.72 : 1); const n = noise(x * 0.07, y * 0.07, z * 0.07 + 9); return n > 0.6 ? [96, 150, 62] : n > 0.42 ? [120, 62, 40] : n > 0.3 ? [214, 72, 52] : [240, 222, 186]; } }); } },
  { id: 'butter', name: 'Butter', tags: 'food dairy yellow dish', group: 'scene', color: '#f7d24a', yaw: 0.5, shape: (c) => look(0.38, {
    box: [-190, -80, 190, 90], zr: 200, gloss: 0.3, shine: 20, sdf: (x, y, z) => min(box(x, y, z, 12, -4, 0, 96, 36, 42, 7), box(x, y, z, -108, 24, 0, 9, 34, 40, 5), smax(ell(x, y, z, 0, 34, 0, 172, 26, 96), 34 - y, 8)),
    col: (x, y, z) => (y > 31 ? [240, 241, 246] : shade(c, 0.94 + noise(x * 0.04, y * 0.04, z * 0.04) * 0.12)) }) },
  { id: 'printer', name: 'Printer', tags: 'office work paper machine', group: 'scene', color: '#5d6470', shape: (c) => look(0.3, {
    box: [-250, -230, 250, 190], zr: 260, gloss: 0.35, shine: 24, sdf: (x, y, z) => min(smax(box(x, y, z, 0, 0, -10, 178, 82, 110, 24), -box(x, y, z, 0, 40, 96, 138, 24, 60, 8), 6), box(abs(x), y, z, 194, 4, -10, 34, 92, 116, 22), box(x, y + (z + 70) * -0.35, z, 0, -120, -70, 118, 96, 4, 3), box(x, y, z, 0, 66, 96, 126, 7, 76, 5)),
    col: (x, y, z) => (hypot(x - 194, y + 34) < 9 && z > 60 ? [90, 200, 255] : abs(x) > 160 ? [172, 180, 192] : y < -84 && z < -40 ? [238, 236, 230] : y > 14 && z > 30 ? shade(c, 0.5) : c) }) },
  { id: 'bench', name: 'Park bench', tags: 'seat outside garden wood furniture', group: 'scene', color: '#6f5140', shape: (c) => {
    const lean = -0.17, bc = cos(lean), bn = sin(lean), slats = (x: number, y: number, z: number) => {
      const v = (y - 10) * bc - (z + 78) * bn, w = (y - 10) * bn + (z + 78) * bc; const near = (n: number) => clamp(round(n), 0, 3); return min(box(x, v, w, 0, -62 - near((v + 62) / -53) * 53, 8, 432, 21, 9, 5), box(x, y, z, 0, 10, -44 + near((z + 44) / 47) * 47, 432, 9, 20, 5)); }; // only the closest slat can matter
    const bars = [[24, -84, -120, -110, -226, -130, -240, -146], [24, -84, 24, 116], [24, 112, 100, 92, 170, 100, 232, 134], [24, -84, 100, -66, 170, -84, 232, -128], [150, 96, 96, 60, 82, 10, 96, -42, 150, -78], [-104, -108, -118, -40, -116, 60, -98, 108, -66, 122, -42, 104, -48, 82], [-70, 122, -20, 104, 24, 114]].flatMap((p) => p.slice(3).flatMap((_, i) => (i % 2 ? [] : [p.slice(i, i + 4)])));
    const iron = (x: number, y: number, z: number) => { const X = abs(x) - 418; if (abs(X) > 60) return abs(X) - 24; let d = 1e9; for (const [ay, az, by, bz] of bars) { const vy = by - ay, vz = bz - az, h = clamp(((y - ay) * vy + (z - az) * vz) / (vy * vy + vz * vz)), p = y - ay - vy * h, q = z - az - vz * h; d = min(d, p * p + q * q); } return sqrt(d + X * X * 0.64) - 12; };
    return look(0.36, spun({ box: [-480, -375, 480, 306], zr: 620, gloss: 0.12, shine: 14, sdf: (x, y, z) => min(slats(x, y, z), iron(x, y, z)) * 0.92,
      col: (x, y, z) => { if (iron(x, y, z) < slats(x, y, z)) return shade([44, 58, 54], 0.85 + noise(x * 0.05, y * 0.05, z * 0.05) * 0.3); const n = noise(x * 0.008, y * 0.16 + floor(y / 53) * 7, z * 0.12 + floor(z / 47) * 5); return shade(c, 0.72 + n * 0.6); } }, 0.52)); } },
  { id: 'pigeon', name: 'Pigeon', tags: 'bird dove park street', group: 'scene', color: '#9da1ae', yaw: 0.35, shape: pigeon },
  { id: 'pigeon2', name: 'Pigeon, turned', tags: 'bird dove park street', group: 'scene', color: '#8d91a0', shape: (c) => spun(pigeon(c), -0.75) },
  { id: 'hand', name: 'Hand', tags: 'fist palm fingers poke point', group: 'scene', color: '#f6b91f', shape: (c) => ({
    box: [-125, -95, 125, 165], zr: 110, gloss: 0.18, shine: 12, sdf: (x, y, z) => { let d = smin(box(x, y, z, 0, 72, 0, 88, 62, 36, 34), ell(x, y, z, 4, 112, 0, 66, 46, 34), 20); [-64, -24, 16].forEach((X, i) => { d = smin(d, min(cone(x, y, z, X, 50, 4, X, -34 - i * 8, 6, 22), cone(x, y, z, X, -34 - i * 8, 6, X, -4 - i * 6, 30, 21)), 5); }); return smin(d, cone(x, y, z, 74, 78, 26, -34, 52, 48, 24, 19), 6); }, col: () => c }) },
  { id: 'finger', name: 'Finger', tags: 'hand poke point boop', group: 'scene', color: '#f6b91f', shape: (c) => ({
    box: [-40, -215, 40, 60], zr: 60, gloss: 0.18, shine: 12, sdf: (x, y, z) => smin(cone(x, y, z, 0, 28, 0, 0, -84, 0, 25, 23), cone(x, y, z, 0, -88, 0, 0, -176, 0, 23, 21), 4), col: () => c }) },
  { id: 'desk', name: 'Desk', tags: 'table office work furniture', group: 'scene', color: '#c98f5a', shape: (c) => look(0.2, {
    box: [-520, -60, 520, 270], zr: 200, gloss: 0.12, shine: 12, sdf: (x, y, z) => min(box(x, y, z, 0, 0, 0, 500, 16, 110, 6), box(x, y, z, 0, 125, 10, 470, 112, 80, 5)),
    col: (x, y, z) => { const n = noise(x * 0.006, y * 0.09, z * 0.09), l = shade(c, 0.86 + 0.24 * n); if (y < 17) return shade(l, 1.08); const X = abs(abs(x) - 235); return abs(max(X - 205, abs(y - 122) - 74)) < 3 ? shade(l, 0.7) : hypot(X, (y - 70) * 1.6) < 17 ? [240, 214, 150] : l; } }) },
  { id: 'cushion', name: 'Cushion', tags: 'pillow bed sleep nap', group: 'scene', color: '#b99be0', shape: (c) => ({
    box: [-400, -90, 400, 100], zr: 260, fur: 7, dense: 0.2, flow: down, sdf: (x, y, z) => { const a = x / 380, d = z / 230, p = sqrt(sqrt(a ** 4 + (y / 78) ** 4 + d ** 4)); return (p - 1) * 70 * 0.8; },
    col: (_x, y) => len(abs(y) < 5 ? CREAM : c, 0.9) }) },
];
export const propById: Record<string, PropSpec> = Object.fromEntries(PROPS.map((p) => [p.id, p]));
