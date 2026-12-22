// Turns a project at one moment into pictures. The editor, thumbnails and every export share this path.
import { type EyeSpot, type Slot, VIEWS, catById, drawFace, onHead } from './art/cats.ts';
import { JAW, earTurn, paintEye, paintMouth, specOf } from './art/features.ts';
import { type PropSpec, propById } from './art/props.ts';
import type { Ctx } from './art/sdf.ts';
import type { Job } from './art/jobs.ts';
import { UP, baseOf, isReal, realPart } from './art/real.ts';
import { crunch, soften } from './pixels.ts';
import { type Fit, artChanged, facesOf, findPart, known, picture, picturesLoading, tight, viewsOf } from './library.ts';
import { type Caption, type Cat, type Edges, type Figure, type Frame, GROUND, type Item, type LowRes, type Mat, type Moment, type Part, type Project, type Prop, around, at, frameAt, inv, isLimb, joint, mat, mul, facing, now, rest, restOrder, restRot, turned, tween } from './scene.ts';
const { PI, abs, cos, max, min, round, sin } = Math;

export type Box = [x0: number, y0: number, x1: number, y1: number];
export interface Sprite { img: ImageBitmap | OffscreenCanvas; px: number; py: number; res: number; box: Box; eyes?: EyeSpot[] }
export const FULL = 1.6, SMALL = 0.45;

// ---------- sprite cache, filled by a few background workers ----------
const cache = new Map<string, Sprite>(), waiting = new Map<string, Job>(), sent = new Set<string>(), idle: Worker[] = [];
let workers = 0, misses = 0; const MAX = min(4, max(1, (navigator.hardwareConcurrency || 4) - 1));
const keep = (key: string, s: Sprite) => { cache.set(key, s); if (cache.size > 420) cache.delete(cache.keys().next().value!); return s; };
const recall = (key: string) => { const s = cache.get(key); if (s) { cache.delete(key); cache.set(key, s); } return s; };
function pump() {
  while (waiting.size && (idle.length || workers < MAX)) {
    let w = idle.pop();
    if (!w) { w = new Worker(new URL('./art/bake.worker.ts', import.meta.url), { type: 'module' }); workers++; const me = w; me.onmessage = ({ data }: MessageEvent<{ key: string; sprite: Sprite }>) => { sent.delete(data.key); keep(data.key, data.sprite); idle.push(me); artChanged(); pump(); }; }
    const [key, job] = [...waiting].at(-1)!; waiting.delete(key); sent.add(key); w.postMessage({ key, job }); // newest request first: it is what's on screen
  }
}
function baked(job: Job): Sprite | undefined {
  const key = JSON.stringify(job), s = recall(key); if (s) return s;
  misses++; if (!sent.has(key)) { waiting.delete(key); waiting.set(key, job); }
  const rough = job.kind !== 'part' && job.res > SMALL ? baked({ ...job, res: SMALL }) : undefined; pump(); return rough; // big props take seconds, so a coarse one stands in; it still counts as missing, so exports wait
}
/** Draws until every picture it needs has loaded. */
export async function settle(draw: () => void) {
  for (let i = 0; i < 400; i++) { misses = 0; draw(); if (!misses) return; await Promise.all([new Promise((r) => setTimeout(r, 40)), ...picturesLoading()]); }
  throw new Error('Some artwork didn’t load. Reload the page and try again.');
}

/** Draws once and says whether every picture was already there. */
export const ready = (draw: () => void) => { misses = 0; draw(); return !misses; };

export const ctxOf = (c: OffscreenCanvas | HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: false }) as Ctx;
const boxes = new WeakMap<object, Box>();
function fromAsset(id: string, px: number, py: number, res: number): Sprite | undefined {
  const c = picture(id); if (!c) { if (known(id)) misses++; return undefined; }
  let b = boxes.get(c); if (!b) boxes.set(c, (b = tight(c)));
  return { img: c, px, py, res, box: [(b[0] - px) / res, (b[1] - py) / res, (b[2] - px) / res, (b[3] - py) / res] };
}
const tints = new Map<string, OffscreenCanvas>();
function tinted(id: string, c: OffscreenCanvas, color: string) {
  const key = id + color; let t = tints.get(key); if (t) return t;
  t = new OffscreenCanvas(c.width, c.height); const x = ctxOf(t); x.drawImage(c, 0, 0); x.globalCompositeOperation = 'color'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'destination-in'; x.drawImage(c, 0, 0);
  if (tints.size > 12) tints.clear(); tints.set(key, t); return t;
}

