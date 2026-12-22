// The five original cats: coat, proportions, body-part sculptures and faces.
import { type Colour, type Ctx, type Shape, type Vec, clamp, cone, ell, hypot, mix, mixc, noise, rng, smin, step } from './sdf.ts';
const { min, max, abs, sin, cos, sqrt, PI } = Math;

export const SLOTS = ['head', 'torso', 'armL', 'armR', 'footL', 'footR', 'tail'] as const;
/** Separate layers riding on the head of a photoreal cat. The sculpted cats have these built into the head. */
export const HEAD_SLOTS = ['earL', 'earR', 'eyeL', 'eyeR', 'mouth', 'nose'] as const;
export type BodySlot = (typeof SLOTS)[number];
export type Slot = BodySlot | (typeof HEAD_SLOTS)[number];
export const onHead = (s: Slot) => (HEAD_SLOTS as readonly Slot[]).includes(s);
/** Camera turn per view. Left/right are the viewer's. */
export const VIEWS = { front: 0, 'front-left': -0.66, 'front-right': 0.66, left: -1.36, right: 1.36, rear: PI };
export type View = keyof typeof VIEWS;

type Area = 'head' | 'torso' | 'arm' | 'foot' | 'tail';
export interface CatSpec {
  id: string; name: string; note: string;
  headW: number; cheeks: number; belly: number; ear: number; fur: number;
  eye: [string, string, string]; nose: string; whisk: string;
  /** coat colour at a point local to the body part; s is the side, -1 left / 1 right */
  coat: (p: Area, x: number, y: number, z: number, s: number) => Colour;
}

const stripe = (v: number, w = 0.25) => step(w, w + 0.35, sin(v));

