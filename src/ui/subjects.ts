// What the retouch studio can open, and where its result goes back.
import { type Slot, onHead } from '../art/cats.ts';
import { propById } from '../art/props.ts';
import { catIn, catSize, edit, get, itemOf, moment, partOf, set } from '../editor.ts';
import { addAsset } from '../library.ts';
import { type Node, type Sel, type Sprite, FULL, ctxOf, drawFinal, nodesOf, outline, paintKey, partSprite, propPaintKey, propSprite, settle } from '../render.ts';
import { type Moment, type Cat, type Mat, type Project, type Prop, SLOT_NAMES, at, now, propAt, uid } from '../scene.ts';
import { labelOf } from './Inspector.tsx';
import { nameOfProp } from './Stage.tsx';

export interface Subject {
  name: string; canvas: OffscreenCanvas; px: number; py: number; res: number;
  /** drawn faintly underneath, for tracing */
  under?: OffscreenCanvas; tip?: string;
  save: (c: OffscreenCanvas, px: number, py: number) => Promise<void>;
  /** where a pixel of this picture sits on the meme */
  place: (x: number, y: number) => { x: number; y: number; k: number; rot: number };
}
export type SubjectKey = { kind: 'part'; part: string } | { kind: 'prop' } | { kind: 'merged' } | { kind: 'drawing' } | { kind: 'scene' };

export function choices(sel: Sel | null): { key: SubjectKey; name: string }[] {
  const { project } = get(), i = itemOf(project, sel), whole = [{ key: { kind: 'drawing' } as const, name: 'New drawing on top' }, { key: { kind: 'scene' } as const, name: 'Whole scene, merged' }];
  if (i?.type === 'cat') { const parts = [...i.parts].reverse().map((q) => ({ key: { kind: 'part', part: q.id } as const, name: SLOT_NAMES[q.slot] })), merged = { key: { kind: 'merged' } as const, name: 'Whole cat, merged' }, now = parts.findIndex((q) => q.key.part === sel?.part); return now >= 0 ? [parts[now], merged, ...parts.filter((_, n) => n !== now), ...whole] : [merged, ...parts, ...whole]; }
  if (i?.type === 'text' || i?.type === 'shape') return [{ key: { kind: 'merged' }, name: labelOf(i) }, ...whole];
  if (i?.type === 'prop') return [{ key: { kind: 'prop' }, name: nameOfProp(i.asset, i.name) }, ...whole];
  return whole;
}

const toBlob = (c: OffscreenCanvas) => c.convertToBlob({ type: 'image/png' });
const angle = (m: Mat) => (Math.atan2(m[1], m[0]) * 180) / Math.PI;
/** Room around the picture, so paint and liquify don't hit a wall. */
function padded(s: Sprite & { mirror?: boolean }) {
  const pad = Math.round(Math.max(s.img.width, s.img.height) * 0.12), c = new OffscreenCanvas(s.img.width + pad * 2, s.img.height + pad * 2), x = ctxOf(c); x.drawImage(s.img, pad, pad); return { canvas: c, px: s.px + pad, py: s.py + pad, res: s.res };
}

/** Several pieces, or a whole scene, drawn into one picture. x0, y0: its corner on the meme. k: pixels per canvas unit. */
async function flatten(what: (() => Node[]) | Project, mo: Moment) {
  let x0 = 0, y0 = 0, k = 1, canvas = new OffscreenCanvas(1, 1);
  await settle(() => {
    if (typeof what !== 'function') { k = Math.min(2, 1600 / Math.max(what.w, what.h)); canvas = new OffscreenCanvas(Math.max(1, Math.round(what.w * k)), Math.max(1, Math.round(what.h * k))); drawFinal(ctxOf(canvas), what, mo, canvas.width, canvas.height); return; }
    const nodes = what(), pts = nodes.flatMap((n) => [[0, 1], [2, 1], [2, 3], [0, 3]].map(([i, j]) => at(n.m, n.box[i], n.box[j]))), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); if (!pts.length) return;
    const m = 0.12 * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)); x0 = Math.min(...xs) - m; y0 = Math.min(...ys) - m; const w = Math.max(...xs) + m - x0, h = Math.max(...ys) + m - y0; k = Math.min(1.6, 1500 / Math.max(w, h));
    canvas = new OffscreenCanvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))); const x = ctxOf(canvas); x.scale(k, k); x.translate(-x0, -y0); nodes.forEach((n) => n.draw(x));
  });
  return { canvas, x0, y0, k };
}
/** Adds some of a cat's parts to the meme as a single picture, such as a whole head or just the face. */
export async function addGroup(cat: Cat, slots: Slot[], name: string) {
  const { project } = get(), z = catSize(project), one: Cat = { ...cat, x: project.w / 2, y: project.h / 2, sx: z, sy: z, rot: 0, flip: false, hidden: false, keys: undefined, parts: cat.parts.filter((q) => slots.includes(q.slot)) }, mo = { ...moment(), still: true };
  const { canvas, k } = await flatten(() => nodesOf({ ...project, items: [one] }, mo), mo); await add(canvas, name, project.w / 2, project.h / 2, 1 / k);
}