/** Retouching belongs to one character, angle and expression, so switching away and back keeps it. */
export const paintKey = (cat: Cat, q: Part) => `${q.from ?? cat.char}|${facing(cat, q.slot)}` + (q.slot === 'head' || onHead(q.slot) ? `|${cat.face}` : '');
export const propPaintKey = (p: Prop, cat?: Cat, slot?: Slot) => (propById[p.asset]?.fit && cat && slot ? `${cat.char}|${facing(cat, slot)}|${slot}` : 'all');
/** The picture for one body part, before any retouching when raw is set. */
export function partSprite(cat: Cat, part: Part, res: number, shut = false, mouth = false, raw = false): (Sprite & { mirror?: boolean }) | undefined {
  const pt = !raw && part.paint?.[paintKey(cat, part)]; if (pt) return fromAsset(pt.asset, pt.px, pt.py, pt.res);
  cat = turned(cat, part.slot); const { slot } = part, { view } = cat, faces = slot === 'head' && (shut || mouth) ? facesOf(cat.char, view) : null;
  const want = shut && faces?.has('blink') ? 'blink' : mouth && faces?.has('meow') ? 'meow' : cat.face, f = findPart(cat.char, slot, view, want, part.from); if (!f) return undefined;
  if ('part' in f) { const p = f.part; if (p.cut && view !== 'rear' && (slot === 'head' || slot === 'mouth' || slot.startsWith('eye'))) return featured(p, slot, cat, shut, mouth); const s = fromAsset(p.asset, p.px, p.py, 1 / p.size); return s && { ...s, mirror: f.mirror }; }
  const base = baked({ kind: 'part', cat: f.cat, slot, view: slot === 'tail' ? 'front' : view, res }); if (!base || slot !== 'head' || view === 'rear') return base;
  const key = `face,${f.cat},${view},${cat.face},${shut},${mouth},${res},${JSON.stringify(cat.eyes)}`;
  const hit = recall(key); if (hit) return hit;
  const c = new OffscreenCanvas(base.img.width, base.img.height), x = ctxOf(c); x.drawImage(base.img, 0, 0); x.translate(base.px, base.py); x.scale(res, res);
  const eyes = drawFace(x, catById[f.cat], view, cat.face, cat.eyes, shut, mouth); return keep(key, { ...base, img: c, eyes });
}
/** A photoreal eye, muzzle or head with the current expression worked into its pixels. */
function featured(p: Fit, slot: Slot, cat: Cat, shut: boolean, mouth: boolean): Sprite | undefined {
  const base = fromAsset(p.asset, p.px, p.py, 1 / p.size); if (!base) return undefined; const { face, view, eyes } = cat, eye = slot.startsWith('eye'), spec = specOf(face);
  if (slot === 'head' ? !spec.blush : eye ? face === 'blank' && !shut && eyes.pupil === 1 && !eyes.cross && !eyes.gazeX && !eyes.gazeY && eyes.lid === undefined && eyes.slant === undefined : face === 'blank' && !mouth && eyes.open === undefined && eyes.smile === undefined) return base;
  const key = `real,${p.asset},${face},${eye ? [shut, eyes.pupil, eyes.cross, eyes.gazeX, eyes.gazeY, eyes.lid, eyes.slant] : [mouth, eyes.open, eyes.smile]}`, hit = recall(key); if (hit) return hit;
  const { img } = base, w = img.width, h = img.height, c = new OffscreenCanvas(w, h + (slot === 'mouth' ? JAW : 0)), x = ctxOf(c), box: Box = [...base.box];
  if (slot === 'head') {
    x.drawImage(img, 0, 0); x.globalCompositeOperation = 'source-atop'; const mid = realPart(p.asset.split('/')[1], 'mouth', view), r = w * 0.13;
    if (mid) for (const s of [-1, 1]) { const cx = p.px + mid.ax / p.size + s * w * (view === 'front' ? 0.3 : 0.27), cy = p.py + mid.ay / p.size - h * 0.02, g = x.createRadialGradient(cx, cy, 2, cx, cy, r); g.addColorStop(0, `rgba(240,84,104,${0.55 * spec.blush!})`); g.addColorStop(1, 'rgba(240,84,104,0)'); x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2); }
  } else {
    const src = ctxOf(img as OffscreenCanvas).getImageData(0, 0, w, h), b = p.cut!.box.map((v) => v * UP), dark = p.asset.startsWith('cats/tuxedo');
    const out = eye ? paintEye(src, { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, rx: (b[2] - b[0]) / 2, ry: (b[3] - b[1]) / 2, side: slot === 'eyeL' ? -1 : 1, lash: dark ? [146, 132, 126] : [38, 24, 22] }, face, eyes, shut) : paintMouth(src, p.px, p.py, view, face, mouth, eyes);
    x.putImageData(new ImageData(out.data as Uint8ClampedArray<ArrayBuffer>, out.width, out.height), 0, 0); if (slot === 'mouth') box[3] += JAW * p.size * 0.6;
  }
  return keep(key, { ...base, img: c, box });
}
/** The picture for a prop. Worn props have one piece per covered body part. */
export function propSprite(p: Prop, res: number, cat?: Cat, slot?: Slot, raw = false): Sprite | undefined {
  const spec = propById[p.asset], pt = !raw && p.paint?.[propPaintKey(p, cat, slot)]; if (pt) return fromAsset(pt.asset, pt.px, pt.py, pt.res);
  const color = p.color ?? spec?.color ?? '#ffffff';
  if (!spec) { const c = picture(p.asset); if (!c) { if (known(p.asset)) misses++; return undefined; } const s = fromAsset(p.asset, c.width / 2, c.height / 2, 1)!; return p.color ? { ...s, img: tinted(p.asset, c, p.color) } : s; }
  if (!spec.fit) return baked({ kind: 'object', prop: p.asset, color, res });
  if (cat) cat = turned(cat, slot ?? spec.on ?? 'torso'); const body = cat && catById[baseOf(cat.char)] ? baseOf(cat.char) : 'mochi';
  return baked({ kind: 'wear', prop: p.asset, cat: body, slot: slot ?? spec.on!, view: cat?.view ?? 'front', color, res });
}