export const CATS: CatSpec[] = [
  { id: 'mochi', name: 'Mochi', note: 'calico', headW: 1, cheeks: 1, belly: 1, ear: 1, fur: 1.05, eye: ['#cfe07a', '#6f9a3a', '#34501c'], nose: '#ef9aa0', whisk: '#a69c98',
    coat(p, x, y, z, s) {
      const white: Colour = [253, 249, 244], org: Colour = [236, 160, 86], dark: Colour = [74, 64, 64], n = noise(x * 0.012 + 3, y * 0.012, z * 0.012 + 5) - 0.5;
      if (p === 'head') { const l = step(0, 0.16, (-x - 62) / 260 + (-y - 10) / 330 + n * 0.32), r = step(0, 0.16, (x - 66) / 260 + (-y - 30) / 330 + n * 0.3); return mixc(mixc(white, org, l), dark, r); }
      if (p === 'torso') return mixc(white, x > 0 ? org : dark, step(0.5, 0.6, noise(x * 0.009 + 1, y * 0.009 + 4, z * 0.009) + (z < 0 ? 0.12 : -0.18)));
      if (p === 'tail') return mixc(org, dark, step(-0.1, 0.1, sin(y * 0.022 + 1)));
      if (p === 'arm') return mixc(s < 0 ? org : white, white, step(40, 70, y));
      return white;
    } },
  { id: 'biscuit', name: 'Biscuit', note: 'orange tabby', headW: 1.03, cheeks: 1.05, belly: 1.06, ear: 0.95, fur: 1, eye: ['#f4d873', '#c98f26', '#6a430c'], nose: '#e08a80', whisk: '#a8998c',
    coat(p, x, y, z) {
      const base: Colour = [240, 170, 92], dk: Colour = [196, 104, 38], cream: Colour = [255, 240, 218], n = noise(x * 0.02, y * 0.02, z * 0.02) - 0.5;
      if (p === 'head') {
        const top = stripe(abs(x) * 0.085 + 1.6 + n * 1.2) * step(-70, -110, y) * step(150, 90, abs(x)) * step(-120, 0, z + 60);
        const side = stripe(y * 0.075 + abs(x) * 0.012 + n * 1.6, 0.35) * step(150, 200, abs(x)) * step(-120, -60, y);
        const back = z < -40 ? stripe(x * 0.06 + n * 2) * 0.8 : 0;
        return mixc(mixc(base, dk, max(top, side, back) * 0.85), cream, max(step(95, 60, hypot(x * 0.95, (y - 98) * 1.05)) * step(0, 60, z), step(30, 16, hypot(abs(x) - 92, (y + 66) * 1.6)) * 0.6 * step(0, 60, z)));
      }
      if (p === 'torso') return mixc(mixc(base, dk, stripe(y * 0.06 + n * 2.6, 0.2) * 0.85), cream, step(118, 74, hypot(x, (y - 10) * 0.6)) * step(20, 80, z));
      if (p === 'tail') return mixc(base, dk, stripe(y * 0.075 + n));
      if (p === 'arm') return mixc(mixc(base, dk, stripe(y * 0.085 + n, 0.3) * 0.8), cream, step(105, 125, y));
      return mixc(base, cream, 0.6);
    } },
  { id: 'inky', name: 'Inky', note: 'tuxedo', headW: 0.97, cheeks: 0.94, belly: 0.96, ear: 1.12, fur: 0.92, eye: ['#e8f29a', '#a7bd3c', '#4d5f14'], nose: '#5c4a4c', whisk: '#bdb9c0',
    coat(p, x, y, z) {
      const blk: Colour = [66, 62, 72], wht: Colour = [250, 248, 246], n = (noise(x * 0.03, y * 0.03, z * 0.03) - 0.5) * 20;
      if (p === 'head') { const blaze = step(26, 12, abs(x) + (60 - y) * 0.09 + n * 0.3) * step(-40, 0, y), muz = step(98, 78, hypot(x * 0.9, (y - 112) * 1.15) + n * 0.4); return mixc(blk, wht, max(blaze, muz) * step(20, 90, z)); }
      if (p === 'torso') return mixc(blk, wht, step(112, 86, hypot(x, (y + 20) * 0.52) + n) * step(10, 70, z));
      if (p === 'arm') return mixc(blk, wht, step(88, 104, y + n * 0.5));
      return p === 'foot' ? wht : blk;
    } },
  { id: 'tofu', name: 'Tofu', note: 'siamese', headW: 0.95, cheeks: 0.9, belly: 0.94, ear: 1.2, fur: 0.95, eye: ['#c4ecff', '#4fa3dc', '#1e4f86'], nose: '#6a4a44', whisk: '#a69a92',
    coat(p, x, y, z) {
      const crm: Colour = [248, 234, 214], pt: Colour = [98, 70, 60], n = (noise(x * 0.025, y * 0.025, z * 0.025) - 0.5) * 30;
      if (p === 'head') return mixc(crm, pt, max(step(170, 70, hypot(x * 0.92, y - 52) + n) * step(0, 90, z) * 0.95, step(-150, -205, y)));
      if (p === 'torso') return mixc(crm, [206, 176, 148], step(40, -120, z + n) * 0.7);
      if (p === 'arm') return mixc(crm, pt, step(40, 130, y + n) * 0.92);
      return pt;
    } },
  { id: 'pebble', name: 'Pebble', note: 'grey chonk', headW: 1.07, cheeks: 1.16, belly: 1.14, ear: 0.82, fur: 0.85, eye: ['#ffc765', '#d97a1e', '#73350a'], nose: '#7d7480', whisk: '#a9a7b0',
    coat(p, x, y, z) {
      const c = mixc([166, 172, 186], [138, 144, 160], step(0.3, 0.7, noise(x * 0.015, y * 0.015, z * 0.015)));
      return p === 'head' ? mixc(c, [196, 200, 210], step(90, 60, hypot(x, y - 104)) * 0.6 * step(0, 60, z)) : c;
    } },
];
export const catById: Record<string, CatSpec> = Object.fromEntries(CATS.map((c) => [c.id, c]));

// Every part is centred on its joint. The skull sits this far above the neck joint.
export const HEAD_Y = -168;
const PINK: Colour = [238, 170, 168];