export async function load(key: SubjectKey, sel: Sel | null): Promise<Subject> {
  const mo = moment(), [project] = now(get().project, mo), item = itemOf(project, sel);
  if (key.kind === 'part' || key.kind === 'prop') {
    const cat = (key.kind === 'part' ? item : item?.type === 'prop' && item.attach ? project.items.find((i) => i.id === item.attach!.cat) : undefined) as Cat | undefined, part = key.kind === 'part' && cat ? partOf(cat, { item: cat.id, part: key.part })! : undefined, prop = item?.type === 'prop' ? item : undefined, slot = prop && propById[prop.asset]?.on;
    let s: Sprite | undefined; await settle(() => { s = part ? partSprite(cat!, part, FULL) : propSprite(prop!, FULL, cat, slot); }); if (!s) throw new Error('There is no artwork here to retouch.');
    const base = padded(s), m = outline(project, part ? { item: cat!.id, part: part.id } : { item: prop!.id }, mo)?.m ?? [1, 0, 0, 1, 0, 0], where = part ? paintKey(cat!, part) : propPaintKey(prop!, cat, slot);
    return { ...base, name: part ? SLOT_NAMES[part.slot] : nameOfProp(prop!.asset, prop!.name), tip: part && (part.slot === 'head' || onHead(part.slot)) ? 'This changes the current expression and angle only.' : undefined,
      place: (x, y) => { const [X, Y] = at(m, (x - base.px) / base.res, (y - base.py) / base.res); return { x: X, y: Y, k: Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) / base.res, rot: angle(m) }; },
      save: async (c, px, py) => { const a = await addAsset(await toBlob(c), 'Retouched', 'paint'), paint = { asset: a.id, px, py, res: base.res }; edit((p) => { const o = part ? catIn(p, cat!.id).parts.find((q) => q.id === part.id)! : (p.items.find((i) => i.id === prop!.id) as Prop); o.paint = { ...o.paint, [where]: paint }; }); } };
  }
  if (key.kind === 'drawing') {
    const under = new OffscreenCanvas(project.w, project.h); await settle(() => { const x = ctxOf(under); x.clearRect(0, 0, project.w, project.h); drawFinal(x, project, mo, project.w, project.h); });
    return { name: 'Drawing', canvas: new OffscreenCanvas(project.w, project.h), px: 0, py: 0, res: 1, under, place: (x, y) => ({ x, y, k: 1, rot: 0 }), save: async (c, px, py) => add(c, 'Drawing', -px + c.width / 2, -py + c.height / 2, 1) };
  }
  const cat = key.kind === 'merged' ? item : undefined, solo = !!cat && cat.type !== 'cat', name = cat ? (solo ? labelOf(cat) : 'Whole cat') : 'Whole scene';
  const { canvas, x0, y0, k } = await flatten(cat ? () => nodesOf(project, mo).filter((n) => n.item.id === cat.id || (n.item.type === 'prop' && n.item.attach?.cat === cat.id)) : { ...project, items: project.items.filter((i) => i.type !== 'lowres') }, mo);
  return { name, canvas, px: 0, py: 0, res: k, tip: solo ? 'Saves as a picture. The editable original stays in the layer list, hidden.' : cat ? 'Saves as one picture. The posable cat stays in the scene, hidden.' : 'Saves as one picture. Everything else stays in the scene, hidden.', place: (x, y) => ({ x: x0 + x / k, y: y0 + y / k, k: 1 / k, rot: 0 }),
    save: (c, px, py) => add(c, solo ? name : cat ? 'Merged cat' : 'Merged scene', x0 + (-px + c.width / 2) / k, y0 + (-py + c.height / 2) / k, 1 / k, { grounded: !!cat && !solo }, cat ? [cat.id] : project.items.filter((i) => i.type !== 'lowres').map((i) => i.id)) };
}
export async function add(c: OffscreenCanvas, name: string, x: number, y: number, k: number, more: Partial<Prop> = {}, hide: string[] = []) {
  const a = await addAsset(await toBlob(c), name, 'prop'), q: Prop = { ...propAt(a.id, { x, y }), name, sx: k, sy: k, ...more };
  // the new picture keeps the low-res and blur of the layer it replaces
  edit((p) => { let i = p.items.length; for (const o of p.items) if (hide.includes(o.id)) o.hidden = true; if (hide.length === 1) i = p.items.findIndex((o) => o.id === hide[0]) + 1; else { const low = p.items.findIndex((o) => o.type === 'lowres' && !o.one); if (hide.length && low >= 0) i = low; } p.items.splice(i, 0, q); if (hide.length === 1) p.items.push(...p.items.filter((o) => o.type === 'lowres' && o.one === hide[0]).map((o) => ({ ...structuredClone(o), id: uid(), one: q.id }))); }); set({ sel: { item: q.id } });
}