// ---------- drawing ----------
const SLICES = 26;
function put(ctx: Ctx, s: Sprite & { mirror?: boolean }, bend = 0, dir = 1) {
  ctx.save(); ctx.scale(1 / s.res, 1 / s.res); if (s.mirror) ctx.scale(-1, 1);
  const { img, px, py } = s, w = img.width, h = img.height;
  if (abs(bend) < 0.3) ctx.drawImage(img, -px, -py);
  else {
    // bend by turning thin slices a little at a time, walking away from the joint
    const L = dir < 0 ? py : h - py, d = L / SLICES, a = ((s.mirror ? -bend : bend) * PI) / 180 / SLICES, over = min(d, 2 + w * 0.5 * abs(a)); // enough overlap that a sharp bend doesn't fan open
    if (dir < 0) ctx.drawImage(img, 0, py, w, h - py, -px, 0, w, h - py); else ctx.drawImage(img, 0, 0, w, py, -px, -py, w, py);
    for (let i = 0; i < SLICES; i++) {
      ctx.rotate(a);
      if (dir < 0) ctx.drawImage(img, 0, py - (i + 1) * d, w, d + over, -px, -d, w, d + over); else { const y = max(0, py + i * d - over); ctx.drawImage(img, 0, y, w, py + (i + 1) * d - y, -px, y - py - i * d, w, py + (i + 1) * d - y); }
      ctx.translate(0, dir * d);
    }
  }
  ctx.restore();
}
/** Where a point on a straight limb ends up once the limb is bent. */
function bent(bend: number, dir: number, s: Sprite, y: number): Mat {
  if (abs(bend) < 0.3) return [1, 0, 0, 1, 0, 0];
  const d = (dir < 0 ? s.py : s.img.height - s.py) / s.res / SLICES, k = max(0, min(SLICES, round((dir * y) / d))); let m: Mat = [1, 0, 0, 1, 0, 0];
  for (let i = 0; i < k; i++) m = mul(m, mat({ rot: bend / SLICES })), m = mul(m, mat({ y: dir * d }));
  return mul(m, mat({ y: -dir * d * k }));
}

export interface Node { item: Item; part?: Part; slot?: Slot; m: Mat; box: Box; sprite?: Sprite; draw: (ctx: Ctx) => void }
const NOBOX: Box = [-60, -60, 60, 60];
const fontOf = (t: Caption) => t.font.startsWith('font-') ? `400 ${t.size}px "${t.font}", "Arial Black", sans-serif` : `${t.font === 'Impact' ? 400 : 700} ${t.size}px ${t.font === 'Impact' ? 'Impact, "Anton", "Arial Narrow Bold"' : `"${t.font}"`}, "Arial Black", sans-serif`;
const pad = new OffscreenCanvas(1, 1), padCtx = pad.getContext('2d', { willReadFrequently: true }) as unknown as Ctx;

function textNode(t: Caption, m: Mat): Node {
  padCtx.setTransform(1, 0, 0, 1, 0, 0); padCtx.font = fontOf(t); const ls = wrapped(padCtx, (t.caps ? t.text.toUpperCase() : t.text) || ' ', t.wrap || Infinity), w = max(20, ...ls.map((l) => padCtx.measureText(l).width)), lh = t.size * 1.12, h = lh * ls.length, o = max(t.outline / 2, t.box ? t.size * 0.22 : 0);
  return { item: t, m, box: [-w / 2 - o, -h / 2 - o, w / 2 + o, h / 2 + o], draw: (c) => {
    c.save(); c.transform(...m); c.font = fontOf(t); c.textAlign = t.align; c.textBaseline = 'middle'; c.lineJoin = 'round'; const x = t.align === 'left' ? -w / 2 : t.align === 'right' ? w / 2 : 0;
    if (t.box) { c.fillStyle = t.box; const q = t.size * 0.2; ls.forEach((l, i) => { const lw = c.measureText(l).width, x0 = t.align === 'left' ? -w / 2 : t.align === 'right' ? w / 2 - lw : -lw / 2; c.beginPath(); c.roundRect(x0 - q, -h / 2 + lh * i - 1, lw + 2 * q, lh + 2, q * 0.7); c.fill(); }); }
    ls.forEach((l, i) => { const y = -h / 2 + lh * (i + 0.53); if (t.outline) { c.strokeStyle = t.outlineColor; c.lineWidth = t.outline; c.strokeText(l, x, y); } c.fillStyle = t.color; c.fillText(l, x, y); }); c.restore();
  } };
}
function wrapped(c: Ctx, text: string, w: number): string[] {
  const out: string[] = []; for (const para of text.split('\n')) { let line = ''; for (const word of para.split(' ')) { const next = line ? line + ' ' + word : word; if (line && c.measureText(next).width > w) { out.push(line); line = word; } else line = next; } out.push(line); } return out;
}
/** Words sized to fill a space. */
function label(c: Ctx, text: string, [x, y, w, h]: NonNullable<PropSpec['label']>, color = '#2a2430', biggest = 64) {
  c.save(); c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let size = biggest; size >= 10; size -= 3) {
    c.font = `700 ${size}px "Arial Rounded MT Bold", "Marker Felt", "Comic Sans MS", sans-serif`; const out = wrapped(c, text, w);
    if (size > 10 && (out.length * size * 1.12 > h || out.some((l) => c.measureText(l).width > w))) continue;
    out.forEach((l, i) => c.fillText(l, x, y + (i - (out.length - 1) / 2) * size * 1.12)); break;
  }
  c.restore();
}
/** Shapes stretch without stretching their outline or corners. */
function shapeNode(f: Figure, m: Mat): Node {
  const sx = Math.hypot(m[0], m[1]) || 1e-6, sy = Math.hypot(m[2], m[3]) || 1e-6, w = f.w * sx, h = f.h * sy, k = Math.sqrt(sx * sy), s = f.strokeW, line = f.kind === 'line' || f.kind === 'arrow', px = s / 2 / sx, py = s / 2 / sy;
  return { item: f, m, box: [-f.w / 2 - px, -f.h / 2 - py, f.w / 2 + px, f.h / 2 + py + (f.kind === 'bubble' ? (f.h * 0.3) : 0)], draw: (c) => {
    c.save(); c.transform(m[0] / sx, m[1] / sx, m[2] / sy, m[3] / sy, m[4], m[5]); c.globalAlpha *= f.opacity; c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = f.stroke; c.lineWidth = s; c.beginPath();
    if (line) { const head = f.kind === 'arrow' ? min(w * 0.5, s * 2.2 + 14) : 0; c.moveTo(-w / 2, 0); c.lineTo(w / 2 - head * 0.6, 0); c.stroke(); if (head) { c.beginPath(); c.moveTo(w / 2, 0); c.lineTo(w / 2 - head, -head * 0.72); c.lineTo(w / 2 - head, head * 0.72); c.closePath(); c.fillStyle = f.stroke; c.fill(); } c.restore(); return; }
    if (f.kind === 'ellipse') c.ellipse(0, 0, w / 2, h / 2, 0, 0, 7);
    else if (f.kind === 'rect') c.roundRect(-w / 2, -h / 2, w, h, min(f.radius, w / 2, h / 2));
    else { const r = min(w, h) * 0.32, x = w / 2, y = h / 2; c.moveTo(-x + r, -y); c.arcTo(x, -y, x, y, r); c.arcTo(x, y, -x, y, r); c.lineTo(-x + w * 0.38, y); c.quadraticCurveTo(-x + w * 0.24, y + h * 0.1, -x + w * 0.1, y + h * 0.28); c.quadraticCurveTo(-x + w * 0.2, y + h * 0.1, -x + w * 0.21, y); c.arcTo(-x, y, -x, -y, r); c.arcTo(-x, -y, x, -y, r); c.closePath(); }
    if (f.fill) { c.fillStyle = f.fill; c.fill(); } if (s) c.stroke();
    if (f.text) label(c, f.text, [0, 0, w * (f.kind === 'ellipse' ? 0.7 : 0.86) - s, h * (f.kind === 'ellipse' ? 0.66 : 0.8) - s], f.textColor, max(12, min(140, h * 0.62) * min(1, k + 0.2))); c.restore();
  } };
}
function tears(c: Ctx, eyes: EyeSpot[], p: number) {
  for (const e of eyes) for (const [k, dx] of [[0, -0.45], [0.35, 0.4], [0.7, -0.05]]) {
    const q = (p + k) % 1, y = e.y + e.ry * 0.7 + q * q * 190 + q * 30, r = 9 * min(1, q * 6) * (q > 0.85 ? (1 - q) / 0.15 : 1), x = e.x + e.rx * dx; if (r < 0.5) continue;
    const g = c.createLinearGradient(x, y - r * 2, x, y + r); g.addColorStop(0, 'rgba(190,230,255,.5)'); g.addColorStop(1, 'rgba(96,178,240,.95)'); c.fillStyle = g;
    c.beginPath(); c.moveTo(x, y - r * 2.3); c.bezierCurveTo(x + r * 0.4, y - r, x + r, y - r * 0.5, x + r, y); c.arc(x, y, r, 0, PI); c.bezierCurveTo(x - r, y - r * 0.5, x - r * 0.4, y - r, x, y - r * 2.3); c.fill();
    c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.arc(x - r * 0.35, y - r * 0.1, r * 0.24, 0, 7); c.fill();
  }
}