const EAR_TURN = 0.5, ec = cos(EAR_TURN), es = sin(EAR_TURN);
/** ears open forwards and outwards, so they stay ears in profile */
const earAt = (cat: CatSpec, x: number, y: number, z: number, hollow: boolean) => {
  const w = cat.headW, e = cat.ear, X = abs(x) - 140 * w, Z = z + 8, u = X * ec - Z * es, d = X * es + Z * ec;
  return hollow
    ? cone(u, y, (d - 34) / 0.5, 4, -132, 0, 58 * e, -128 - 124 * e, 0, 64 * e, 5) * 0.55
    : cone(u, y, d / 0.5, 0, -116, 0, 66 * e, -128 - 152 * e, 0, 88 * e, 9) * 0.55;
};
/** head without ears, centred on the skull */
export const skull = (cat: CatSpec, x: number, y: number, z: number) => {
  const w = cat.headW, ck = cat.cheeks, X = abs(x);
  let d = ell(x, y, z, 0, 0, 0, 248 * w, 200, 200);
  d = smin(d, ell(X, y, z, 132 * w, 62, 46, 124 * ck * w, 104 * ck, 122), 60);
  d = smin(d, ell(X, y, z, 33, 92, 178, 47, 36, 42), 22);
  return smin(d, ell(x, y, z, 0, 124, 164, 40, 26, 36), 16);
};
export const torsoSdf = (cat: CatSpec, x: number, y: number, z: number) => {
  const b = cat.belly, X = abs(x);
  let d = ell(x, y, z, 0, -30, 0, 150 * b, 150, 128 * b);
  d = smin(d, ell(x, y, z, 0, 62, 20, 186 * b, 138, 158 * b), 90);
  return smin(d, ell(X, y, z, 116 * b, 122, 34, 82, 80, 92), 46);
};
export const armSdf = (s: number, x: number, y: number, z: number) => {
  let d = cone(x, y, z, 0, 0, 0, s * 4, 118, 18, 47, 41); d = smin(d, ell(x, y, z, s * 5, 138, 26, 50, 42, 48), 24);
  for (const t of [-26, 0, 26]) d = smin(d, ell(x, y, z, s * 5 + t, 162 - abs(t) * 0.18, 46, 15.5, 19, 24), 7);
  return d;
};

export function partShape(cat: CatSpec, slot: Slot): Shape {
  const s = slot.endsWith('L') ? -1 : 1, fuzz = (c: Colour, len: number): Colour => [c[0], c[1], c[2], len];
  if (slot === 'head') return {
    sdf: (x, y, z) => { y -= HEAD_Y; return smin(skull(cat, x, y, z), max(earAt(cat, x, y, z, false), -earAt(cat, x, y, z, true)), 26); },
    box: [-335, HEAD_Y - 336, 335, HEAD_Y + 236], zr: 340, fur: 17 * cat.fur, dense: 0.24,
    col(x, y, z) {
      y -= HEAD_Y;
      const c = cat.coat('head', x, y, z, 0);
      if (y < -110) { const h = earAt(cat, x, y, z, true); if (h < 7) return fuzz(mixc(PINK, c, 0.12), h < 3 ? 0.14 : 0.6); }
      return fuzz(c, z > 60 ? mix(0.3, 1, step(60, 240, hypot(x, y - 60))) : y < -170 ? 0.6 : 1);
    },
    flow: (x, y, z): Vec => { y -= HEAD_Y; return y < -150 ? [x * 0.2, -90, -20] : [x, (y - 30) * 0.8 + 26, z - 330]; },
  };
  if (slot === 'torso') return {
    sdf: (x, y, z) => torsoSdf(cat, x, y, z), box: [-245 * cat.belly, -215, 245 * cat.belly, 240], zr: 240, fur: 21 * cat.fur, dense: 0.2,
    col: (x, y, z) => fuzz(cat.coat('torso', x, y, z, 0), 1), flow: (x, _y, z) => [x * 0.5, 150, z * 0.35],
  };
  if (slot === 'armL' || slot === 'armR') return {
    sdf: (x, y, z) => armSdf(s, x, y, z), box: [-88, -78, 88, 212], zr: 130, fur: 13 * cat.fur, dense: 0.26,
    col: (x, y, z) => fuzz(cat.coat('arm', x, y, z, s), mix(1, 0.45, step(110, 150, y))), flow: (x) => [x * 0.25, 100, 10],
  };
  if (slot === 'footL' || slot === 'footR') return {
    sdf: (x, y, z) => {
      let d = ell(x, y, z, s * 6, 14, 30, 72, 43, 92); d = smin(d, ell(x, y, z, 0, -8, -20, 60, 52, 60), 30);
      for (const t of [-39, -13, 13, 39]) d = smin(d, ell(x, y, z, s * 6 + t, 20 + abs(t) * 0.1, 112 - abs(t) * 0.6, 17.5, 23, 24), 7);
      return d;
    },
    box: [-155, -80, 155, 84], zr: 170, fur: 11 * cat.fur, dense: 0.26,
    col: (x, y, z) => fuzz(cat.coat('foot', x, y, z, s), mix(1, 0.4, step(40, 100, z))), flow: (x, _y, _z) => [x * 0.3, 14, 70],
  };
  // The tail stands straight up from its base; the curve control bends the sprite.
  return {
    sdf: (x, y, z) => smin(cone(x, y, z, 0, 0, 0, 0, -285, 0, 33, 37), ell(x, y, z, 0, -270, 0, 39, 52, 39), 30),
    box: [-78, -372, 78, 62], zr: 70, fur: 23 * cat.fur, dense: 0.24,
    col: (x, y, z) => fuzz(cat.coat('tail', x, y, z, 0), 1), flow: (x, _y, z) => [x * 1.1, -70, z],
  };
}

