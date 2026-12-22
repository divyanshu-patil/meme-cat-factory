// The editable meme: its data, poses, motions and keyframes. No DOM here, so it can be tested on its own.
import { type BodySlot, type Eyes, type Face, HEAD_SLOTS, SLOTS, type Slot, VIEWS, type View, catById, onHead, plainEyes } from './art/cats.ts';
import { type Layer, propById } from './art/props.ts';
import { REAL, baseOf, isReal, realPart } from './art/real.ts';
import type { Sound } from './audio.ts';
import type { Crunch } from './pixels.ts';
const { PI, abs, cos, max, min, round, sin } = Math;

// ---------- data ----------
export interface Xf { x: number; y: number; rot: number; sx: number; sy: number; flip?: boolean }
export interface Key { t: number; x: number; y: number; rot: number; sx: number; sy: number }
/** A retouched picture that replaces the drawn one */
export interface Paint { asset: string; px: number; py: number; res: number }
export interface Part extends Xf { id: string; slot: Slot; /** the cat this part's artwork comes from, when it isn't this cat's own */ from?: string; bend: number; hidden?: boolean; locked?: boolean; keys?: Key[]; paint?: Record<string, Paint> }
export interface Motion { id: MotionId; speed: number; amount: number }
interface Base extends Xf { id: string; /** 0 to 1, for the whole thing as one picture */ opacity?: number; /** items with the same one are picked up together */ group?: string; /** casts a floor shadow: cats do unless this is off, props only when it is on */ grounded?: boolean; hidden?: boolean; locked?: boolean; keys?: Key[]; motions?: Motion[]; /** in order of time */ changes?: Change[] }
/** What an object turns into at a moment, and stays until something else changes it. Before the first one it is simply itself. */
export interface Change { t: number; face?: Face; /** with a face: its own eyes and mouth */ eyes?: Eyes; /** where the head turns; null is the way the body faces */ look?: View | null; text?: string; hidden?: boolean; /** springs into view */ pop?: boolean }
export interface Body { head: number; bellyW: number; bellyH: number; paws: number; tail: number }
export interface Cat extends Base { type: 'cat'; char: string; view: View; /** where the head is turned, when not the same way as the body */ look?: View; face: Face; eyes: Eyes; body: Body; /** how the pose tilts and squashes the whole body; the belly's own numbers move only the belly */ lean: Xf; parts: Part[]; motions: Motion[]; pose?: string }
export interface Prop extends Base { type: 'prop'; asset: string; name?: string; color?: string; text?: string; attach?: { cat: string; part: string }; layer?: Layer; paint?: Record<string, Paint> }
export interface Caption extends Base { type: 'text'; text: string; font: string; size: number; align: 'left' | 'center' | 'right'; color: string; outline: number; outlineColor: string; caps?: boolean; /** wrap to this width; 0 or missing keeps typed line breaks only */ wrap?: number; /** highlight behind the words */ box?: string }
export type ShapeKind = 'rect' | 'ellipse' | 'bubble' | 'arrow' | 'line';
export interface Figure extends Base { type: 'shape'; kind: ShapeKind; w: number; h: number; fill?: string; stroke: string; strokeW: number; radius: number; opacity: number; text?: string; textColor: string }
/** A layer that degrades what is under it. Everything above it stays sharp. `one` limits it to a single object. */
export interface LowRes extends Base, Crunch { type: 'lowres'; one?: string; /** makes it a blur layer instead: how far it spreads, in canvas pixels */ blur?: number }
export type Item = Cat | Prop | Caption | Figure | LowRes;
export interface Backdrop { type: 'color' | 'gradient' | 'image' | 'none'; a: string; b: string; angle: number; image?: string }
export interface Project {
  id: string; name: string; w: number; h: number; bg: Backdrop;
  shadow: { on: boolean; opacity: number; size: number; blur: number };
  items: Item[]; animated: boolean; duration: number; loop: boolean; updated: number; /** format, see `upgrade` */ v?: number;
  /** a frame-by-frame video; the frame being edited shares `items` and `bg` with the project, see `pin` */ frames?: Shot[]; frame?: string; /** plays the frames */ filmed?: boolean;
  sound?: Sound;
}
/** One picture in a frame-by-frame video. `rev` changes whenever the picture does. */
export interface Shot { id: string; secs: number; items: Item[]; bg: Backdrop; rev: number }