/** Clothes are sculpted around the plush cat Mochi. This stretches them onto a photoreal part, lining hats up with the crown and glasses with the eyes. */
function tailor(cat: Cat, slot: Slot, spec: PropSpec): Mat {
  const base = baseOf(cat.char), r = realPart(base, slot, cat.view); if (!r?.cut) return [1, 0, 0, 1, 0, 0];
  const m = baked({ kind: 'part', cat: 'mochi', slot, view: slot === 'tail' ? 'front' : cat.view, res: SMALL })?.box; if (!m) return [1, 0, 0, 1, 0, 0];
  const p = picture(r.asset), b = p && fromAsset(r.asset, r.px, r.py, 1 / r.size)?.box; if (!b) { misses++; return [1, 0, 0, 1, 0, 0]; }
  let [y0, y1, Y0, Y1] = [m[1], m[3], b[1], b[3]]; const eye = slot === 'head' && (realPart(base, 'eyeR', cat.view) ?? realPart(base, 'eyeL', cat.view)); if (slot === 'head') { y0 = MOCHI.crown; y1 = MOCHI.eyes; if (eye) Y1 = eye.ay; else Y1 = b[1] + (b[3] - b[1]) * 0.45; }
  let sx = (b[2] - b[0]) / (m[2] - m[0]), sy = (Y1 - Y0) / (y1 - y0), x = b[0] - m[0] * sx, y = Y0 - y0 * sy;
  const about = (k: number, cx: number, cy: number) => { x = cx + (x - cx) * k; y = cy + (y - cy) * k; sx *= k; sy *= k; };
  if (eye && EYEWEAR.has(spec.id)) {
    const l = realPart(base, 'eyeL', cat.view), r2 = realPart(base, 'eyeR', cat.view), a = VIEWS[cat.view], w = catById.mochi.headW; about(1.12, l && r2 ? (l.ax + r2.ax) / 2 : eye.ax, eye.ay);
    if (l && r2 && abs(cos(a)) > 0.5) { const [z, e] = EYEWEAR.get(spec.id)!; sx = (r2.ax - l.ax) / (2 * e * w * cos(a)); x = (l.ax + r2.ax) / 2 - z * sin(a) * sx; } // one lens over each eye
    else if (abs(cos(a)) < 0.5) { const s = eyeSpots(cat)![0], [z, e] = EYEWEAR.get(spec.id)!; x = s.x + Math.sign(a) * s.rx * 0.5 - (abs(cos(a)) * -Math.sign(a) * e * w + z * sin(a)) * sx; } // from the side, just in front of the eye
  }
  const lips = spec.id === 'receipt' && realPart(base, 'mouth', cat.view); if (lips) { x = lips.ax - 178 * sin(VIEWS[cat.view]) * sx; y = lips.ay + LIPS + 62 * sy; }
  if (spec.id === 'strap') { x += (1 - 0.91) * sx * (m[0] + m[2]) / 2; sx *= 0.91; } // their foreheads are narrower than Mochi's
  if (slot === 'torso' && NECKWEAR.has(spec.id)) { about(1.25, (b[0] + b[2]) / 2, b[1]); y += NECKWEAR.get(spec.id)!; } // their chins sit lower than Mochi's
  if (spec.layer === 'back') about(1.18, (b[0] + b[2]) / 2, b[1]);
  return [sx, 0, 0, sy, x, y];
}
/** From where to where glasses show on a photoreal head: their arms go behind it. */
function between(cat: Cat): [number, number] | undefined {
  const r = realPart(baseOf(cat.char), 'head', cat.view), b = r?.cut && picture(r.asset) && fromAsset(r.asset, r.px, r.py, 1 / r.size)?.box; if (!b) return undefined; const a = VIEWS[cat.view], pad = (b[2] - b[0]) * 0.05, far = 1e4;
  return [a < 0 ? -far : b[0] + pad * (a ? 1.5 : 0.6), a > 0 ? far : b[2] - pad * (a ? 1.5 : 0.6)];
}
const MOCHI = { crown: -372, eyes: -154 }, /** from the middle of a muzzle down to where the mouth opens */ LIPS = 12, /** how far in front of the head the lenses sit, and how far apart */ EYEWEAR = new Map([['glasses', [208, 100]], ['shades', [208, 100]], ['slim', [214, 92]], ['snorkel', [226, 124]]]), NECKWEAR = new Map([['scarf', 34], ['bowtie', 66], ['tie', 34]]);
/** Where tears fall from. */
const eyeSpots = (cat: Cat): EyeSpot[] | undefined => (isReal(cat.char) ? (['eyeL', 'eyeR'] as const).flatMap((s) => { const r = realPart(baseOf(cat.char), s, cat.view); return r ? [{ x: r.ax, y: r.ay, rx: ((r.cut.box[2] - r.cut.box[0]) / 2) * r.size * UP, ry: ((r.cut.box[3] - r.cut.box[1]) / 2) * r.size * UP }] : []; }) : undefined);
/** Moves the whole object about its feet. */
const sway = (o: Item, base: Mat, d: Frame['root'], ground: number): Mat => (d.x || d.y || d.rot || d.sx !== 1 || d.sy !== 1 ? mul(mul(base, mat({ x: d.x * (o.flip ? -1 : 1), y: d.y + ground })), mul(mat({ rot: d.rot, sx: d.sx, sy: d.sy }), mat({ y: -ground }))) : base);
export const bodyLift = (c: Cat) => -(joint('footL', 'front')[1] * (c.body.bellyH - 1));

