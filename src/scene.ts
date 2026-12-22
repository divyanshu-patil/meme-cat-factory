// The editable meme: its data, poses, motions and keyframes. No DOM here, so it can be tested on its own.
import { type Eyes, type Face, SLOTS, type Slot, VIEWS, type View, catById } from './art/cats.ts';
import { type Layer, propById } from './art/props.ts';
const { PI, abs, cos, max, min, round, sin } = Math;

// ---------- data ----------
export interface Xf { x: number; y: number; rot: number; sx: number; sy: number; flip?: boolean }
export interface Key { t: number; x: number; y: number; rot: number; sx: number; sy: number }
/** A retouched picture that replaces the drawn one */
export interface Paint { asset: string; px: number; py: number; res: number }
export interface Part extends Xf { id: string; slot: Slot; bend: number; hidden?: boolean; locked?: boolean; keys?: Key[]; paint?: Record<string, Paint> }
export interface Motion { id: MotionId; speed: number; amount: number }
interface Base extends Xf { id: string; hidden?: boolean; locked?: boolean; keys?: Key[]; motions?: Motion[] }
export interface Body { head: number; bellyW: number; bellyH: number; paws: number; tail: number }
export interface Cat extends Base { type: 'cat'; char: string; view: View; face: Face; eyes: Eyes; body: Body; parts: Part[]; motions: Motion[]; pose?: string }
export interface Prop extends Base { type: 'prop'; asset: string; name?: string; color?: string; text?: string; attach?: { cat: string; part: string }; layer?: Layer; paint?: Record<string, Paint>; /** casts a floor shadow */ grounded?: boolean }
export interface Caption extends Base { type: 'text'; text: string; font: string; size: number; align: 'left' | 'center' | 'right'; color: string; outline: number; outlineColor: string }
export type Item = Cat | Prop | Caption;
export interface Backdrop { type: 'color' | 'gradient' | 'image' | 'none'; a: string; b: string; angle: number; image?: string }
export interface Project {
  id: string; name: string; w: number; h: number; bg: Backdrop;
  shadow: { on: boolean; opacity: number; size: number; blur: number };
  items: Item[]; animated: boolean; duration: number; loop: boolean; updated: number;
}

export const FACE_NAMES: Record<Face, string> = { blank: 'Blank', happy: 'Happy', sad: 'Sad', embarrassed: 'Embarrassed', angry: 'Angry', confused: 'Confused', sleepy: 'Sleepy', shocked: 'Shocked', bored: 'Bored', asleep: 'Asleep' };
export const VIEW_NAMES: Record<View, string> = { front: 'Front', 'front-left': 'Three-quarter left', 'front-right': 'Three-quarter right', left: 'Side left', right: 'Side right', rear: 'Behind' };
export const SLOT_NAMES: Record<Slot, string> = { head: 'Head', torso: 'Body', armL: 'Left paw', armR: 'Right paw', footL: 'Left foot', footR: 'Right foot', tail: 'Tail' };

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);
export const xf = (o: Partial<Xf> = {}): Xf => ({ x: 0, y: 0, rot: 0, sx: 1, sy: 1, ...o });