// ---------- faces ----------
type Mouth = 'w' | 'grin' | 'open' | 'frown' | 'fang' | 'wobble' | 'skew' | 'o' | 'flat';
interface Lids { lid?: number; lid2?: number; slant?: number; shut?: 'up' | 'down' }
interface FaceSpec extends Lids { pup?: number; slit?: boolean; m: Mouth; blush?: number; wet?: boolean; gx?: number; gy?: number; big?: number }
// lid: 0 open to 1 shut (lid2 = viewer's right eye). slant: above 0 droops outward (sad), below 0 inward (angry).
export const FACES = {
  blank: { pup: 0.74, m: 'w' },
  happy: { shut: 'up', m: 'grin', blush: 0.55 },
  sad: { lid: 0.2, slant: 0.42, pup: 0.86, m: 'frown', wet: true, gy: 0.12 },
  embarrassed: { lid: 0.14, slant: 0.2, pup: 0.6, m: 'wobble', blush: 1, gx: 0.42, gy: 0.18 },
  angry: { lid: 0.3, slant: -0.5, pup: 0.34, slit: true, m: 'fang' },
  confused: { lid: 0.05, lid2: 0.48, pup: 0.52, m: 'skew', gx: 0.1, gy: -0.2 },
  sleepy: { lid: 0.62, lid2: 0.74, slant: 0.1, pup: 0.7, m: 'w', gy: 0.2 },
  shocked: { pup: 0.24, m: 'o', big: 1.16 },
  bored: { lid: 0.5, pup: 0.6, m: 'flat', gx: -0.35, gy: 0.05 },
  asleep: { shut: 'down', m: 'w' },
} satisfies Record<string, FaceSpec>;
export type Face = keyof typeof FACES;

export interface Eyes { size: number; pupil: number; cross: number; gazeX: number; gazeY: number;
  /** These take over from the expression where they are set. lid: 0 open to 1 shut. slant: sad above 0, angry below. open: how far the mouth is. smile: 1 up, -1 down. ears: 1 flat back. */ lid?: number; slant?: number; open?: number; smile?: number; ears?: number }
export const OWN = ['lid', 'slant', 'open', 'smile', 'ears'] as const;
/** The same eyes, leaving lids, brows, mouth and ears to the expression. */
export const plainEyes = ({ size, pupil, cross, gazeX, gazeY }: Eyes): Eyes => ({ size, pupil, cross, gazeX, gazeY });
/** An expression with the creator's own eyelids laid over it. */
export const lidded = <T extends Lids>(F: T, o: Eyes): T => ({ ...F, ...(o.lid !== undefined && { lid: o.lid, lid2: undefined, shut: o.lid > 0.97 ? 'down' : undefined }), ...(o.slant !== undefined && { slant: o.slant }) });
export interface EyeSpot { x: number; y: number; rx: number; ry: number }

/** How open each mouth is and how far it smiles, to start the sliders from. */
const GAPE: Record<Mouth, [open: number, smile: number]> = { w: [0, 0], grin: [0.48, 1], open: [0.88, 0.2], frown: [0, -0.65], fang: [0.33, -0.45], wobble: [0, 0.25], skew: [0, 0.2], o: [0.92, -0.25], flat: [0, 0.6] };
export const mouthOf = (face: Face, o: Eyes) => ({ open: o.open ?? GAPE[FACES[face].m][0], smile: o.smile ?? GAPE[FACES[face].m][1] });