function catNodes(p: Project, cat0: Cat, { t, res, still }: Moment): { nodes: Node[]; root: Mat; spine: Mat; headM: Mat } {
  const tw = (o: Item | Part) => (still ? o : tween(o, t, p.duration, p.loop)), frame = frameAt(still ? [] : cat0.motions, t, p.duration, (s) => { const q = cat0.parts.find((o) => o.slot === s); return q ? q.rot + restRot(cat0, q) : 0; }), want = frame.look ?? cat0.look, cat: Cat = { ...cat0, look: want && viewsOf(cat0.char).includes(want) ? want : undefined }, hc = turned(cat, 'head'), real = isReal(cat.char);
  const root = mul(sway(cat, mat(tw(cat)), frame.root, GROUND), mat({ y: bodyLift(cat) })), tt = cat.lean, td = frame.parts.torso;
  const spine = mul(root, mat({ x: tt.x + td.x, y: tt.y + td.y, rot: tt.rot + td.rot })), wide = 1 + (cat.body.bellyW - 1) * 0.72, sx = wide * tt.sx * td.sx, sy = cat.body.bellyH * tt.sy * td.sy;
  const mats = new Map<string, { m: Mat; bend: number; dir: number; sprite?: Sprite }>(), nodes: Node[] = [], worn = p.items.filter((i): i is Prop => i.type === 'prop' && i.attach?.cat === cat.id && !i.hidden);
  let headM: Mat = spine; const headFirst = [...cat.parts].sort((a, b) => +onHead(a.slot) - +onHead(b.slot)); // ears, eyes and muzzle ride on the head, so it goes first
  if (real) { const h = realPart(baseOf(cat.char), 'head', hc.view)!; headM = mul(spine, mat({ x: h.ax, y: h.ay, sx: cat.body.head, sy: cat.body.head })); } let gotHead = false;
  for (const q of headFirst) {
    const o = tw(q), d = frame.parts[q.slot], r = rest(q.slot, cat.view), view = facing(cat, q.slot), f = findPart(cat.char, q.slot, view, cat.face, q.from), lean = f && 'part' in f ? (f.part.lean ?? 0) : r.rot;
    const [jx, jy] = f && 'part' in f ? [f.mirror ? -f.part.ax : f.part.ax, f.part.ay] : joint(q.slot, cat.view), b = cat.body, big = q.slot.startsWith('eye') ? cat.eyes.size * (specOf(cat.face).big ?? 1) : 1, k = onHead(q.slot) ? [big, big] : q.slot === 'head' ? [b.head, b.head] : q.slot === 'tail' ? [b.tail, b.tail] : q.slot === 'torso' ? [b.bellyW, b.bellyH] : q.slot.startsWith('arm') ? [b.paws, 1 + (b.paws - 1) * 0.5] : [b.paws, b.paws];
    const m = onHead(q.slot) ? mul(headM, mat({ x: jx + o.x + d.x, y: jy + o.y + d.y, rot: o.rot + d.rot + (view === 'rear' ? 0 : q.slot.startsWith('ear') ? earTurn(cat.face, q.slot, view === 'left' || view === 'right', cat.eyes.ears) : 0), sx: k[0] * o.sx * d.sx, sy: k[1] * o.sy * d.sy, flip: o.flip })) : q.slot === 'torso' ? mul(spine, mat({ x: o.x, y: (real ? jy : 0) + o.y, rot: o.rot, sx: k[0] * tt.sx * o.sx * d.sx, sy: k[1] * tt.sy * o.sy * d.sy, flip: o.flip })) : mul(spine, mat({ x: jx * sx + o.x + d.x, y: jy * sy + o.y + d.y, rot: o.rot + d.rot + lean, sx: k[0] * o.sx * d.sx, sy: k[1] * o.sy * d.sy, flip: o.flip }));
    if (q.slot === 'head' && !gotHead) { headM = m; gotHead = true; }
    mats.set(q.id, { m, bend: isLimb(q.slot) || q.bend ? q.bend + d.bend + (f && 'part' in f ? 0 : r.bend) : 0, dir: q.slot === 'tail' || q.slot === 'head' || q.slot.startsWith('ear') ? -1 : 1, sprite: q.hidden ? undefined : partSprite(cat, q, res, frame.shut, frame.mouth) });
  }
  const propNode = (w: Prop, base: Mat, slot?: Slot, bendInfo?: { bend: number; dir: number; sprite?: Sprite }): Node => {
    const spec = propById[w.asset], o = tw(w), s = propSprite(w, res, cat, slot); let m = mul(spec?.fit && real && slot ? mul(base, tailor(turned(cat, slot), slot, spec)) : base, mat(o));
    if (bendInfo?.sprite && !spec?.fit) m = mul(mul(base, bent(bendInfo.bend, bendInfo.dir, bendInfo.sprite, w.y)), mat(o));
    return { item: w, slot, m, sprite: s, box: s?.box ?? NOBOX, draw: (c) => { if (!s) return; c.save(); const e = real && spec && EYEWEAR.has(spec.id) && spec.id !== 'snorkel' && between(hc); if (e) { c.transform(...base); c.beginPath(); c.rect(e[0], -2000, e[1] - e[0], 4000); c.clip(); c.transform(...inv(base)); } c.transform(...m); put(c, s, spec?.fit ? (bendInfo?.bend ?? 0) : 0, bendInfo?.dir); if (spec?.label && w.text) label(c, w.text, spec.label); c.restore(); } };
  };
  const pieces = (q: Part, layer: 'back' | 'part') => {
    for (const w of worn) {
      const spec = propById[w.asset], l = w.layer ?? 'part', info = mats.get(q.id)!; if (l !== layer) continue;
      if (spec?.fit ? spec.covers!.includes(q.slot) && !q.hidden : w.attach!.part === q.id) nodes.push(propNode(w, info.m, spec?.fit ? q.slot : undefined, info));
    }
  };
  const later = (layer: 'neck' | 'top') => { for (const w of worn) if (w.layer === layer) { const info = mats.get(w.attach!.part); if (info) nodes.push(propNode(w, info.m, propById[w.asset]?.fit ? propById[w.asset].on : undefined, info)); } };
  // a waving paw belongs in front of the face
  let order = !still && cat.motions.some((o) => o.id === 'wave') ? [...cat.parts.filter((q) => q.slot !== 'armR'), ...cat.parts.filter((q) => q.slot === 'armR')] : cat.parts;
  if (hc !== cat) { const all = order.filter((q) => q.slot === 'head' || onHead(q.slot)), l = restOrder(hc.view, real), sorted = [...all].sort((a, b) => l.indexOf(a.slot) - l.indexOf(b.slot)); order = order.map((q) => (all.includes(q) ? sorted.shift()! : q)); } // the far ear changes sides
  let neck = false; const face = order.findLast((q) => q.slot === 'head' || (onHead(q.slot) && mats.get(q.id)!.sprite)), heads = order.filter((q) => q.slot === 'head'); // glasses go on after the eyes
  for (const q of order) {
    const info = mats.get(q.id)!; if ((q.slot === 'head' || onHead(q.slot)) && !neck) { later('neck'); neck = true; for (const h of heads) pieces(h, 'back'); } // behind the ears too
    if (q.slot !== 'head') pieces(q, 'back');
    const s = info.sprite; if (s) nodes.push({ item: cat0, part: q, slot: q.slot, m: info.m, sprite: s, box: s.box, draw: (c) => { c.save(); c.transform(...info.m); put(c, s, info.bend, info.dir); if (!real && q.slot === 'head' && frame.tears !== null && hc.view !== 'rear') tears(c, s.eyes ?? [-1, 1].map((e) => ({ x: (s.box[0] + s.box[2]) / 2 + e * (s.box[2] - s.box[0]) * 0.2, y: s.box[1] + (s.box[3] - s.box[1]) * 0.6, rx: 40, ry: 40 })), frame.tears); c.restore(); } });
    if (q.slot !== 'head') pieces(q, 'part');
    if (q === face) {
      const spots = frame.tears !== null && eyeSpots(hc); if (spots && spots.length) nodes.push({ item: cat0, m: headM, box: [0, 0, 0, 0], draw: (c) => { c.save(); c.transform(...headM); tears(c, spots, frame.tears!); c.restore(); } });
      for (const h of heads) pieces(h, 'part');
    }
  }
  if (!neck) later('neck');
  later('top');
  return { nodes, root, spine, headM };
}
export function nodesOf(p: Project, mo: Moment): Node[] {
  [p, mo] = now(p, mo);
  const out: Node[] = [];
  for (const i of p.items) {
    if (i.hidden || i.type === 'lowres') continue;
    if (i.type === 'cat') { out.push(...catNodes(p, i, mo).nodes); continue; }
    if (i.type === 'prop' && i.attach && p.items.some((c) => c.id === i.attach!.cat && c.type === 'cat')) continue;
    const s = i.type === 'prop' ? propSprite(i, mo.res) : undefined, base = mat(mo.still ? i : tween(i, mo.t, p.duration, p.loop)), n = i.type === 'text' ? textNode(i, base) : i.type === 'shape' ? shapeNode(i, base) : null, box = n?.box ?? s?.box ?? NOBOX;
    const f = frameAt(mo.still ? [] : i.motions, mo.t, p.duration), { torso, head } = f.parts, d = { ...f.root, x: f.root.x + head.x, y: f.root.y + head.y, rot: f.root.rot + head.rot, sx: f.root.sx * torso.sx, sy: f.root.sy * torso.sy }, m = sway(i, base, d, box[3]);
    if (i.type === 'text') out.push(textNode(i, m)); else if (i.type === 'shape') out.push(shapeNode(i, m));
    else { const spec = propById[i.asset]; out.push({ item: i, m, sprite: s, box, draw: (c) => { if (!s) return; c.save(); c.transform(...m); put(c, s); if (spec?.label && i.text) label(c, i.text, spec.label); c.restore(); } }); }
  }
  return out;
}