// ---------- 2D transforms ----------
export type Mat = [number, number, number, number, number, number];
export const mul = (m: Mat, n: Mat): Mat => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
export const inv = (m: Mat): Mat => { const d = m[0] * m[3] - m[1] * m[2] || 1e-9; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
export const at = (m: Mat, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export const mat = (t: Partial<Xf>): Mat => { const a = ((t.rot ?? 0) * PI) / 180, c = cos(a), s = sin(a), sx = (t.sx ?? 1) * (t.flip ? -1 : 1), sy = t.sy ?? 1; return [c * sx, s * sx, -s * sy, c * sy, t.x ?? 0, t.y ?? 0]; };

// ---------- anatomy ----------
/** Joints in 3D, relative to the middle of the body. */
const JOINTS: Record<Slot, [number, number, number]> = { torso: [0, 0, 0], head: [0, -128, 14], armL: [-128, -62, 58], armR: [128, -62, 58], footL: [-92, 205, 70], footR: [92, 205, 70], tail: [0, 130, -120] };
/** Lowest point of a standing cat, where its shadow falls and squashes are anchored. */
export const GROUND = 282;
export function joint(slot: Slot, view: View): [number, number] {
  const a = VIEWS[view], [x, y, z] = JOINTS[slot];
  return [x * cos(a) + z * sin(a) + (slot === 'tail' && view === 'front' ? 64 : 0), y];
}
export function restOrder(view: View): Slot[] {
  if (view === 'rear') return ['footL', 'footR', 'armL', 'armR', 'torso', 'tail', 'head'];
  if (view === 'left') return ['tail', 'armL', 'footL', 'torso', 'footR', 'armR', 'head'];
  if (view === 'right') return ['tail', 'armR', 'footR', 'torso', 'footL', 'armL', 'head'];
  return ['tail', 'torso', 'footL', 'footR', 'armL', 'armR', 'head'];
}
export function rest(slot: Slot, view: View): { rot: number; bend: number } {
  if (slot === 'armL') return { rot: 7, bend: 0 };
  if (slot === 'armR') return { rot: -7, bend: 0 };
  if (slot === 'tail') return view === 'rear' ? { rot: 24, bend: 46 } : VIEWS[view] > 0 ? { rot: -72, bend: 58 } : { rot: 72, bend: -58 };
  return { rot: 0, bend: 0 };
}
export const isLimb = (s: Slot) => s !== 'head' && s !== 'torso';

// ---------- poses ----------
export interface PosePart { x?: number; y?: number; rot?: number; sx?: number; sy?: number; bend?: number }
export interface Pose { id: string; name: string; parts: Partial<Record<Slot, PosePart>>; front?: Slot[]; order?: Slot[]; face?: Face; custom?: boolean }
/** out: degrees each arm swings away from the body (0 hangs down, 90 straight out, 180 up) */
const arms = (l: number, r: number, l2: PosePart = {}, r2: PosePart = l2): Pose['parts'] => ({ armL: { rot: l, ...l2 }, armR: { rot: -r, ...r2, x: r2.x ? -r2.x : 0, bend: r2.bend ? -r2.bend : 0 } });
export const POSES: Pose[] = [
  { id: 'staring', name: 'Staring', face: 'blank', parts: { head: { y: 6 } } },
  { id: 'sitting', name: 'Sitting', parts: { ...arms(-14, -14, { x: 10 }), footL: { x: -42, rot: 12 }, footR: { x: 42, rot: -12 }, head: { y: 8 }, torso: { sx: 1.03 } } },
  { id: 'waving', name: 'Waving', front: ['armR'], parts: { ...arms(4, 122, {}, { sy: 1.18, x: -14 }), head: { rot: -5 } } },
  { id: 'pointing', name: 'Pointing', parts: { ...arms(-20, 92, {}, { sy: 1.22 }), head: { rot: 5, x: 6 } } },
  { id: 'shrugging', name: 'Shrugging', parts: { ...arms(50, 50, { bend: 78, y: -10, sy: 1.12 }), head: { rot: 9, y: 12 } } },
  { id: 'covering', name: 'Covering face', front: ['armL', 'armR'], parts: { ...arms(174, 174, { sy: 1.52, sx: 1.3, y: -12 }), head: { y: 8 } } },
  { id: 'holding', name: 'Holding', parts: { ...arms(-52, -52, { sy: 1.02, y: 6 }), head: { y: 5 } } },
  { id: 'eating', name: 'Eating', front: ['armL', 'armR'], parts: { ...arms(-134, -134, { sy: 1.02, y: 4 }), head: { y: 8 } } },
  { id: 'thinking', name: 'Thinking', front: ['armR'], parts: { ...arms(-58, -140, { y: 10 }, { sy: 0.92, y: 4 }), head: { rot: 8, y: 4 } } },
  { id: 'cheering', name: 'Cheering', front: ['armL', 'armR'], parts: { ...arms(128, 128, { sy: 1.22, x: -14 }), head: { y: -8 }, footL: { x: -8, rot: 8 }, footR: { x: 8, rot: -8 } } },
  { id: 'hugging', name: 'Hugging', front: ['armR'], parts: { armL: { rot: -88, sy: 1.35, x: 24 }, armR: { rot: -82, sy: 1.3 }, torso: { rot: 6 }, head: { rot: 7, x: 14, y: 6 } } },
  { id: 'dancing', name: 'Dancing', parts: { ...arms(142, 34, { sy: 1.1 }), torso: { rot: 7 }, head: { rot: -15, x: -8 }, footR: { y: -34, x: 22, rot: -20 }, tail: { rot: 12 } } },
  { id: 'running', name: 'Running', parts: { armL: { rot: 62, sy: 1.1 }, armR: { rot: -58, sy: 1.1 }, footL: { rot: 26, x: -46, y: -20 }, footR: { rot: -22, x: 46, y: -10 }, torso: { rot: 10, y: -14 }, head: { rot: -6, y: 6 }, tail: { rot: -14 } } },
  { id: 'lying', name: 'Lying down', front: ['armL', 'armR'], parts: { torso: { y: 118, sy: 0.62, sx: 1.2 }, head: { y: 62 }, ...arms(64, 64, { y: 74, sy: 1.12, x: 20 }), footL: { x: -84, y: -26, rot: 16 }, footR: { x: 84, y: -26, rot: -16 }, tail: { y: 20, rot: 14 } } },
  { id: 'sleeping', name: 'Sleeping', face: 'asleep', parts: { torso: { y: 112, sy: 0.64, sx: 1.22 }, head: { y: 112, x: -52, rot: -13 }, ...arms(-30, -58, { y: 76 }), footL: { x: -70, y: -24, rot: 10 }, footR: { x: 84, y: -24, rot: -14 }, tail: { y: 10, rot: 24, bend: 40 } } },
];
export function applyPose(cat: Cat, pose: Pose, props: Prop[] = []) {
  const before = new Map(cat.parts.map((p) => [p.id, p.rot]));
  for (const p of cat.parts) if (!p.locked) Object.assign(p, { x: 0, y: 0, rot: 0, sx: 1, sy: 1, bend: 0 }, pose.parts[p.slot]);
  const base = restOrder(cat.view), order = pose.order ?? [...base.filter((s) => !pose.front?.includes(s)), ...(pose.front ?? [])];
  cat.parts.sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot));
  if (pose.face) cat.face = pose.face;
  cat.pose = pose.id;
  // whatever a paw is holding stays upright when the paw moves
  for (const q of props) { const p = q.attach?.cat === cat.id && cat.parts.find((o) => o.id === q.attach!.part); if (p && isLimb(p.slot)) q.rot -= p.rot - before.get(p.id)!; }
}
export function poseFrom(cat: Cat, name: string): Pose {
  const parts: Pose['parts'] = {}; for (const p of [...cat.parts].reverse()) parts[p.slot] = { x: p.x, y: p.y, rot: p.rot, sx: p.sx, sy: p.sy, bend: p.bend };
  return { id: 'pose-' + uid(), name, parts, order: [...new Set(cat.parts.map((p) => p.slot))], face: cat.face, custom: true };
}