export const FACE_NAMES: Record<Face, string> = { blank: 'Blank', happy: 'Happy', sad: 'Sad', embarrassed: 'Embarrassed', angry: 'Angry', confused: 'Confused', sleepy: 'Sleepy', shocked: 'Shocked', bored: 'Bored', asleep: 'Asleep' };
export const VIEW_NAMES: Record<View, string> = { front: 'Front', 'front-left': 'Three-quarter left', 'front-right': 'Three-quarter right', left: 'Side left', right: 'Side right', rear: 'Behind' };
export const SLOT_NAMES: Record<Slot, string> = { head: 'Head', torso: 'Belly', armL: 'Left paw', armR: 'Right paw', footL: 'Left foot', footR: 'Right foot', tail: 'Tail', earL: 'Left ear', earR: 'Right ear', eyeL: 'Left eye', eyeR: 'Right eye', mouth: 'Mouth', nose: 'Nose' };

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
const JOINTS: Record<BodySlot, [number, number, number]> = { torso: [0, 0, 0], head: [0, -128, 14], armL: [-128, -62, 58], armR: [128, -62, 58], footL: [-92, 205, 70], footR: [92, 205, 70], tail: [0, 130, -120] };
/** Lowest point of a standing cat, where its shadow falls and squashes are anchored. */
export const GROUND = 282;
export function joint(slot: Slot, view: View): [number, number] {
  const a = VIEWS[view], [x, y, z] = JOINTS[slot as BodySlot] ?? [0, 0, 0];
  return [x * cos(a) + z * sin(a) + (slot === 'tail' && view === 'front' ? 64 : 0), y];
}
/** Back to front. Photoreal cats have separate ears, eyes and muzzle around the head. */
export function restOrder(view: View, real = false): Slot[] {
  // their paws are cut flat at the top, so the belly covers them
  if (real) return [...restOrder(view).filter((s) => s === 'tail' && view !== 'rear'), ...restOrder(view).filter((s) => s.startsWith('foot')), ...restOrder(view).filter((s) => !s.startsWith('foot') && (s !== 'tail' || view === 'rear'))].flatMap((s): Slot[] => (s !== 'head' ? [s] : view === 'left' ? ['earL', 'head', 'earR', 'eyeL', 'eyeR', 'mouth', 'nose'] : view === 'right' ? ['earR', 'head', 'earL', 'eyeR', 'eyeL', 'mouth', 'nose'] : ['earL', 'earR', 'head', 'eyeL', 'eyeR', 'mouth', 'nose']));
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
/** The angle a part rests at before any posing. */
export const restRot = (cat: Cat, q: Part) => (isReal(cat.char) ? (realPart(q.from ?? baseOf(cat.char), q.slot, cat.view)?.lean ?? 0) : rest(q.slot, cat.view).rot);
/** The angle a part is seen from: the head and face can turn away from the body. */
export const facing = (cat: Cat, slot: Slot): View => (cat.look && (slot === 'head' || onHead(slot)) ? cat.look : cat.view);
/** The cat as this part sees it. */
export const turned = (cat: Cat, slot: Slot): Cat => (facing(cat, slot) === cat.view ? cat : { ...cat, view: facing(cat, slot), look: undefined });
/** Parts that swing from a joint when dragged. */
export const isLimb = (s: Slot) => s !== 'head' && s !== 'torso' && s !== 'mouth' && s !== 'nose' && !s.startsWith('eye');

// ---------- poses ----------
export interface PosePart { x?: number; y?: number; rot?: number; sx?: number; sy?: number; bend?: number }
/** Without a `lean`, whatever the pose does to the torso carries the whole body. */
export interface Pose { id: string; name: string; parts: Partial<Record<Slot, PosePart>>; lean?: PosePart; front?: Slot[]; order?: Slot[]; face?: Face; custom?: boolean }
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
  for (const p of cat.parts) if (!p.locked) Object.assign(p, { x: 0, y: 0, rot: 0, sx: 1, sy: 1, bend: 0 }, p.slot === 'torso' && !pose.lean ? {} : pose.parts[p.slot]);
  cat.lean = xf(pose.lean ?? pose.parts.torso);
  const base = restOrder(cat.view, isReal(cat.char)), order = pose.order ?? [...base.filter((s) => !pose.front?.includes(s)), ...(pose.front ?? [])];
  // photoreal paws are shorter, so a paw over the eyes starts higher up
  if (isReal(cat.char)) for (const p of cat.parts) if (!p.locked && p.slot.startsWith('arm') && abs(p.rot) > 160) { p.y -= 74; p.sy *= 1.08; }
  const rank = (s: Slot) => { const i = order.indexOf(s); return i >= 0 ? i : order.indexOf('head') + (s.startsWith('ear') ? -0.5 : 0.5); }; // poses saved from a cat without separate ears and eyes
  cat.parts.sort((a, b) => rank(a.slot) - rank(b.slot));
  if (pose.face) cat.face = pose.face;
  cat.pose = pose.id;
  // whatever a paw is holding stays upright when the paw moves
  for (const q of props) { const p = q.attach?.cat === cat.id && cat.parts.find((o) => o.id === q.attach!.part); if (p && isLimb(p.slot)) q.rot -= p.rot - before.get(p.id)!; }
}
export function poseFrom(cat: Cat, name: string): Pose {
  const parts: Pose['parts'] = {}; for (const p of [...cat.parts].reverse()) parts[p.slot] = { x: p.x, y: p.y, rot: p.rot, sx: p.sx, sy: p.sy, bend: p.bend };
  return { id: 'pose-' + uid(), name, parts, lean: { ...cat.lean }, order: [...new Set(cat.parts.map((p) => p.slot))], face: cat.face, custom: true };
}