export function drawBackdrop(c: Ctx, p: Project) {
  const { bg, w, h } = p; if (bg.type === 'none') return;
  if (bg.type === 'gradient') { const a = (bg.angle * PI) / 180, dx = (Math.cos(a) * w) / 2, dy = (Math.sin(a) * h) / 2, g = c.createLinearGradient(w / 2 - dx, h / 2 - dy, w / 2 + dx, h / 2 + dy); g.addColorStop(0, bg.a); g.addColorStop(1, bg.b); c.fillStyle = g; } else c.fillStyle = bg.a;
  c.fillRect(0, 0, w, h);
  if (bg.type === 'image' && bg.image) { const i = picture(bg.image); if (i) { const k = max(w / i.width, h / i.height); c.drawImage(i, (w - i.width * k) / 2, (h - i.height * k) / 2, i.width * k, i.height * k); } else if (known(bg.image)) misses++; }
}
function shadow(c: Ctx, p: Project, i: Item, mo: Moment) {
  const o = mo.still ? i : tween(i, mo.t, p.duration, p.loop), f = frameAt(mo.still ? [] : i.motions, mo.t, p.duration); let ground: number, rx: number;
  if (i.type === 'cat') { ground = GROUND - 12; rx = 205 * i.body.bellyW * i.lean.sx * (i.parts.find((q) => q.slot === 'torso')?.sx ?? 1); }
  else { const s = i.type === 'prop' ? propSprite(i, mo.res) : undefined; if (!s) return; ground = s.box[3] - 6; rx = (s.box[2] - s.box[0]) * 0.42; }
  const lift = 1 + max(-0.45, min(0, f.root.y) / 420), soft = p.shadow.blur, m = mat({ ...o, rot: 0 });
  c.save(); c.transform(...m); c.translate(f.root.x, ground); const r = rx * p.shadow.size * lift; c.scale(r, r * 0.15);
  const g = c.createRadialGradient(0, 0, max(0, 0.96 - soft), 0, 0, 1 + soft * 0.22); g.addColorStop(0, `rgba(40,30,55,${p.shadow.opacity * lift * (i.opacity ?? 1)})`); g.addColorStop(1, 'rgba(40,30,55,0)'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 1 + soft * 0.22, 0, 7); c.fill(); c.restore();
}
/** Paints the finished composition in project units; scale the context first for other sizes. */
export function drawProject(c: Ctx, p: Project, mo: Moment, backdrop = true) {
  [p, mo] = now(p, mo); if (backdrop) drawBackdrop(c, p);
  if (p.shadow.on) for (const i of p.items) if (!i.hidden && (i.type === 'cat' ? i.grounded !== false : i.type === 'prop' && i.grounded && !i.attach)) shadow(c, p, i, mo);
  // layers with their own blur or low-res go through it first, then a whole cat's effects apply to the cat as one picture
  const looks = new Map<string, LowRes[]>(); for (const i of p.items) if (i.type === 'lowres' && i.one && !i.hidden) looks.set(i.one, [...(looks.get(i.one) ?? []), i]);
  const faint = new Map(p.items.filter((i) => i.type !== 'shape' && (i.opacity ?? 1) < 1).map((i) => [i.id, i.opacity!])); // shapes fade themselves
  const through = (x: Ctx, nodes: Node[], idOf: (n: Node) => string | undefined, draw: (x: Ctx, run: Node[]) => void) => {
    const key = (n: Node) => { const id = idOf(n); return id && (looks.has(id) || faint.has(id)) ? id : undefined; };
    for (let i = 0; i < nodes.length; ) { const id = key(nodes[i]); let j = i + 1; while (j < nodes.length && key(nodes[j]) === id) j++; const run = nodes.slice(i, j); i = j; let paint = (y: Ctx) => draw(y, run); if (id) for (const l of looks.get(id) ?? []) { const inner = paint; paint = (y) => stamp(y, crunched(p, l, mo, inner), l, p.w, p.h); } if (id && faint.has(id)) veil(x, faint.get(id)!, paint); else paint(x); }
  };
  through(c, nodesOf(p, mo), (n) => (n.item.type === 'prop' && n.item.attach ? n.item.attach.cat : n.item.id), (x, run) => through(x, run, (n) => n.part?.id ?? (n.item.type === 'prop' && n.item.attach ? n.item.id : undefined), (y, r) => r.forEach((n) => n.draw(y))));
}