// ---------- motions ----------
interface Delta { x: number; y: number; rot: number; sx: number; sy: number; bend: number }
export interface Frame { root: Delta; parts: Record<Slot, Delta>; shut: boolean; mouth: boolean; tears: number | null }
const zero = (): Delta => ({ x: 0, y: 0, rot: 0, sx: 1, sy: 1, bend: 0 });
interface MotionSpec { name: string; /** cycles per second at speed 1 */ rate: number; /** needs a cat's body parts */ cat?: boolean; run: (p: number, a: number, f: Frame, info: { rot: (s: Slot) => number; secs: number }) => void }
const wave = (p: number) => sin(p * 2 * PI);
export const MOTIONS = {
  breathe: { name: 'Breathing', rate: 0.4, run: (p, a, f) => { const w = wave(p) * a; f.root.sy *= 1 + w * 0.008; f.parts.torso.sy *= 1 + w * 0.024; f.parts.torso.sx *= 1 + w * 0.012; f.parts.head.y -= w * 3; } },
  blink: { name: 'Blink', rate: 0.4, cat: true, run: (p, _a, f, { secs }) => { if (p > 0.5 && p < 0.5 + 0.15 / secs) f.shut = true; } },
  bounce: { name: 'Tiny bounce', rate: 1.6, run: (p, a, f) => { const h = abs(sin(p * PI)); f.root.y -= h * 26 * a; const q = (1 - h) ** 3 * 0.07 * a; f.root.sy *= 1 - q; f.root.sx *= 1 + q; } },
  tilt: { name: 'Head tilt', rate: 0.35, run: (p, a, f) => { const w = wave(p); f.parts.head.rot += Math.sign(w) * abs(w) ** 0.6 * 13 * a; } },
  nod: { name: 'Nod', rate: 1.2, run: (p, a, f) => { const w = 0.5 - 0.5 * cos(p * 2 * PI); f.parts.head.y += w * 22 * a; f.parts.head.sy *= 1 - w * 0.05 * a; } },
  shake: { name: 'Head shake', rate: 1.7, run: (p, a, f) => { f.parts.head.x += wave(p) * 17 * a; f.parts.head.rot += wave(p) * 3.5 * a; } },
  jiggle: { name: 'Belly jiggle', rate: 2.2, run: (p, a, f) => { const w = wave(p); f.parts.torso.sx *= 1 + w * 0.055 * a; f.parts.torso.sy *= 1 - w * 0.045 * a; f.parts.head.y += wave(p - 0.15) * 5 * a; } },
  wave: { name: 'Paw wave', rate: 1.5, cat: true, run: (p, a, f, { rot }) => { f.parts.armR.rot += -124 - rot('armR') + wave(p) * 20 * a; f.parts.armR.bend += wave(p - 0.12) * 22 * a; } },
  wag: { name: 'Tail wag', rate: 1.1, cat: true, run: (p, a, f) => { f.parts.tail.rot += wave(p) * 13 * a; f.parts.tail.bend += wave(p - 0.16) * 42 * a; } },
  cry: { name: 'Crying', rate: 1, cat: true, run: (p, a, f) => { f.tears = p; f.parts.head.y += wave(p * 4) * 2.6 * a; f.parts.head.rot += wave(p) * 2 * a; f.parts.torso.sy *= 1 + wave(p * 4) * 0.008 * a; } },
  jump: { name: 'Excited jump', rate: 1.1, run: (p, a, f) => {
    const air = max(0, sin(((p - 0.22) / 0.62) * PI)) * (p > 0.22 && p < 0.84 ? 1 : 0), crouch = p <= 0.22 ? sin((p / 0.22) * PI) : p >= 0.84 ? sin(((p - 0.84) / 0.16) * PI) * 0.7 : 0;
    f.root.y -= air * 150 * a; f.root.sy *= 1 - crouch * 0.13 * a + air * 0.05 * a; f.root.sx *= 1 + crouch * 0.1 * a - air * 0.03 * a;
    f.parts.armL.rot += air * 100 * a; f.parts.armR.rot -= air * 100 * a; f.parts.footL.y += air * 16; f.parts.footR.y += air * 16; f.parts.footL.rot += air * 14; f.parts.footR.rot -= air * 14;
  } },
  dance: { name: 'Dance', rate: 0.9, run: (p, a, f) => {
    const w = wave(p), hop = abs(w);
    f.root.x += w * 26 * a; f.root.rot += w * 5 * a; f.root.y -= hop * 13 * a; f.parts.head.rot -= w * 11 * a; f.parts.head.x += w * 6 * a; f.parts.torso.sx *= 1 + (hop - 0.5) * 0.03 * a;
    f.parts.armL.rot += (55 + w * 62) * a; f.parts.armR.rot -= (55 - w * 62) * a; f.parts.footL.y -= max(0, w) * 32 * a; f.parts.footR.y -= max(0, -w) * 32 * a; f.parts.tail.rot -= w * 18 * a;
  } },
  run: { name: 'Run', rate: 2.2, cat: true, run: (p, a, f) => {
    const w = wave(p); f.root.y -= abs(wave(p)) * 20 * a; f.root.rot += wave(p * 2) * 1.4 * a;
    f.parts.armL.rot += w * 58 * a; f.parts.armR.rot -= w * 58 * a; f.parts.footL.x -= w * 52 * a; f.parts.footR.x += w * 52 * a; f.parts.footL.y -= max(0, wave(p + 0.25)) * 34 * a; f.parts.footR.y -= max(0, -wave(p + 0.25)) * 34 * a; f.parts.head.y += wave(p * 2) * 5 * a; f.parts.tail.bend += w * 22 * a;
  } },
  meow: { name: 'Meow', rate: 0.6, cat: true, run: (p, a, f) => { if (p > 0.4 && p < 0.75) { f.mouth = true; const w = sin(((p - 0.4) / 0.35) * PI); f.parts.head.y -= w * 8 * a; f.parts.head.rot -= w * 4 * a; } } },
} satisfies Record<string, MotionSpec>;
export type MotionId = keyof typeof MOTIONS;
export const motionSpec = (id: MotionId): MotionSpec => MOTIONS[id];