// ---------- motions ----------
interface Delta { x: number; y: number; rot: number; sx: number; sy: number; bend: number }
export interface Frame { root: Delta; parts: Record<Slot, Delta>; shut: boolean; mouth: boolean; tears: number | null; look?: View }
const zero = (): Delta => ({ x: 0, y: 0, rot: 0, sx: 1, sy: 1, bend: 0 });
interface MotionSpec { name: string; /** cycles per second at speed 1 */ rate: number; /** needs a cat's body parts */ cat?: boolean; run: (p: number, a: number, f: Frame, info: { rot: (s: Slot) => number; secs: number }) => void }
const wave = (p: number) => sin(p * 2 * PI);
export const MOTIONS = {
  breathe: { name: 'Breathing', rate: 0.4, run: (p, a, f) => { const w = wave(p) * a; f.root.sy *= 1 + w * 0.008; f.parts.torso.sy *= 1 + w * 0.024; f.parts.torso.sx *= 1 + w * 0.012; f.parts.head.y -= w * 3; } },
  blink: { name: 'Blink', rate: 0.4, cat: true, run: (p, _a, f, { secs }) => { if (p > 0.5 && p < 0.5 + 0.15 / secs) f.shut = true; } },
  look: { name: 'Turn head', rate: 0.3, cat: true, run: (p, _a, f) => { f.look = (['front', 'front-left', 'left', 'front-left', 'front', 'front-right', 'right', 'front-right'] as const)[Math.floor(p * 8) % 8]; } },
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
  const f: Frame = { root: zero(), parts: Object.fromEntries([...SLOTS, ...HEAD_SLOTS].map((s) => [s, zero()])) as Record<Slot, Delta>, shut: false, mouth: false, tears: null };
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

// ---------- frames ----------
/** Makes the frame being edited and the canvas one and the same. */
export function pin(p: Project): Project { const f = p.frames?.find((o) => o.id === p.frame) ?? p.frames?.[0]; if (f) { p.frame = f.id; f.items = p.items; f.bg = p.bg; } return p; }
/** Every canvas in the project: its frames, or just the one. */
export const canvases = (p: Project): { items: Item[]; bg: Backdrop; rev?: number }[] => (p.frames?.length ? p.frames : [p]);
export const newFrame = (p: Project, secs = 0.3): Shot => ({ id: uid(), secs, items: structuredClone(p.items), bg: structuredClone(p.bg), rev: Date.now() });
export const FRAME_SECS = [0.05, 5] as const;
/** How long the video runs. */
export const lengthOf = (p: Project) => (p.filmed && p.frames ? p.frames.reduce((s, f) => s + f.secs, 0) : p.duration);
export const startOf = (p: Project, id = p.frame) => { let t = 0; for (const f of p.frames ?? []) { if (f.id === id) return t; t += f.secs; } return 0; };
export function shotAt(p: Project, t: number): Shot { const l = p.frames!; let i = 0; for (let end = l[0].secs; i < l.length - 1 && t >= end - 1e-6; end += l[++i].secs); return l[i]; }
export const showFrame = (p: Project, f: Shot): Project => ({ ...p, frame: f.id, items: f.items, bg: f.bg });
/** How long each frame shows in a GIF, in hundredths of a second, without the rounding adding up. */
export const shotDelays = (secs: number[]) => { let t = 0; return secs.map((s) => { const a = round(t * 100); t += s; return max(2, round(t * 100) - a); }); };

// ---------- the project at one moment ----------
const POP = 0.34, spring = (u: number) => (u >= 1 ? 1 : 1 + 2.9 * (u - 1) ** 3 + 1.9 * (u - 1) ** 2);
function become(o: Item, t: number, calm?: boolean): Item {
  if (!o.changes?.length) return o; const out = { ...o, changes: undefined } as Item; let k = 1;
  for (const c of o.changes) {
    if (c.t > t + 1e-6) break;
    if (out.type === 'cat') { if (c.face) { out.face = c.face; out.eyes = c.eyes ?? plainEyes(out.eyes); } if (c.look !== undefined) out.look = c.look ?? undefined; }
    if (c.text !== undefined && 'text' in out) out.text = c.text;
    if (c.hidden !== undefined) { out.hidden = c.hidden; k = !c.hidden && c.pop && !calm ? spring((t - c.t) / POP) : 1; }
  }
  if (k !== 1) { const grow = <T extends { sx: number; sy: number }>(x: T): T => ({ ...x, sx: x.sx * k || 1e-3, sy: x.sy * k || 1e-3 }); Object.assign(out, grow(out)); out.keys = out.keys?.map(grow); }
  return out;
}
/** The change that decides something at this moment, or nothing when the object itself still does. */
export const ruling = (o: Item, t: number, key: 'face' | 'look' | 'text' | 'hidden') => o.changes?.findLast((c) => c.t <= t + 1e-6 && c[key] !== undefined);
export function addChange(o: Item, t: number, what: Omit<Change, 't'>) {
  const l = (o.changes ??= []), put = (t: number, c: Omit<Change, 't'>) => { const had = l.find((x) => abs(x.t - t) < 0.04); if (had) Object.assign(had, c); else l.push({ t, ...c }); }; t = round(t * 100) / 100;
  if (what.hidden === false && t >= 0.04 && !l.some((c) => c.t < t && c.hidden !== undefined)) put(0, { hidden: true }); // it can't appear unless it was gone
  put(t, what); l.sort((a, b) => a.t - b.t);
}
export interface Moment { t: number; res: number; /** nothing caught halfway into view */ calm?: boolean; /** as posed: no motion, no keyframes */ still?: boolean }
/** What there is to draw at a moment. Safe to apply twice. */
export function now(p: Project, mo: Moment): [Project, Moment] {
  if (p.filmed && p.frames?.length && !mo.still) return [{ ...showFrame(p, shotAt(p, mo.t)), filmed: false }, { ...mo, still: true }];
  if (mo.still || !p.items.some((i) => i.changes?.length)) return [p, mo];
  return [{ ...p, items: p.items.map((i) => become(i, mo.t, mo.calm)) }, mo];
}

// ---------- lining things up ----------
export type Edges = [x0: number, y0: number, x1: number, y1: number];
export type Side = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
export const around = (l: Edges[]): Edges => [min(...l.map((b) => b[0])), min(...l.map((b) => b[1])), max(...l.map((b) => b[2])), max(...l.map((b) => b[3]))];
/** How far a box has to move to line up inside another. */
export function lineUp(b: Edges, to: Edges, side: Side): [number, number] {
  const k = side === 'left' || side === 'right' || side === 'center' ? 0 : 1, d = side === 'left' || side === 'top' ? to[k] - b[k] : side === 'right' || side === 'bottom' ? to[k + 2] - b[k + 2] : (to[k] + to[k + 2] - b[k] - b[k + 2]) / 2; return k ? [0, d] : [d, 0];
}
/** Moves that leave the same gap between neighbours. The outer two stay put. */
export function evenGaps(l: Edges[], axis: 0 | 1): number[] {
  const order = l.map((b, i) => ({ b, i })).sort((p, q) => p.b[axis] + p.b[axis + 2] - q.b[axis] - q.b[axis + 2]), first = order[0].b, last = order[order.length - 1].b, gap = (last[axis + 2] - first[axis] - l.reduce((s, b) => s + b[axis + 2] - b[axis], 0)) / (l.length - 1), out = l.map(() => 0);
  let at = first[axis]; for (const { b, i } of order) { out[i] = at - b[axis]; at += b[axis + 2] - b[axis] + gap; } return out;
}

// ---------- making things ----------
export const EYES: Eyes = { size: 1, pupil: 1, cross: 0, gazeX: 0, gazeY: 0 };
export const BODY: Body = { head: 1, bellyW: 1, bellyH: 1, paws: 1, tail: 1 };
export function makeCat(char: string, o: { pose?: string; face?: Face; view?: View; body?: Partial<Body>; eyes?: Partial<Eyes>; motions?: MotionId[] } & Partial<Xf> = {}): Cat {
  const view = o.view ?? 'front';
  const cat: Cat = { type: 'cat', id: uid(), char, view, face: 'blank', eyes: { ...EYES, ...o.eyes }, body: { ...BODY, ...o.body }, lean: xf(), ...xf({ x: o.x ?? 540, y: o.y ?? 690, rot: o.rot ?? 0, sx: o.sx ?? 1, sy: o.sy ?? o.sx ?? 1 }), flip: o.flip,
    parts: restOrder(view, isReal(char)).map((slot) => ({ id: uid(), slot, bend: 0, ...xf() })), motions: (o.motions ?? []).map((id) => ({ id, speed: 1, amount: 1 })) };
  applyPose(cat, POSES.find((p) => p.id === (o.pose ?? 'staring'))!);
  if (o.face) cat.face = o.face; return cat;
}
export const catName = (char: string) => REAL.find((c) => c.id === char)?.name ?? catById[char]?.name;
/** Same pose and place, another cat. Ears, eyes and muzzle come and go with the kind of cat. */
export function recast(c: Cat, char: string) {
  c.char = char; const real = isReal(char); for (const q of c.parts) delete q.from;
  if (!real) c.parts = c.parts.filter((q) => !onHead(q.slot));
  else if (!c.parts.some((q) => onHead(q.slot))) { const order = restOrder(c.view, true), h = c.parts.findIndex((q) => q.slot === 'head'), extra = (l: Slot[]) => l.filter(onHead).map((slot): Part => ({ id: uid(), slot, bend: 0, ...xf() })); if (h >= 0) c.parts.splice(h, 1, ...extra(order.slice(0, order.indexOf('head'))), c.parts[h], ...extra(order.slice(order.indexOf('head')))); }
}
/** A prop placed where that kind of prop belongs on the cat (or free on the canvas). */
export function makeProp(asset: string, cat?: Cat, o: Partial<Prop> = {}): Prop {
  const s = propById[asset], p: Prop = { type: 'prop', id: uid(), asset, color: s?.color, layer: s?.layer, ...xf({ x: 540, y: s?.group === 'scene' ? 820 : 560 }), ...(s?.label ? { text: 'feed me' } : {}) };
  const part = cat && s?.on && cat.parts.find((q) => q.slot === s.on);
  if (cat && part && s) { p.attach = { cat: cat.id, part: part.id }; const [x, y] = s.at ?? [0, 0], small = !s.fit && isReal(cat.char) && isLimb(part.slot), k = small ? 0.74 : 1, size = small ? 0.86 : 1; /* photoreal paws are smaller */ if (small && s.label) p.layer = 'top'; Object.assign(p, xf({ sx: size, sy: size, x: x * k + (small && s.label ? 40 : 0), y: y * k, rot: s.group === 'hold' && isLimb(part.slot) ? -part.rot - restRot(cat, part) : 0 })); }
  return Object.assign(p, o);
}
/** The same prop, loose on the canvas at a chosen spot. */
export const propAt = (asset: string, { x, y }: { x: number; y: number }): Prop => makeProp(asset, undefined, { x, y });
export const makeText = (text: string, o: Partial<Caption> = {}): Caption => ({ type: 'text', id: uid(), text, font: 'Impact', size: 96, align: 'center', color: '#ffffff', outline: 10, outlineColor: '#1c1722', ...xf({ x: 540, y: 110 }), ...o });
export const TEXT_STYLES: Record<string, Partial<Caption>> = {
  'Classic meme': { font: 'Impact', color: '#ffffff', outline: 12, outlineColor: '#000000', caps: true, box: undefined, align: 'center' },
  'Plain caption': { font: 'Helvetica Neue', color: '#17131f', outline: 0, caps: false, box: undefined },
  Label: { font: 'Arial Rounded MT Bold', color: '#ffffff', outline: 9, outlineColor: '#17131f', caps: false, box: undefined },
  Highlight: { font: 'Helvetica Neue', color: '#17131f', outline: 0, caps: false, box: '#ffffff' },
};
export const makeShape = (kind: ShapeKind, o: Partial<Figure> = {}): Figure => ({ type: 'shape', id: uid(), kind, w: 420, h: kind === 'line' || kind === 'arrow' ? 60 : kind === 'bubble' ? 250 : 280, fill: kind === 'bubble' ? '#ffffff' : kind === 'line' || kind === 'arrow' ? undefined : '#221b31', stroke: kind === 'arrow' || kind === 'line' ? '#e03131' : '#17131f', strokeW: kind === 'rect' || kind === 'ellipse' ? 0 : kind === 'bubble' ? 7 : 18, radius: 0, opacity: 1, textColor: kind === 'bubble' ? '#17131f' : '#ffffff', ...(kind === 'bubble' ? { text: 'feed me' } : {}), ...xf({ x: 540, y: 300 }), ...o });
export const makeLowRes = (o: Partial<LowRes> = {}): LowRes => ({ type: 'lowres', id: uid(), detail: 220, jpeg: 0.45, fry: 0, colors: 0, noise: 0.05, smooth: true, ...xf(), ...o });
export const makeBlur = (o: Partial<LowRes> = {}): LowRes => makeLowRes({ jpeg: 0, noise: 0, blur: 14, ...o });
export const blankProject = () => makeProject('Untitled meme', []);
export const CRUNCHES: Record<string, Partial<Crunch>> = {
  'Bad JPEG': { detail: 240, jpeg: 0.55, fry: 0, colors: 0, noise: 0, smooth: true },
  'Deep fried': { detail: 340, jpeg: 0.7, fry: 0.85, colors: 0.35, noise: 0.35, smooth: true },
  'Reposted 100 times': { detail: 130, jpeg: 0.75, fry: 0.22, colors: 0.15, noise: 0.12, smooth: true },
  'Old phone': { detail: 170, jpeg: 0.3, fry: 0.12, colors: 0.25, noise: 0.28, smooth: true },
  Pixels: { detail: 64, jpeg: 0, fry: 0.1, colors: 0.4, noise: 0, smooth: false },
};
export function makeProject(name: string, items: Item[], o: Partial<Project> = {}): Project {
  return { id: uid(), name, w: 1080, h: 1080, bg: { type: 'color', a: '#ffffff', b: '#cfe3ff', angle: 90 }, shadow: { on: true, opacity: 0.28, size: 1, blur: 0.7 }, items, animated: false, duration: 3, loop: true, updated: Date.now(), v: 2, ...o };
}

export interface Template { id: string; name: string; make: () => Project; custom?: boolean; /** a complete meme layout rather than one cat */ full?: boolean }
const withProps = (cat: Cat, ...ids: (string | Prop)[]): Item[] => [cat, ...ids.map((p) => (typeof p === 'string' ? makeProp(p, cat) : p))];
export const TEMPLATES: Template[] = [
  { id: 'stare', name: 'Staring at camera', make: () => makeProject('Staring cat', [makeCat('cream', { sx: 1.55, y: 1010, eyes: { size: 1.12 }, motions: ['breathe', 'blink'] })]) },
  { id: 'chonk', name: 'Very large belly', make: () => makeProject('Large belly', [makeCat('silver', { pose: 'sitting', face: 'bored', body: { bellyW: 1.55, bellyH: 1.16, head: 0.84 }, y: 700, motions: ['jiggle', 'blink'] })]) },
  { id: 'snack', name: 'Holding food', make: () => { const c = makeCat('ginger', { pose: 'eating', face: 'happy', motions: ['breathe', 'nod'] }); return makeProject('Snack time', withProps(c, 'pizza')); } },
  { id: 'work', name: 'Glasses and laptop', make: () => { const c = makeCat('tabby', { pose: 'holding', face: 'bored', motions: ['breathe', 'blink'] }); return makeProject('Working cat', withProps(c, 'glasses', 'laptop')); } },
  { id: 'hug', name: 'Two cats hugging', make: () => makeProject('Cat hug', [makeCat('tuxedo', { pose: 'hugging', face: 'happy', sx: 0.78, x: 730, y: 690, flip: true, motions: ['breathe', 'wag'] }), makeCat('cream', { pose: 'hugging', face: 'happy', sx: 0.78, x: 350, y: 690, motions: ['breathe', 'wag'] })]) },
  { id: 'shock', name: 'Shocked', make: () => makeProject('Shocked cat', [makeCat('tuxedo', { pose: 'cheering', face: 'shocked', eyes: { size: 1.12 }, motions: ['shake'] })]) },
  { id: 'sleepy', name: 'Sleepy', make: () => { const c = makeCat('silver', { pose: 'sleeping', y: 600, motions: ['breathe'] }); return makeProject('Sleepy cat', [makeProp('cushion', undefined, { x: 560, y: 905, sx: 1.12, sy: 1.12 }), c]); } },
  { id: 'wave', name: 'Waving', make: () => makeProject('Waving cat', [makeCat('ginger', { pose: 'waving', face: 'happy', motions: ['wave', 'breathe', 'wag'] })]) },
  { id: 'run', name: 'Running', make: () => makeProject('Running cat', [makeCat('tabby', { pose: 'running', face: 'shocked', view: 'front-right', motions: ['run'] })]) },
  { id: 'desk', name: 'Behind a desk', make: () => { const c = makeCat('tuxedo', { pose: 'staring', face: 'bored', y: 640, motions: ['blink', 'breathe'] }); return makeProject('Office cat', [...withProps(c, 'tie'), makeProp('desk', undefined, { x: 540, y: 850, sx: 1.04, sy: 1.04 }), makeProp('mug', undefined, { x: 850, y: 790 })]); } },
  { id: 'topbottom', full: true, name: 'Top and bottom text', make: () => makeProject('Top and bottom text', [makeCat('silver', { pose: 'sitting', face: 'bored', y: 660, sx: 0.98, motions: ['breathe', 'blink'] }), makeText('one does not simply', { y: 88, size: 104, wrap: 1000, ...TEXT_STYLES['Classic meme'] }), makeText('skip second breakfast', { y: 996, size: 90, wrap: 1000, ...TEXT_STYLES['Classic meme'] })], { bg: { type: 'gradient', a: '#8fb0d9', b: '#dbe7f5', angle: 90 } }) },
  { id: 'captionbar', full: true, name: 'Caption on top', make: () => makeProject('Caption on top', [makeShape('rect', { x: 540, y: 135, w: 1080, h: 270, fill: '#ffffff' }), makeText('me at 3am after hearing\none (1) snack wrapper', { x: 540, y: 135, size: 74, wrap: 1000, ...TEXT_STYLES['Plain caption'] }), makeCat('ginger', { pose: 'staring', face: 'shocked', eyes: { size: 1.12 }, sx: 1.12, y: 930, motions: ['breathe'] })], { h: 1350, bg: { type: 'color', a: '#ffd9e2', b: '#ffffff', angle: 90 } }) },
  { id: 'noyes', full: true, name: 'No thanks, yes please', make: () => { const line = (o: Partial<Figure>) => makeShape('rect', { fill: '#17131f', ...o }), t = (text: string, y: number) => makeText(text, { x: 810, y, size: 72, wrap: 480, ...TEXT_STYLES['Plain caption'] }); return makeProject('No thanks, yes please', [makeShape('rect', { x: 270, y: 270, w: 540, h: 540, fill: '#ffd9b8' }), makeShape('rect', { x: 270, y: 810, w: 540, h: 540, fill: '#d5ecff' }), makeCat('cream', { pose: 'covering', sx: 0.54, x: 265, y: 350 }), makeCat('cream', { pose: 'pointing', face: 'happy', sx: 0.54, x: 245, y: 890, motions: ['nod'] }), t('the expensive cat bed', 270), t('the box it came in', 810), line({ x: 540, y: 540, w: 1080, h: 8 }), line({ x: 540, y: 540, w: 8, h: 1080 })], { shadow: { on: false, opacity: 0.28, size: 1, blur: 0.7 } }); } },
  { id: 'mealsome', full: true, name: 'Me / also me', make: () => makeProject('Me, also me', [makeShape('rect', { x: 270, y: 540, w: 540, h: 1080, fill: '#e2f3cd' }), makeShape('rect', { x: 810, y: 540, w: 540, h: 1080, fill: '#e4dcff' }), makeCat('tabby', { pose: 'cheering', face: 'happy', sx: 0.62, x: 270, y: 700, motions: ['jump'] }), makeCat('tabby', { pose: 'sleeping', sx: 0.62, x: 830, y: 680, motions: ['breathe'] }), makeText('me: early night tonight', { x: 270, y: 130, size: 58, wrap: 490, ...TEXT_STYLES['Plain caption'] }), makeText('also me, at noon', { x: 810, y: 130, size: 58, wrap: 490, ...TEXT_STYLES['Plain caption'] })]) },
  { id: 'steps', full: true, name: 'It gets worse', make: () => { const faces: [Face, string, string, string][] = [['blank', 'staring', 'one treat', '#e8f1fb'], ['confused', 'thinking', 'two treats', '#d9f0d3'], ['shocked', 'cheering', 'the whole bag', '#ffe9a8'], ['happy', 'dancing', 'the bag itself', '#ffc2cf']]; return makeProject('It gets worse', faces.flatMap(([face, pose, text, fill], i) => [makeShape('rect', { x: 540, y: 168.75 + i * 337.5, w: 1080, h: 338, fill }), makeText(text, { x: 300, y: 168 + i * 337.5, size: 66, wrap: 520, ...TEXT_STYLES['Plain caption'] }), makeCat('ginger', { pose, face, sx: 0.35, x: 800, y: 220 + i * 337.5 })]), { h: 1350, shadow: { on: false, opacity: 0.28, size: 1, blur: 0.7 } }); } },
  { id: 'labels', full: true, name: 'Labelled cats', make: () => makeProject('Labelled cats', [makeCat('tuxedo', { pose: 'hugging', face: 'happy', sx: 0.78, x: 730, y: 690, flip: true, motions: ['breathe'] }), makeCat('cream', { pose: 'hugging', face: 'happy', sx: 0.78, x: 350, y: 690, motions: ['breathe'] }), makeText('me', { x: 300, y: 760, size: 82, ...TEXT_STYLES.Label }), makeText('naps', { x: 800, y: 760, size: 82, ...TEXT_STYLES.Label })]) },
  { id: 'speech', full: true, name: 'Speech bubble', make: () => makeProject('Speech bubble', [makeCat('tuxedo', { pose: 'shrugging', face: 'confused', sx: 0.8, x: 400, y: 790, motions: ['breathe', 'blink'] }), makeShape('bubble', { x: 735, y: 215, w: 600, h: 300, text: 'it was like that when I got here' })], { bg: { type: 'color', a: '#fff0b8', b: '#ffffff', angle: 90 } }) },
  { id: 'news', full: true, name: 'Breaking news', make: () => { const c = makeCat('silver', { pose: 'holding', face: 'blank', y: 560, sx: 0.92, motions: ['blink', 'meow'] }); return makeProject('Breaking news', [...withProps(c, 'tie'), makeShape('rect', { x: 540, y: 900, w: 1080, h: 360, fill: '#ffffff' }), makeShape('rect', { x: 290, y: 750, w: 580, h: 96, fill: '#d6293e', text: 'BREAKING NEWS' }), makeText('local cat has not eaten in twelve minutes', { x: 540, y: 925, size: 78, wrap: 1000, ...TEXT_STYLES['Plain caption'] })], { bg: { type: 'gradient', a: '#28437e', b: '#7fa3dc', angle: 90 } }); } },
  { id: 'fried', full: true, name: 'Deep-fried stare', make: () => makeProject('Deep-fried stare', [makeCat('ginger', { sx: 1.95, y: 1230, eyes: { size: 1.3, pupil: 0.45, cross: 0.35 } }), makeText('h', { y: 930, size: 210, ...TEXT_STYLES['Classic meme'], caps: false }), makeLowRes(CRUNCHES['Deep fried'])], { bg: { type: 'color', a: '#ffd58a', b: '#ffffff', angle: 90 } }) },
];

/** Same scene, one thing different. */
export type Twist = 'cat' | 'expression' | 'prop' | 'background';
export function vary(p: Project, what: Twist, chars: string[], rnd = Math.random): Project {
  const q = structuredClone(p); q.id = uid(); q.updated = Date.now();
  const other = <T,>(all: T[], now?: T) => { const o = all.filter((v) => v !== now); return o[Math.floor(rnd() * o.length)] ?? all[0]; };
  const cats = q.items.filter((i) => i.type === 'cat'), base = p.name.replace(/ \([^)]*\)$/, '');
  if (what === 'cat') { const used = new Set(cats.map((c) => c.char)); for (const c of cats) { recast(c, other(chars.filter((x) => !used.has(x)).length ? chars.filter((x) => !used.has(x)) : chars, c.char)); used.add(c.char); } }
  if (what === 'expression') for (const c of cats) c.face = other((Object.keys(FACE_NAMES) as Face[]).filter((f) => f !== 'asleep'), c.face);
  if (what === 'background') { const bgs = ['#ffffff', '#ffd9e2', '#d5ecff', '#e2f3cd', '#fff0b8', '#e4dcff', '#ffd9b8']; q.bg = { ...q.bg, type: 'color', a: other(bgs, q.bg.type === 'color' ? q.bg.a : undefined) }; }
  if (what === 'prop') {
    const held = q.items.find((i): i is Prop => i.type === 'prop' && !!propById[i.asset] && propById[i.asset].group !== 'scene'), g = held ? propById[held.asset].group : 'wear', on = held && propById[held.asset].on;
    const next = other(Object.values(propById).filter((s) => s.group === g && (!on || s.on === on)).map((s) => s.id), held?.asset);
    if (held) { held.asset = next; held.color = propById[next].color; held.layer = propById[next].layer; delete held.paint; if (propById[next].label) held.text ??= 'feed me'; } else if (cats[0]) q.items.push(makeProp(next, cats[0]));
  }
  const c0 = cats[0]; q.name = `${base} (${what === 'cat' && c0 ? (catName(c0.char) ?? 'new cat') : what === 'expression' && c0 ? FACE_NAMES[c0.face].toLowerCase() : what === 'prop' ? 'new prop' : 'new background'})`;
  return q;
}
/** What should differ between versions. Whatever is left empty stays as it is. */
export interface Picks { cats: string[]; faces: { id: string; name: string; face: Face; eyes?: Eyes }[]; /** one version each; a | moves on to the next caption down */ words: string[]; colours: string[]; props: string[] }
export const VERSIONS_MAX = 60;
/** Every combination of the picks, in every frame of the meme. `who` is the cat they are about. */
export function versions(p: Project, picks: Picks, who?: string, fit: (c: Cat) => void = () => {}): { total: number; list: { key: string; name: string; project: Project }[] } {
  const or = <T,>(l: T[]): (T | null)[] => (l.length ? l : [null]), base = p.name.replace(/ \([^)]*\)$/, ''), list: { key: string; name: string; project: Project }[] = [], total = [picks.cats, picks.faces, picks.words, picks.colours, picks.props].reduce((n, l) => n * max(1, l.length), 1);
  for (const char of or(picks.cats)) for (const face of or(picks.faces)) for (const words of or(picks.words)) for (const prop of or(picks.props)) for (const colour of or(picks.colours)) {
    if (list.length >= VERSIONS_MAX) return { total, list };
    const q = structuredClone(p), name = [char && catName(char), face?.name, prop && propById[prop].name, words?.slice(0, 28)].filter(Boolean).join(', ') || (colour ? 'Background' : 'As it is'); q.id = uid(); q.updated = Date.now(); q.name = `${base} (${name})`; pin(q); const hat = uid(), caption = uid();
    for (const f of canvases(q)) {
      const c = f.items.find((i): i is Cat => i.id === who && i.type === 'cat');
      if (c && char) recast(c, char); if (c && face) { c.face = face.face; c.eyes = face.eyes ? { ...face.eyes } : plainEyes(c.eyes); } if (c) fit(c);
      if (c && prop) { const spec = propById[prop], n = f.items.findIndex((i) => i.type === 'prop' && i.attach?.cat === c.id && propById[i.asset]?.group === 'wear' && propById[i.asset].on === spec.on), w = makeProp(prop, c, { id: hat }); if (n >= 0) f.items[n] = w; else f.items.push(w); } // takes the place of what it wore there
      if (words) { let l = f.items.filter((i): i is Caption => i.type === 'text').sort((a, b) => a.y - b.y); if (!l.length) f.items.push(...(l = [makeText('', { id: caption, x: p.w / 2, y: p.h * 0.1, wrap: round(p.w * 0.92), ...TEXT_STYLES['Classic meme'] })])); words.split('|').forEach((t, i) => { if (l[i]) { l[i].text = t.trim(); l[i].changes = l[i].changes?.filter((x) => x.text === undefined); } }); }
      if (colour) f.bg = { ...f.bg, type: 'color', a: colour };
    }
    const shot = q.frames?.find((f) => f.id === q.frame); if (shot) { q.items = shot.items; q.bg = shot.bg; } list.push({ key: JSON.stringify([char, face?.id, words, prop, colour]), name, project: q });
  }
  return { total, list };
}
/** Projects saved before low-res became a layer, the belly could move on its own, or (v 2) the nose was separate from the mouth. */
export function upgrade(p: Project): Project {
  for (const c of p.items) if (c.type === 'cat' && !c.lean) { const t = c.parts.find((q) => q.slot === 'torso'); c.lean = xf(t && { x: t.x, y: t.y, rot: t.rot, sx: t.sx, sy: t.sy }); if (t) Object.assign(t, xf()); }
  if ((p.v ?? 1) < 2) { p.v = 2; for (const c of p.items) if (c.type === 'cat') c.parts = c.parts.flatMap((q) => (q.slot === 'mouth' && !c.parts.some((o) => o.slot === 'nose') ? [q, { ...structuredClone(q), id: uid(), slot: 'nose' as const, paint: undefined }] : [q])); }
  const old = p as Project & { crunch?: Crunch & { on: boolean } }; if (old.crunch) { const { on, ...c } = old.crunch; if (on) p.items.push(makeLowRes(c)); delete old.crunch; }
  return pin(p);
}
export const clampSize = (n: number) => min(4096, max(64, round(n) || 1080));