/** Fades something as one picture, so its own pieces don't show through each other. */
function veil(c: Ctx, alpha: number, draw: (c: Ctx) => void) { const o = new OffscreenCanvas(c.canvas.width, c.canvas.height), x = ctxOf(o); x.setTransform(c.getTransform()); x.imageSmoothingQuality = 'high'; draw(x); c.save(); c.resetTransform(); c.globalAlpha *= alpha; c.drawImage(o, 0, 0); c.restore(); }

// ---------- low-res and blur layers ----------
/** Draws small, then blurs or damages the pixels. `stamp` blows the result back up. */
function crunched(p: Project, look: LowRes, mo: Moment, draw: (c: Ctx) => void): OffscreenCanvas {
  const w = max(8, min(p.w, round(look.blur === undefined ? look.detail : (p.w * 4) / look.blur))), h = max(8, round((w * p.h) / p.w)), k = min(1, (w * 2.5) / p.w), big = new OffscreenCanvas(max(1, round(p.w * k)), max(1, round(p.h * k))), b = ctxOf(big); b.imageSmoothingQuality = 'high'; b.scale(big.width / p.w, big.height / p.h); draw(b);
  const out = new OffscreenCanvas(w, h), x = out.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(big, 0, 0, w, h); const img = x.getImageData(0, 0, w, h); if (look.blur === undefined) crunch(img, look, Math.floor(mo.t * 12)); else soften(img, (look.blur * w) / p.w); x.putImageData(img, 0, 0); return out;
}
const stamp = (c: Ctx, img: OffscreenCanvas, look: LowRes, w: number, h: number) => { c.save(); c.imageSmoothingEnabled = look.smooth; c.drawImage(img, 0, 0, w, h); c.restore(); };
/** The finished meme at any size, exactly as previewed. A low-res or blur layer flattens everything under it; what is above it is drawn sharp on top. */
export function drawFinal(c: Ctx, p: Project, mo: Moment, w: number, h: number, backdrop = true) {
  [p, mo] = now(p, mo);
  const n = p.items.findLastIndex((i) => i.type === 'lowres' && !i.one && !i.hidden); c.save(); c.imageSmoothingQuality = 'high'; c.scale(w / p.w, h / p.h);
  if (n < 0) drawProject(c, p, mo, backdrop);
  else {
    const spot = new Map(p.items.map((i, k) => [i.id, k])), under = (i: Item, k: number) => (i.type === 'prop' && i.attach ? (spot.get(i.attach.cat) ?? k) : k) < n, look = p.items[n] as LowRes, solo = (i: Item) => i.type === 'lowres' && !!i.one; // worn things go wherever their cat goes
    stamp(c, crunched(p, look, mo, (x) => drawFinal(x, { ...p, items: p.items.filter((i, k) => solo(i) || under(i, k)) }, mo, p.w, p.h, backdrop)), look, p.w, p.h); drawProject(c, { ...p, items: p.items.filter((i, k) => solo(i) || (k !== n && !under(i, k))) }, mo, false);
  }
  c.restore();
}