/** Every motion fits a whole number of cycles into the scene, so the last frame always meets the first. */
export const cycles = (m: Motion, duration: number) => max(1, round(motionSpec(m.id).rate * m.speed * duration));
export function frameAt(motions: Motion[] | undefined, t: number, duration: number, rot: (s: Slot) => number = () => 0): Frame {
  const f: Frame = { root: zero(), parts: Object.fromEntries(SLOTS.map((s) => [s, zero()])) as Record<Slot, Delta>, shut: false, mouth: false, tears: null };
  for (const m of motions ?? []) { const n = cycles(m, duration), p = (((t / duration) * n) % 1 + 1) % 1; motionSpec(m.id).run(p, m.amount, f, { rot, secs: duration / n }); }
  return f;
}

// ---------- keyframes ----------
const FIELDS = ['x', 'y', 'rot', 'sx', 'sy'] as const;
export const snapshot = (o: Xf, t: number): Key => ({ t, x: o.x, y: o.y, rot: o.rot, sx: o.sx, sy: o.sy });
/** Eased position between keys. When looping, the last key eases back into the first. */
export function tween<T extends Xf & { keys?: Key[] }>(o: T, t: number, duration: number, loop: boolean): Xf {
  const k = o.keys; if (!k?.length) return o;
  let ks = k; if (loop && k.length > 1 && k[0].t <= 1e-3 && k[k.length - 1].t >= duration - 1e-3) ks = k.slice(0, -1); // start and end are the same moment
  let i = -1; while (i + 1 < ks.length && ks[i + 1].t <= t) i++;
  let a = ks[i], b = ks[i + 1], ta = a?.t, tb = b?.t;
  if (loop) { if (!a) { a = ks[ks.length - 1]; ta = a.t - duration; } if (!b) { b = ks[0]; tb = b.t + duration; } }
  const s: Xf = { x: 0, y: 0, rot: 0, sx: 1, sy: 1, flip: o.flip };
  if (!a || !b) return { ...s, ...pick(a ?? b) };
  const u = tb > ta ? (t - ta) / (tb - ta) : 0, e = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
  for (const n of FIELDS) s[n] = a[n] + (b[n] - a[n]) * e; return s;
}
const pick = (k: Key) => ({ x: k.x, y: k.y, rot: k.rot, sx: k.sx, sy: k.sy });
export function setKey(o: Xf & { keys?: Key[] }, key: Key) { o.keys = [...(o.keys ?? []).filter((k) => abs(k.t - key.t) > 0.04), key].sort((a, b) => a.t - b.t); }