/** Paints eyes, nose, mouth and whiskers in place on a baked head. Returns where the eyes landed. */
export function drawFace(ctx: Ctx, cat: CatSpec, view: View, face: Face, opt: Eyes, shut: boolean, mouthOpen: boolean): EyeSpot[] {
  const F: FaceSpec = lidded(FACES[face] as FaceSpec, opt), own = !mouthOpen && (opt.open !== undefined || opt.smile !== undefined), { open: gape, smile } = mouthOf(face, opt), yaw = VIEWS[view], cy = cos(yaw), sy = sin(yaw), sdf = partShape(cat, 'head').sdf;
  /** a point on the face -> where it lands in this view; k is how squarely it faces the camera */
  const at = (x: number, y: number) => {
    const Y = y + HEAD_Y; let z = 280; for (let i = 0; i < 70; i++) { const d = sdf(x, Y, z); if (d < 0.5) break; z -= max(d, 0.5); }
    const e = 6, n = [sdf(x + e, Y, z) - sdf(x - e, Y, z), sdf(x, Y + e, z) - sdf(x, Y - e, z), sdf(x, Y, z + e) - sdf(x, Y, z - e)];
    return { x: x * cy + z * sy, y: Y, k: (-n[0] * sy + n[2] * cy) / hypot(n[0], n[1], n[2]) };
  };
  const rgb = (c: Colour, m = 1, a = 1) => `rgba(${[c[0], c[1], c[2]].map((v) => clamp(v * m, 0, 255) | 0)},${a})`;
  const circle = (x: number, y: number, r: number) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
  const spots: EyeSpot[] = [], side = abs(yaw) > 1, dir = Math.sign(yaw);
  ctx.lineCap = ctx.lineJoin = 'round';

  if (F.blush) for (const s of [-1, 1]) {
    const p = at(s * 148, 74); if (p.k < 0.05) continue;
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(max(0.2, p.k) * 1.15, 0.75);
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 56); g.addColorStop(0, `rgba(255,92,110,${0.5 * F.blush})`); g.addColorStop(1, 'rgba(255,92,110,0)');
    ctx.fillStyle = g; circle(0, 0, 56); ctx.restore();
  }

  for (const s of [-1, 1]) {
    const p = at(s * 100 * cat.headW, 14), k = min(1, p.k * 1.06); if (k < 0.16) continue;
    const R = 53 * (F.big ?? 1) * opt.size, sq = k ** 0.8, skin = cat.coat('head', s * 100, -26, 150, 0), rnd = rng(s + 5);
    spots.push({ x: p.x, y: p.y, rx: R * sq, ry: R });
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(sq, 1);
    const closed = shut || F.shut;
    if (!closed) { const sock = ctx.createRadialGradient(0, 0, R * 0.9, 0, 0, R * 1.35); sock.addColorStop(0, 'rgba(40,20,20,.42)'); sock.addColorStop(1, 'rgba(40,20,20,0)'); ctx.fillStyle = sock; circle(0, 0, R * 1.35); }
    if (closed) {
      // closed: a mound of fur with one dark lash line
      const g = ctx.createRadialGradient(0, -R * 0.3, R * 0.1, 0, 0, R * 1.12); g.addColorStop(0, rgb(skin, 1, 0.85)); g.addColorStop(0.5, rgb(skin, 0.95, 0.6)); g.addColorStop(1, rgb(skin, 0.92, 0)); ctx.fillStyle = g; circle(0, 0, R * 1.12);
      ctx.lineWidth = 1.1;
      for (let i = 0; i < 260; i++) { const a = rnd() * 7, r = sqrt(rnd()) * R * 1.02, x = cos(a) * r, y = sin(a) * r, l = 9 + rnd() * 8; ctx.strokeStyle = rgb(skin, 0.82 + rnd() * 0.32, 0.5 * (1 - (r / R) ** 3 * 0.8)); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + s * l * 0.5, y + (y < 0 ? -l : l) * 0.7); ctx.stroke(); }
      const up = F.shut === 'up' ? -1 : 1, y = R * (up < 0 ? 0.22 : 0.08);
      ctx.strokeStyle = skin[0] < 110 ? '#0d080a' : '#231518'; ctx.lineWidth = 8.5; ctx.beginPath(); ctx.moveTo(-R * 0.82, y); ctx.quadraticCurveTo(0, y + up * R * 0.82, R * 0.82, y); ctx.stroke();
      ctx.restore(); continue;
    }
    ctx.rotate(s * -0.1);
    const eye = new Path2D(); eye.ellipse(0, 0, R, R * 0.97, 0, 0, 7);
    ctx.fillStyle = ctx.strokeStyle = '#1d1214';
    ctx.beginPath(); ctx.moveTo(-s * R * 0.9, R * 0.1); ctx.quadraticCurveTo(-s * R * 1.1, R * 0.5, -s * R * 1.16, R * 0.68); ctx.quadraticCurveTo(-s * R * 0.9, R * 0.72, -s * R * 0.5, R * 0.8); ctx.fill();
    ctx.lineWidth = 9; ctx.stroke(eye); ctx.fill(eye);
    ctx.save(); ctx.clip(eye);
    const gx = ((F.gx ?? 0) + opt.gazeX - s * opt.cross) * R * 0.42, gy = ((F.gy ?? 0) + opt.gazeY) * R * 0.42, [c1, c2, c3] = cat.eye;
    ctx.fillStyle = c3; ctx.fillRect(-R, -R, R * 2, R * 2);
    const ig = ctx.createRadialGradient(gx * 0.5, gy * 0.5 + R * 0.3, R * 0.12, gx * 0.5, gy * 0.5, R * 1.02); ig.addColorStop(0, c1); ig.addColorStop(0.55, c2); ig.addColorStop(1, c3); ctx.fillStyle = ig; circle(gx * 0.5, gy * 0.5, R * 1.02);
    ctx.lineWidth = 1.3;
    for (let i = 0; i < 90; i++) { const a = (i / 90) * 2 * PI + rnd() * 0.05, r0 = R * 0.4, r1 = R * (0.7 + rnd() * 0.28); ctx.strokeStyle = i % 2 ? 'rgba(255,255,220,.17)' : 'rgba(30,15,0,.14)'; ctx.beginPath(); ctx.moveTo(gx * 0.7 + cos(a) * r0, gy * 0.7 + sin(a) * r0); ctx.lineTo(gx * 0.5 + cos(a) * r1, gy * 0.5 + sin(a) * r1); ctx.stroke(); }
    const pr = R * clamp((F.pup ?? 0.7) * opt.pupil, 0.12, 0.92);
    ctx.fillStyle = ctx.shadowColor = '#0c0709'; ctx.shadowBlur = 5; ctx.beginPath(); ctx.ellipse(gx, gy, F.slit ? pr * 0.55 : pr, F.slit ? R * 0.74 : pr, 0, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
    const top = ctx.createLinearGradient(0, -R, 0, R * 0.2); top.addColorStop(0, 'rgba(10,5,10,.62)'); top.addColorStop(1, 'rgba(10,5,10,0)'); ctx.fillStyle = top; ctx.fillRect(-R, -R, R * 2, R * 2);
    const low = ctx.createRadialGradient(gx, R * 0.86, 2, gx, R * 0.8, R * 0.62); low.addColorStop(0, `rgba(255,255,255,${F.wet ? 0.6 : 0.24})`); low.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = low; ctx.fillRect(-R, 0, R * 2, R);
    const shine = (x: number, y: number, a: number, b: number, o: number) => { ctx.fillStyle = `rgba(255,255,255,${o})`; ctx.beginPath(); ctx.ellipse(x, y, a, b, -0.5, 0, 7); ctx.fill(); };
    shine(-R * 0.3 + gx * 0.4, -R * 0.36 + gy * 0.4, R * 0.24, R * 0.19, 0.96); shine(R * 0.34 + gx * 0.4, R * 0.36 + gy * 0.4, R * 0.1, R * 0.08, 0.8); if (F.wet) shine(-R * 0.05, R * 0.6, R * 0.3, R * 0.1, 0.55);
    const lid = (s > 0 && F.lid2 !== undefined ? F.lid2 : F.lid) ?? 0, slant = F.slant ?? 0;
    if (lid || slant) {
      const y0 = -R + lid * 2 * R, out = y0 + slant * R * 0.9, inn = y0 - slant * R * 0.9, a = s < 0 ? out : inn, b = s < 0 ? inn : out, m = (a + b) / 2 + R * 0.12;
      const lg = ctx.createLinearGradient(0, -R, 0, max(a, b)); lg.addColorStop(0, rgb(skin, 0.94)); lg.addColorStop(1, rgb(skin, 0.74)); ctx.fillStyle = lg;
      ctx.beginPath(); ctx.moveTo(-R * 1.3, -R * 1.4); ctx.lineTo(-R * 1.3, a); ctx.quadraticCurveTo(0, m, R * 1.3, b); ctx.lineTo(R * 1.3, -R * 1.4); ctx.fill();
      ctx.lineWidth = 1.1;
      for (let i = 0; i < 200; i++) { const x = (rnd() * 2 - 1) * R * 1.1, yb = mix(a, b, x / (2.6 * R) + 0.5) - 4, y = -R + rnd() * max(0, yb + R); if (y > yb - 5) continue; ctx.strokeStyle = rgb(skin, 0.66 + rnd() * 0.4, 0.45); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + s * 4, y - 10); ctx.stroke(); }
      ctx.strokeStyle = '#1d1214'; ctx.lineWidth = 7.5; ctx.beginPath(); ctx.moveTo(-R * 1.3, a); ctx.quadraticCurveTo(0, m, R * 1.3, b); ctx.stroke();
    }
    ctx.restore();
    // fur creeping over the rim so the eye sits in the coat
    ctx.lineWidth = 1.3;
    for (let i = 0; i < 150; i++) { const a = rnd() * 2 * PI, r = R * (1.02 + rnd() * 0.12), l = 8 + rnd() * 9, x = cos(a) * r, y = sin(a) * r; ctx.strokeStyle = rgb(skin, 0.74 + rnd() * 0.34, 0.62); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + cos(a) * l, y + sin(a) * l * 0.9 - 2); ctx.stroke(); }
    ctx.restore();
  }

  const muzzle = cat.coat('head', 0, 120, 190, 0), m: Mouth = mouthOpen ? 'open' : F.m, np = at(0, 62);
  ctx.strokeStyle = muzzle[0] + muzzle[1] > 260 ? '#4a2a2c' : '#170d10'; ctx.lineWidth = 5.2;
  if (side) {
    // profile: trace the mouth along the visible side of the muzzle
    const s = -dir, a = at(s * 4, 100), b = at(s * 26, m === 'grin' || m === 'open' ? 112 : 110), c = at(s * 52, own ? 106 - 15 * smile : m === 'frown' || m === 'fang' ? 122 : m === 'grin' ? 92 : 104), gap = own ? gape : m === 'open' || m === 'grin' || m === 'o' ? 1 : 0;
    ctx.beginPath(); ctx.moveTo(a.x - dir * 5, a.y); ctx.quadraticCurveTo(b.x, b.y + 7, c.x, c.y); ctx.stroke();
    if (gap > 0.04) { ctx.fillStyle = '#5d1620'; ctx.beginPath(); ctx.moveTo(a.x - dir * 5, a.y); ctx.quadraticCurveTo(b.x, b.y + 5, c.x, c.y); ctx.quadraticCurveTo(b.x, b.y + 5 + 39 * gap, a.x - dir * 14 * gap, a.y + 20 * gap); ctx.fill(); ctx.stroke(); }
  }
  ctx.save(); ctx.translate(np.x + (side ? dir * 3 : dir * 5), np.y + (side ? 6 : 0)); ctx.scale(side ? 0.5 : max(0.5, cy), 1);
  if (!side) {
    const Y = 37, inside = (p: Path2D) => { ctx.save(); ctx.fillStyle = '#5d1620'; ctx.fill(p); ctx.clip(p); ctx.fillStyle = '#f0808a'; ctx.beginPath(); ctx.ellipse(0, Y + 52, 27, 24, 0, 0, 7); ctx.fill(); ctx.restore(); ctx.stroke(p); };
    const fangs = (y: number) => { ctx.fillStyle = '#fffdf6'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 13, y); ctx.lineTo(s * 18, y + 15); ctx.lineTo(s * 24, y - 1); ctx.fill(); } };
    const line = (d: string) => ctx.stroke(new Path2D(d));
    if (own || m !== 'o') line(`M0 12V${Y - 4}`);
    if (own) {
      const y = Y + 2 - smile * 10, x = 27 + 5 * smile;
      if (gape > 0.04) { inside(new Path2D(`M${-x} ${y}Q-13 ${(y + Y) / 2 + 7} 0 ${Y - 3}Q13 ${(y + Y) / 2 + 7} ${x} ${y}C${x} ${Y + 6 + 52 * gape} ${-x} ${Y + 6 + 52 * gape} ${-x} ${y}`)); if (gape > 0.3) fangs(Y + 3); for (const s of [-1, 1]) line(`M${s * (x - 1)} ${y}Q${s * (x + 8)} ${y - 1 - smile * 3} ${s * (x + 14)} ${y - smile * 11}`); }
      else if (smile < -0.12) line(`M-36 ${Y + 2 - smile * 18}Q0 ${Y + 2 + smile * 30} 36 ${Y + 2 - smile * 18}`); else for (const s of [-1, 1]) line(`M0 ${Y - 4}C${s * 5} ${Y + 15} ${s * 31} ${Y + 15 - smile * 6} ${s * (37 + 6 * smile)} ${Y - 5 - smile * 13}`);
    } else {
    if (m === 'grin' || m === 'open') { inside(new Path2D(`M-27 ${Y + 2}Q-13 ${Y + 9} 0 ${Y - 3}Q13 ${Y + 9} 27 ${Y + 2}C27 ${Y + 52} -27 ${Y + 52} -27 ${Y + 2}`)); fangs(Y + 5); for (const s of [-1, 1]) line(`M${s * 26} ${Y + 3}Q${s * 40} ${Y + 2} ${s * 46} ${Y - 9}`); }
    if (m === 'o') { const p = new Path2D(); p.ellipse(0, Y + 14, 19, 26, 0, 0, 7); inside(p); }
    if (m === 'w') for (const s of [-1, 1]) line(`M0 ${Y - 4}C${s * 5} ${Y + 15} ${s * 31} ${Y + 15} ${s * 37} ${Y - 5}`);
    if (m === 'frown' || m === 'fang') { line(`M-36 ${Y + 18}Q0 ${Y - 26} 36 ${Y + 18}`); if (m === 'fang') fangs(Y + 1); }
    if (m === 'flat') line(`M-30 ${Y + 1}H30`);
    if (m === 'skew') line(`M-26 ${Y + 12}Q0 ${Y - 10} 32 ${Y - 2}`);
    if (m === 'wobble') line(`M-30 ${Y + 6}q5 -13 10 0t10 0t10 0t10 0t10 0t10 0`);
    }
  }
  const nose = new Path2D('M-23 -9C-21 -19 21 -19 23 -9C22 4 7 14 0 14C-7 14 -22 4 -23 -9'), ng = ctx.createRadialGradient(-6, -9, 2, 0, 0, 30);
  ng.addColorStop(0, '#ffffffb0'); ng.addColorStop(0.25, cat.nose); ctx.fillStyle = cat.nose; ctx.fill(nose); ctx.strokeStyle = 'rgba(50,20,25,.45)'; ctx.lineWidth = 3; ctx.stroke(nose); ctx.fillStyle = ng; ctx.fill(nose);
  ctx.fillStyle = 'rgba(50,15,20,.6)'; for (const s of side ? [-dir] : [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 11, 0, 4.4, 3, s * 0.6, 0, 7); ctx.fill(); }
  ctx.restore();

  ctx.strokeStyle = cat.whisk; ctx.globalAlpha = 0.75;
  for (const s of side ? [-dir] : [-1, 1]) {
    const w = at(s * 56, 92), f = side ? 0.85 : 1 - 0.35 * max(0, s * dir) * abs(sy);
    for (let i = 0; i < 4; i++) { ctx.lineWidth = 2.1 - i * 0.15; ctx.beginPath(); ctx.moveTo(w.x, w.y + (i - 1.5) * 9); ctx.quadraticCurveTo(w.x + s * 105 * f, w.y - 24 + i * 15, w.x + s * (200 - abs(i - 1.5) * 16) * f, w.y - 22 + i * 27); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;
  return spots;
}