// ---------- picking ----------
/** Topmost visible thing under a point, judged by its real pixels rather than its rectangle. */
export function pick(p: Project, mo: Moment, x: number, y: number, ok: (n: Node) => boolean = () => true): Node | null {
  const near = (n: Node) => { const [a, b] = at(inv(n.m), x, y); const s = 90; return a > n.box[0] - s && a < n.box[2] + s && b > n.box[1] - s && b < n.box[3] + s; };
  for (const n of nodesOf(p, mo).reverse()) {
    if (!ok(n) || (!near(n) && !(n.part && isLimb(n.part.slot)))) continue;
    if (n.item.type === 'text' || (n.item.type === 'shape' && (n.item.kind === 'line' || n.item.kind === 'arrow'))) { const [a, b] = at(inv(n.m), x, y); if (a > n.box[0] && a < n.box[2] && b > n.box[1] && b < n.box[3]) return n; continue; }
    padCtx.setTransform(1, 0, 0, 1, 0, 0); padCtx.clearRect(0, 0, 1, 1); padCtx.setTransform(1, 0, 0, 1, -x + 0.5, -y + 0.5); n.draw(padCtx);
    if (padCtx.getImageData(0, 0, 1, 1).data[3] > 40) return n;
  }
  return null;
}
export interface Sel { item: string; part?: string }
/** The selection outline: a matrix plus a box in that matrix's space. */
export function outline(p: Project, sel: Sel, mo: Moment): { m: Mat; box: Box; pivot: [number, number]; node?: Node } | null {
  [p, mo] = now(p, mo);
  const item = p.items.find((i) => i.id === sel.item); if (!item) return null;
  const nodes = nodesOf(p, mo);
  if (item.type === 'cat' && !sel.part) {
    const { root } = catNodes(p, item, mo), back = inv(root); let b: Box = [1e9, 1e9, -1e9, -1e9];
    for (const n of nodes) if (n.item === item) for (const [x, y] of [[0, 1], [2, 1], [2, 3], [0, 3]].map(([i, j]) => at(back, ...at(n.m, n.box[i], n.box[j])))) b = [min(b[0], x), min(b[1], y), max(b[2], x), max(b[3], y)];
    return b[0] > b[2] ? null : { m: root, box: b, pivot: [0, 0] };
  }
  const n = nodes.find((q) => (sel.part ? q.part?.id === sel.part : q.item.id === item.id)); if (!n) return null;
  return { m: n.m, box: n.box, pivot: propById[item.type === 'prop' ? item.asset : '']?.fit ? [(n.box[0] + n.box[2]) / 2, (n.box[1] + n.box[3]) / 2] : [0, 0], node: n };
}
/** The upright rectangle around an object, in canvas units. */
export function edges(p: Project, id: string, mo: Moment): Edges | null { const o = outline(p, { item: id }, mo); return o && around([[0, 1], [2, 1], [2, 3], [0, 3]].map(([i, j]) => { const [x, y] = at(o.m, o.box[i], o.box[j]); return [x, y, x, y]; })); }
/** The coordinate frame an object's own x, y and rotation are measured in. */
export function parentFrame(p: Project, sel: Sel, mo: Moment): Mat {
  [p, mo] = now(p, mo); const item = p.items.find((i) => i.id === sel.item)!;
  if (item.type === 'cat') { if (!sel.part) return [1, 0, 0, 1, 0, 0]; const { spine, headM } = catNodes(p, item, mo); return onHead(item.parts.find((o) => o.id === sel.part)!.slot) ? headM : spine; }
  if (item.type === 'prop' && item.attach) { const n = nodesOf(p, mo).find((q) => q.part?.id === item.attach!.part); if (n) return n.m; }
  return [1, 0, 0, 1, 0, 0];
}