// ---------- making things ----------
export const EYES: Eyes = { size: 1, pupil: 1, cross: 0, gazeX: 0, gazeY: 0 };
export const BODY: Body = { head: 1, bellyW: 1, bellyH: 1, paws: 1, tail: 1 };
export function makeCat(char: string, o: { pose?: string; face?: Face; view?: View; body?: Partial<Body>; eyes?: Partial<Eyes>; motions?: MotionId[] } & Partial<Xf> = {}): Cat {
  const view = o.view ?? 'front';
  const cat: Cat = { type: 'cat', id: uid(), char, view, face: 'blank', eyes: { ...EYES, ...o.eyes }, body: { ...BODY, ...o.body }, ...xf({ x: o.x ?? 540, y: o.y ?? 690, rot: o.rot ?? 0, sx: o.sx ?? 1, sy: o.sy ?? o.sx ?? 1 }), flip: o.flip,
    parts: restOrder(view).map((slot) => ({ id: uid(), slot, bend: 0, ...xf() })), motions: (o.motions ?? []).map((id) => ({ id, speed: 1, amount: 1 })) };
  applyPose(cat, POSES.find((p) => p.id === (o.pose ?? 'staring'))!);
  if (o.face) cat.face = o.face; return cat;
}
/** A prop placed where that kind of prop belongs on the cat (or free on the canvas). */
export function makeProp(asset: string, cat?: Cat, o: Partial<Prop> = {}): Prop {
  const s = propById[asset], p: Prop = { type: 'prop', id: uid(), asset, color: s?.color, layer: s?.layer, ...xf({ x: 540, y: s?.group === 'scene' ? 820 : 560 }), ...(s?.label ? { text: 'feed me' } : {}) };
  const part = cat && s?.on && cat.parts.find((q) => q.slot === s.on);
  if (cat && part && s) { p.attach = { cat: cat.id, part: part.id }; const [x, y] = s.at ?? [0, 0]; Object.assign(p, xf({ x, y, rot: s.group === 'hold' && isLimb(part.slot) ? -part.rot - rest(part.slot, cat.view).rot : 0 })); }
  return Object.assign(p, o);
}
/** The same prop, loose on the canvas at a chosen spot. */
export const propAt = (asset: string, { x, y }: { x: number; y: number }): Prop => makeProp(asset, undefined, { x, y });
export const makeText = (text: string, o: Partial<Caption> = {}): Caption => ({ type: 'text', id: uid(), text, font: 'Impact', size: 96, align: 'center', color: '#ffffff', outline: 10, outlineColor: '#1c1722', ...xf({ x: 540, y: 110 }), ...o });
export function makeProject(name: string, items: Item[], o: Partial<Project> = {}): Project {
  return { id: uid(), name, w: 1080, h: 1080, bg: { type: 'color', a: '#ffffff', b: '#cfe3ff', angle: 90 }, shadow: { on: true, opacity: 0.28, size: 1, blur: 0.7 }, items, animated: false, duration: 3, loop: true, updated: Date.now(), ...o };
}

export interface Template { id: string; name: string; make: () => Project; custom?: boolean }
const withProps = (cat: Cat, ...ids: (string | Prop)[]): Item[] => [cat, ...ids.map((p) => (typeof p === 'string' ? makeProp(p, cat) : p))];
export const TEMPLATES: Template[] = [
  { id: 'stare', name: 'Staring at camera', make: () => makeProject('Staring cat', [makeCat('mochi', { sx: 1.55, y: 1010, eyes: { size: 1.12 }, motions: ['breathe', 'blink'] })]) },
  { id: 'chonk', name: 'Very large belly', make: () => makeProject('Large belly', [makeCat('pebble', { pose: 'sitting', face: 'bored', body: { bellyW: 1.55, bellyH: 1.16, head: 0.84 }, y: 700, motions: ['jiggle', 'blink'] })]) },
  { id: 'snack', name: 'Holding food', make: () => { const c = makeCat('biscuit', { pose: 'eating', face: 'happy', motions: ['breathe', 'nod'] }); return makeProject('Snack time', withProps(c, 'pizza')); } },
  { id: 'work', name: 'Glasses and laptop', make: () => { const c = makeCat('tofu', { pose: 'holding', face: 'bored', motions: ['breathe', 'blink'] }); return makeProject('Working cat', withProps(c, 'glasses', 'laptop')); } },
  { id: 'hug', name: 'Two cats hugging', make: () => makeProject('Cat hug', [makeCat('inky', { pose: 'hugging', face: 'happy', sx: 0.78, x: 730, y: 690, flip: true, motions: ['breathe', 'wag'] }), makeCat('mochi', { pose: 'hugging', face: 'happy', sx: 0.78, x: 350, y: 690, motions: ['breathe', 'wag'] })]) },
  { id: 'shock', name: 'Shocked', make: () => makeProject('Shocked cat', [makeCat('inky', { pose: 'cheering', face: 'shocked', eyes: { size: 1.12 }, motions: ['shake'] })]) },
  { id: 'sleepy', name: 'Sleepy', make: () => { const c = makeCat('pebble', { pose: 'sleeping', y: 600, motions: ['breathe'] }); return makeProject('Sleepy cat', [makeProp('cushion', undefined, { x: 560, y: 905, sx: 1.12, sy: 1.12 }), c]); } },
  { id: 'wave', name: 'Waving', make: () => makeProject('Waving cat', [makeCat('biscuit', { pose: 'waving', face: 'happy', motions: ['wave', 'breathe', 'wag'] })]) },
  { id: 'run', name: 'Running', make: () => makeProject('Running cat', [makeCat('tofu', { pose: 'running', face: 'shocked', view: 'front-right', motions: ['run'] })]) },
  { id: 'desk', name: 'Behind a desk', make: () => { const c = makeCat('inky', { pose: 'staring', face: 'bored', y: 640, motions: ['blink', 'breathe'] }); return makeProject('Office cat', [...withProps(c, 'tie'), makeProp('desk', undefined, { x: 540, y: 850, sx: 1.04, sy: 1.04 }), makeProp('mug', undefined, { x: 850, y: 790 })]); } },
];

/** Same scene, one thing different. */
export type Twist = 'cat' | 'expression' | 'prop' | 'background';
export function vary(p: Project, what: Twist, chars: string[], rnd = Math.random): Project {
  const q = structuredClone(p); q.id = uid(); q.updated = Date.now();
  const other = <T,>(all: T[], now?: T) => { const o = all.filter((v) => v !== now); return o[Math.floor(rnd() * o.length)] ?? all[0]; };
  const cats = q.items.filter((i) => i.type === 'cat'), base = p.name.replace(/ \([^)]*\)$/, '');
  if (what === 'cat') { const used = new Set(cats.map((c) => c.char)); for (const c of cats) { c.char = other(chars.filter((x) => !used.has(x)).length ? chars.filter((x) => !used.has(x)) : chars, c.char); used.add(c.char); for (const part of c.parts) delete part.paint; } }
  if (what === 'expression') for (const c of cats) c.face = other((Object.keys(FACE_NAMES) as Face[]).filter((f) => f !== 'asleep'), c.face);
  if (what === 'background') { const bgs = ['#ffffff', '#ffd9e2', '#d5ecff', '#e2f3cd', '#fff0b8', '#e4dcff', '#ffd9b8']; q.bg = { ...q.bg, type: 'color', a: other(bgs, q.bg.type === 'color' ? q.bg.a : undefined) }; }
  if (what === 'prop') {
    const held = q.items.find((i): i is Prop => i.type === 'prop' && !!propById[i.asset] && propById[i.asset].group !== 'scene'), g = held ? propById[held.asset].group : 'wear', on = held && propById[held.asset].on;
    const next = other(Object.values(propById).filter((s) => s.group === g && (!on || s.on === on)).map((s) => s.id), held?.asset);
    if (held) { held.asset = next; held.color = propById[next].color; held.layer = propById[next].layer; delete held.paint; if (propById[next].label) held.text ??= 'feed me'; } else if (cats[0]) q.items.push(makeProp(next, cats[0]));
  }
  const c0 = cats[0]; q.name = `${base} (${what === 'cat' && c0 ? (catById[c0.char]?.name ?? 'new cat') : what === 'expression' && c0 ? FACE_NAMES[c0.face].toLowerCase() : what === 'prop' ? 'new prop' : 'new background'})`;
  return q;
}
export const clampSize = (n: number) => min(4096, max(64, round(n) || 1080));
