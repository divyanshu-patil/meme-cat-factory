// Editor state: the open project, undo history, selection and the play clock.
import { useSyncExternalStore } from 'react';
import { addAsset, artVersion, facesOf, onArt, saveProject, touchRecent, viewsOf } from './library.ts';
import { type Eyes, type Face, type View, plainEyes } from './art/cats.ts';
import { isReal } from './art/real.ts';
import { type Sel, FULL, edges } from './render.ts';
import { type Cat, type Item, type LowRes, type Change, type Moment, type Part, type Project, type Prop, type Side, type Xf, FRAME_SECS, addChange, around, blankProject, evenGaps, lengthOf, lineUp, makeBlur, makeCat, makeLowRes, makeProp, newFrame, now, pin, propAt, ruling, recast, restOrder, setKey, shotAt, showFrame, snapshot, startOf, tween, uid } from './scene.ts';

export interface State { project: Project; sel: Sel | null; /** other whole layers selected along with it */ more: string[]; time: number; playing: boolean; past: Project[]; future: Project[]; saved: 'saved' | 'saving' | 'failed'; note: { text: string; bad?: boolean; id: number } | null }
let state: State = { project: blankProject(), sel: null, more: [], time: 0, playing: false, past: [], future: [], saved: 'saved', note: null };
let subs: (() => void)[] = [];
const subscribe = (f: () => void) => { subs.push(f); return () => { subs = subs.filter((g) => g !== f); }; };
export const get = () => state;
export const set = (patch: Partial<State>) => {
  const halt = state.playing && patch.playing === false && !patch.project; state = { ...state, ...('sel' in patch && !patch.more ? { more: [] } : null), ...patch };
  if (halt && state.project.filmed) { const p = state.project, f = shotAt(p, state.time); state = { ...state, project: showFrame(p, f), ...keepAll(f), time: startOf(p, f.id) }; } // stop on the frame that was showing
  subs.forEach((f) => f());
};
export const useEditor = <T,>(pick: (s: State) => T): T => useSyncExternalStore(subscribe, () => pick(state));
export const useArt = () => useSyncExternalStore(onArt, artVersion);
export const watch = subscribe;

export const say = (text: string, bad = false) => { const id = Date.now(); set({ note: { text, bad, id } }); setTimeout(() => state.note?.id === id && set({ note: null }), bad ? 7000 : 2600); };
export const guard = (p: Promise<unknown>) => void p.catch((e) => { if (e?.name !== 'AbortError') { console.error(e); say(e instanceof Error ? e.message : String(e), true); } });

// ---------- history ----------
let tag = '', tagTime = 0, timer: ReturnType<typeof setTimeout> | undefined;
/** Changes the project. Repeated edits with the same tag (one drag, one slider) undo as one step. */
export function edit(change: (p: Project) => void, as = '') {
  if (state.playing && state.project.filmed) set({ playing: false });
  const next = structuredClone(state.project); change(next); next.updated = Date.now();
  const here = new Set(next.items.flatMap((i) => (i.type === 'cat' ? [i.id, ...i.parts.map((q) => q.id)] : [i.id]))); next.items = next.items.filter((i) => !(i.type === 'lowres' && i.one && !here.has(i.one))); // an effect goes when its layer goes
  const shot = pin(next).frames?.find((f) => f.id === next.frame); if (shot) shot.rev = next.updated;
  const same = as !== '' && as === tag && Date.now() - tagTime < 1200; tag = as; tagTime = Date.now();
  set({ project: next, past: same ? state.past : [...state.past, state.project].slice(-120), future: [] }); autosave();
}
export const endEdit = () => { tag = ''; };
const go = (from: 'past' | 'future', to: 'past' | 'future') => { const s = state[from], p = s.at(-1); if (!p) return; tag = ''; set({ project: p, [from]: s.slice(0, -1), [to]: [...state[to], state.project], ...keepAll(p), playing: false, time: p.filmed ? startOf(p) : Math.min(state.time, p.duration) } as Partial<State>); autosave(); };
/** Whatever is selected, as far as it exists over there. */
const keepAll = (p: Pick<Project, 'items'>) => { const sel = keepSel(p, state.sel); return { sel, more: sel ? state.more.filter((x) => p.items.some((i) => i.id === x)) : [] }; };
const keepSel = (p: Pick<Project, 'items'>, s: Sel | null) => { const i = s && p.items.find((o) => o.id === s.item); return !i ? null : s!.part && !(i.type === 'cat' && i.parts.some((q) => q.id === s!.part)) ? { item: i.id } : s; };
export const undo = () => go('past', 'future');
export const redo = () => go('future', 'past');
async function save() { clearTimeout(timer); timer = undefined; if (!state.project.items.length && !state.past.length) return; /* an untouched blank canvas isn't worth keeping */ try { await saveProject(state.project); set({ saved: 'saved' }); } catch (e) { console.error(e); set({ saved: 'failed' }); } }
function autosave() { clearTimeout(timer); if (state.saved !== 'saving') set({ saved: 'saving' }); timer = setTimeout(() => void save(), 500); }
export const saveNow = save;
export const playPause = () => { const { project: p, playing, time } = state; if (p.animated || (p.filmed && p.frames!.length > 1)) set({ playing: !playing, time: !playing && time >= lengthOf(p) ? 0 : time }); };
export const unsaved = () => timer !== undefined;
/** A reload comes back to the same meme; a new visit starts blank. */
export const HERE = 'open-meme';
export async function open(p: Project) { if (timer) await save(); tag = ''; sessionStorage.setItem(HERE, p.id); const c = p.items.find((i) => i.type === 'cat'); set({ project: p, sel: c ? { item: c.id } : null, past: [], future: [], time: 0, playing: false }); await save(); }

// ---------- looking things up ----------
export const itemOf = (p: Project, s: Sel | null): Item | undefined => (s ? p.items.find((i) => i.id === s.item) : undefined);
export const partOf = (i: Item | undefined, s: Sel | null): Part | undefined => (i?.type === 'cat' && s?.part ? i.parts.find((q) => q.id === s.part) : undefined);
/** What the selection moves: a body part, or a whole object. */
export const target = (p: Project, s: Sel): (Item | Part) | undefined => { const i = itemOf(p, s); return partOf(i, s) ?? (s.part ? undefined : i); };
/** The cat the side panels act on: the selected one, the wearer of the selected prop, or the front one. */
export const activeCat = (p: Project, s: Sel | null): Cat | undefined => { const i = itemOf(p, s), id = i?.type === 'prop' ? i.attach?.cat : i?.id; return (p.items.find((o) => o.type === 'cat' && o.id === id) ?? p.items.findLast((o) => o.type === 'cat')) as Cat | undefined; };
export const heldBy = (p: Project, cat: Cat) => p.items.filter((i): i is Prop => i.type === 'prop' && i.attach?.cat === cat.id);
export const catIn = (p: Project, id: string) => p.items.find((i): i is Cat => i.id === id && i.type === 'cat')!;
/** Paused, the canvas shows the posed cat; motions only show while playing or scrubbing. */
export const moment = (s: State = state): Moment => ({ t: s.time, res: FULL, calm: !s.playing, still: !(s.project.animated || (s.project.filmed && s.playing)) });
/** The project with every change that has happened by the playhead, for panels that show how things are now. While playing they keep still. */
export function useSeen(): Project {
  const p = useEditor((s) => s.project), n = useEditor((s) => (s.playing || !s.project.animated ? 0 : s.project.items.reduce((k, i) => k + (i.changes?.filter((c) => c.t <= s.time + 1e-6).length ?? 0), 0))); return n ? now(p, moment())[0] : p;
}

/** Moves the selection. In a scene with keyframes this updates the keyframe under the playhead. */
export const move = (s: Sel, patch: Partial<Xf>, as: string) => edit((p) => put(p, target(p, s), patch), as);
function put(p: Project, o: Item | Part | undefined, patch: Partial<Xf>) {
  if (!o || o.locked) return;
  if (p.animated && o.keys?.length) { const now = { ...tween(o, state.time, p.duration, p.loop), ...patch }; if ('flip' in patch) o.flip = patch.flip; setKey(o, snapshot(now, state.time)); } else Object.assign(o, patch);
}
/** Sets a face, a head turn or words where they are showing: on the change that is ruling at the playhead, otherwise on the object itself. */
export function alter(id: string, { face, eyes, look, text }: { face?: Face; eyes?: Eyes; look?: View | null; text?: string }, as = '') {
  edit((p) => {
    const i = p.items.find((o) => o.id === id)!, at = (k: 'face' | 'look' | 'text') => (p.animated ? ruling(i, state.time, k) : undefined);
    if (i.type === 'cat' && (face || eyes)) { const c = at('face'); if (c) Object.assign(c, { face: face ?? c.face, eyes }); else { if (face) i.face = face; i.eyes = eyes ?? plainEyes(i.eyes); } }
    if (i.type === 'cat' && look !== undefined) { const c = at('look'); if (c) c.look = look; else if (look) i.look = look; else delete i.look; }
    if (text !== undefined && i.type !== 'cat' && i.type !== 'lowres') (at('text') ?? i).text = text;
  }, as && as + id);
}
/** Makes something happen at the playhead. */
export const changeHere = (id: string, what: Omit<Change, 't'>) => { if (state.playing) set({ playing: false }); edit((p) => addChange(p.items.find((i) => i.id === id)!, state.time, what)); };
/** Position as currently shown, keyframes included. */
export const shown = (p: Project, s: Sel): Xf | undefined => { const o = target(p, s); return o && (p.animated ? tween(o, state.time, p.duration, p.loop) : o); };

// ---------- several at once ----------
/** Every whole layer selected. */
export const chosen = (s: State = state): string[] => (s.sel && !s.sel.part ? [s.sel.item, ...s.more] : []);
/** All of them, when `s` stands for a selection of several. */
const crowd = (s: Sel): string[] | null => (state.more.length && !s.part && s.item === state.sel?.item ? chosen() : null);
/** Things that stand on their own on the canvas. What a cat wears comes along with the cat. */
const loner = (p: Project, id: string) => { const i = p.items.find((o) => o.id === id); return i?.type === 'prop' && i.attach ? i.attach.cat : i && !tied(i) && i.type !== 'lowres' ? id : undefined; };
/** An item with everything grouped with it. */
export const groupOf = (p: Project, id: string) => { const g = p.items.find((i) => i.id === id)?.group; return g ? p.items.filter((i) => i.group === g).map((i) => i.id) : [id]; };
export const select = (ids: string[]) => set(ids.length ? { sel: { item: ids[0] }, more: ids.slice(1) } : { sel: null });
/** Adds a layer to the selection, or takes it out again. */
export function toggle(id: string) {
  const p = state.project, one = loner(p, id); if (!one) return; const l = groupOf(p, one), had = state.sel ? [loner(p, state.sel.item), ...state.more].filter((x) => x !== undefined) : [];
  select(l.every((x) => had.includes(x)) ? had.filter((x) => !l.includes(x)) : [...l, ...had.filter((x) => !l.includes(x))]);
}
export const selectAll = () => select(state.project.items.filter((i) => loner(state.project, i.id) === i.id && !i.hidden && !i.locked).map((i) => i.id));
export const moveAll = (to: Map<string, Partial<Xf>>, as: string) => edit((p) => to.forEach((patch, id) => put(p, p.items.find((i) => i.id === id), patch)), as);
const shifted = (by: [string, number, number][]) => new Map(by.map(([id, dx, dy]) => { const o = shown(state.project, { item: id })!; return [id, { x: o.x + dx, y: o.y + dy }]; }));
export function nudge(s: Sel, dx: number, dy: number) { const l = crowd(s), o = shown(state.project, s)!; if (l) moveAll(shifted(l.map((id) => [id, dx, dy])), 'nudge' + l.join()); else move(s, { x: o.x + dx, y: o.y + dy }, 'nudge' + (s.part ?? s.item)); }
/** Mirrors a layer in place, or several as one picture. */
export function flip(s: Sel) {
  const l = crowd(s), p = state.project; if (!l) { move(s, { flip: !shown(p, s)!.flip }, ''); return; } const q = boxes(l); if (!q.length) return; const b = around(q.map((x) => x.b));
  moveAll(new Map(l.map((id) => { const o = shown(p, { item: id })!; return [id, { flip: !o.flip, x: b[0] + b[2] - o.x, rot: -o.rot }]; })), '');
}
const boxes = (ids: string[]) => ids.flatMap((id) => { const b = edges(state.project, id, moment()); return b ? [{ id, b }] : []; });
/** Lines layers up with each other, or a single one with the canvas. */
export function align(side: Side) { const l = boxes(chosen()), { w, h } = state.project, to = l.length > 1 ? around(l.map((x) => x.b)) : ([0, 0, w, h] as const); if (l.length) moveAll(shifted(l.map(({ id, b }) => [id, ...lineUp(b, [...to], side)])), ''); }
export function distribute(axis: 0 | 1) { const l = boxes(chosen()), d = evenGaps(l.map((x) => x.b), axis); moveAll(shifted(l.map(({ id }, i) => [id, axis ? 0 : d[i], axis ? d[i] : 0])), ''); }
export function group() { const l = chosen(); if (l.length < 2) return false; edit((p) => { const g = uid(); for (const i of p.items) if (l.includes(i.id)) i.group = g; }); return true; }
export function ungroup() { const l = chosen(); if (!state.project.items.some((i) => i.group && l.includes(i.id))) return false; edit((p) => { for (const i of p.items) if (l.includes(i.id)) delete i.group; }); return true; }

// ---------- shared actions ----------
export function addProp(asset: string, where?: { x: number; y: number }) {
  const cat = activeCat(state.project, state.sel), q = where ? propAt(asset, where) : makeProp(asset, cat); touchRecent('prop:' + asset);
  edit((p) => p.items.push(q)); set({ sel: { item: q.id } }); return q;
}
export function remove(s: Sel) {
  const l = crowd(s); if (l) { edit((p) => { const go = new Set(p.items.filter((i) => l.includes(i.id) && !i.locked).map((i) => i.id)); p.items = p.items.filter((o) => !go.has(o.id) && !(o.type === 'prop' && o.attach && go.has(o.attach.cat))); }); set({ sel: null }); return; }
  const i = itemOf(state.project, s); if (!i || i.locked || partOf(i, s)?.locked) return;
  edit((p) => { if (s.part) { const c = catIn(p, s.item); c.parts = c.parts.filter((q) => q.id !== s.part); p.items = p.items.filter((o) => !(o.type === 'prop' && o.attach?.part === s.part)); } else p.items = p.items.filter((o) => o.id !== s.item && !(o.type === 'prop' && o.attach?.cat === s.item)); });
  set({ sel: s.part ? { item: s.item } : null });
}
export async function addPicture(file: Blob, name: string, o: Partial<Prop> = {}) {
  const a = await addAsset(file, name.replace(/\.\w+$/, '') || 'Picture', 'prop'), c = await createImageBitmap(file), { w, h } = state.project, k = Math.min(1, (w * 0.7) / c.width, (h * 0.7) / c.height); c.close();
  const q: Prop = { ...propAt(a.id, { x: w / 2, y: h / 2 }), name: a.name, sx: k, sy: k, ...o }; edit((p) => p.items.push(q)); set({ sel: { item: q.id } }); touchRecent('prop:' + a.id); return q;
}

/** Same scene position, different cat. Falls back only when the new cat has no art for the angle or expression. */
export function swapCat(char: string) {
  const cat = activeCat(state.project, state.sel); touchRecent('cat:' + char);
  if (!cat) return insertCat(char);
  const views = viewsOf(char), view = views.includes(cat.view) ? cat.view : (views[0] ?? 'front'), faces = facesOf(char, view);
  edit((p) => { const c = catIn(p, cat.id); recast(c, char); if (c.view !== view) turn(c, view); if (c.look && !views.includes(c.look)) delete c.look; if (!faces.has(c.face)) c.face = 'blank'; }); set({ sel: { item: cat.id } });
}
/** How big a cat arrives: about half the canvas, leaving room for captions. */
export const catSize = (p: Project) => (Math.min(p.w, p.h * 0.95) / 1080) * 0.8;
export function insertCat(char: string) {
  const { project: p } = state, n = p.items.filter((i) => i.type === 'cat').length, k = catSize(p), view = viewsOf(char)[0] ?? 'front', cat = makeCat(char, { view, x: p.w * (n ? 0.74 : 0.5), y: p.h / 2 + 150 * k, sx: k * (n ? 0.86 : 1) }); touchRecent('cat:' + char);
  edit((q) => { const first = q.items.find((i) => i.type === 'cat'); if (n === 1 && first && Math.abs(first.x - p.w / 2) < 60 && !first.keys?.length) { first.x = p.w * 0.27; first.sx *= 0.86; first.sy *= 0.86; } q.items.push(cat); }); set({ sel: { item: cat.id } });
}
/** Changes the camera angle but keeps the pose. */
export function turn(c: Cat, view: Cat['view']) {
  delete c.look;
  const real = isReal(c.char), from = restOrder(c.view, real), was = c.parts.map((q) => q.slot), untouched = from.every((s, i) => was[i] === s); c.view = view;
  if (untouched) { const o = restOrder(view, real); c.parts.sort((a, b) => o.indexOf(a.slot) - o.indexOf(b.slot)); }
}
/** Adds a copy of a layer, from this meme or from an earlier state of any meme. */
export function duplicate(s: Sel, from = state.project, all = crowd(s)): boolean {
  if (all) { const kin = new Map<string, string>(), l = all.map((id) => copyOf(from, from.items.find((i) => i.id === id)!)); for (const [c] of l) if (c.group) { if (!kin.has(c.group)) kin.set(c.group, uid()); c.group = kin.get(c.group); } edit((p) => p.items.push(...l.flat())); select(l.map(([c]) => c.id)); return true; }
  const i = itemOf(from, s), q = partOf(i, s), here = state.project; if (!i || i.type === 'lowres') return false;
  if (q && !here.items.some((o) => o.id === i.id)) { say('That part’s cat isn’t in this meme. Copy the whole cat instead.', true); return false; }
  if (q) { const copy: Part = { ...structuredClone(q), id: uid(), x: q.x + 40, y: q.y + 20 }; edit((p) => { const c = catIn(p, i.id), k = c.parts.findIndex((o) => o.id === q.id); c.parts.splice(k + 1, 0, copy); }); set({ sel: { item: i.id, part: copy.id } }); return true; }
  const extra = copyOf(from, i); delete extra[0].group; edit((p) => p.items.push(...extra)); set({ sel: { item: extra[0].id } }); return true;
}
/** A layer's double with new ids, then its effects and whatever it wears. */
function copyOf(from: Project, i: Item): Item[] {
  const here = state.project, copy = structuredClone(i); copy.id = uid(); const solo = from.items.filter((o): o is LowRes => o.type === 'lowres' && o.one === i.id).map((o) => ({ ...structuredClone(o), id: uid(), one: copy.id })); if (copy.type === 'prop' && copy.attach && !here.items.some((o) => o.type === 'cat' && o.parts.some((p) => p.id === copy.attach!.part))) { const { attach, x, y, rot, sx, sy } = makeProp(copy.asset, activeCat(here, state.sel)); Object.assign(copy, { attach, x, y, rot, sx, sy }); } // whoever wore it is gone
  else if (!(copy.type === 'prop' && copy.attach)) { copy.x += 60; copy.y += 30; copy.keys?.forEach((k) => { k.x += 60; k.y += 30; }); } else { copy.x += 24; copy.y += 24; }
  const extra: Item[] = [copy, ...solo];
  if (copy.type === 'cat') { const ids = new Map(copy.parts.map((p) => [p.id, uid()])); for (const p of copy.parts) p.id = ids.get(p.id)!; for (const l of from.items) if (l.type === 'lowres' && l.one && ids.has(l.one)) extra.push({ ...structuredClone(l), id: uid(), one: ids.get(l.one)! }); for (const h of heldBy(from, i as Cat)) extra.push({ ...structuredClone(h), id: uid(), attach: { cat: copy.id, part: ids.get(h.attach!.part)! } }); }
  return extra;
}
let clip: { from: Project; sel: Sel; all: string[] | null } | undefined;
export const copy = (s: Sel) => { clip = { from: state.project, sel: s, all: crowd(s) }; };
/** Pastes the copied layer, here or in another meme. Each paste lands a step further along. */
export const paste = () => { if (clip && duplicate(clip.sel, clip.from, clip.all)) copy(state.sel!); };
const LAYERS = ['back', 'part', 'neck', 'top'] as const;
/** What a layer is stacked among, lowest first: its cat's parts, or everything that isn't tied to something else. */
const peers = (p: Project, s: Sel | null): { id: string }[] => (s?.part ? catIn(p, s.item).parts : p.items.filter((i) => !tied(i)));
/** Moves a layer up or down the stack. Infinity goes all the way. */
export function arrange(s: Sel, by: number) {
  const all = crowd(s); if (all) { edit((p) => { const l = p.items.filter((i) => !tied(i)), mine = (i?: Item) => !!i && all.includes(i.id); if (Math.abs(by) === Infinity) l.sort((a, b) => (+mine(a) - +mine(b)) * Math.sign(by)); else for (let n = 0; n < l.length; n++) { const k = by > 0 ? l.length - 1 - n : n; if (mine(l[k]) && l[k + by] && !mine(l[k + by])) [l[k], l[k + by]] = [l[k + by], l[k]]; } p.items = [...l, ...p.items.filter(tied)]; }); return; }
  const i = itemOf(state.project, s), to = (n: number, len: number) => Math.min(len - 1, Math.max(0, n + by));
  if (i?.type === 'prop' && i.attach) { const a = LAYERS.indexOf(i.layer ?? 'part'), b = to(a, LAYERS.length); if (a !== b) edit((p) => { (itemOf(p, s) as Prop).layer = LAYERS[b]; }); return; }
  const l = peers(state.project, s), a = l.findIndex((o) => o.id === (s.part ?? s.item)), b = to(a, l.length); if (a >= 0 && a !== b) reorder(s, s.part ? { item: s.item, part: l[b].id } : { item: l[b].id });
}
/** One level out: from a part or something worn to its cat, from an effect to its layer, then to nothing. */
export const outer = (p: Project, s: Sel): Sel | null => { const i = itemOf(p, s); return s.part ? { item: s.item } : i?.type === 'prop' && i.attach ? { item: i.attach.cat } : i?.type === 'lowres' ? aim(p, s) : null; };
/** Selects the layer above or below, going round at the ends. */
export function step(by: 1 | -1) {
  const { project: p, sel } = state, s = sel && !sel.part && tied(itemOf(p, sel)) ? outer(p, sel) : sel, l = peers(p, s), a = l.findIndex((o) => o.id === (s?.part ?? s?.item)), next = a < 0 ? l.at(by > 0 ? 0 : -1) : l[(a + by + l.length) % l.length];
  if (next) set({ sel: s?.part ? { item: s.item, part: next.id } : { item: next.id } });
}
/** Drags one layer to another's place: whole objects among objects, parts within their cat. */
export const canReorder = (a: Sel, b: Sel) => (a.part || b.part ? !!a.part && !!b.part && a.item === b.item && a.part !== b.part : a.item !== b.item && ![a, b].some((s) => tied(itemOf(state.project, s))));
const tied = (i: Item | undefined) => !i || (i.type === 'prop' && !!i.attach) || (i.type === 'lowres' && !!i.one);
export const reorder = (a: Sel, b: Sel) => canReorder(a, b) && edit((p) => {
  const put = <T extends { id: string }>(l: T[], from: string, to: string) => { const j = l.findIndex((o) => o.id === to); l.splice(j, 0, ...l.splice(l.findIndex((o) => o.id === from), 1)); };
  if (a.part) put(catIn(p, a.item).parts, a.part, b.part!); else { const loose = p.items.filter((i) => !tied(i)), rest = p.items.filter(tied); put(loose, a.item, b.item); p.items = [...loose, ...rest]; }
});
// ---------- frames ----------
export type Mode = 'still' | 'animated' | 'frames';
export const modeOf = (p: Project): Mode => (p.filmed ? 'frames' : p.animated ? 'animated' : 'still');
export function setMode(m: Mode) {
  edit((p) => { p.animated = m === 'animated'; p.filmed = m === 'frames'; if (p.filmed && !p.frames?.length) p.frames = [newFrame(p)]; });
  set({ time: m === 'frames' ? startOf(state.project) : 0, playing: m === 'animated' && !matchMedia('(prefers-reduced-motion: reduce)').matches });
}
export function goFrame(id: string) { const { project: p } = state, f = p.frames?.find((o) => o.id === id); if (!f) return; tag = ''; if (state.playing) set({ playing: false }); set({ project: showFrame(p, f), ...keepAll(f), time: startOf(p, id) }); autosave(); }
/** Goes round at the ends. */
export const stepFrame = (by: 1 | -1) => { if (state.playing) set({ playing: false }); const { frames: l, frame, filmed } = state.project; if (!filmed || !l) return false; goFrame(l[(l.findIndex((f) => f.id === frame) + by + l.length) % l.length].id); return true; };
/** Copies the frame on the canvas, right after it, and moves on to the copy. The first time, this is what starts a frame-by-frame video. */
export function addFrame() {
  if (!state.project.filmed) setMode('frames');
  edit((p) => { const l = p.frames!, k = l.findIndex((f) => f.id === p.frame), n = newFrame(p, l[k].secs); l.splice(k + 1, 0, n); Object.assign(p, showFrame(p, n)); }); set({ time: startOf(state.project) });
}
export const dropFrame = (id: string) => { edit((p) => { const l = p.frames!, k = l.findIndex((f) => f.id === id); if (l.length < 2) return; l.splice(k, 1); if (p.frame === id) Object.assign(p, showFrame(p, l[Math.min(k, l.length - 1)])); }); set({ sel: keepSel(state.project, state.sel), time: startOf(state.project) }); };
export const moveFrame = (id: string, to: number) => { const l = state.project.frames!, k = l.findIndex((f) => f.id === id), n = Math.min(l.length - 1, Math.max(0, to)); if (k < 0 || k === n) return; edit((p) => { p.frames!.splice(n, 0, ...p.frames!.splice(k, 1)); }); set({ time: startOf(state.project) }); };
/** How long one frame shows, or all of them. */
export const setSecs = (secs: number, id?: string) => { const v = Math.min(FRAME_SECS[1], Math.max(FRAME_SECS[0], secs || FRAME_SECS[0])); edit((p) => { for (const f of p.frames!) if (!id || f.id === id) f.secs = v; }, 'secs' + (id ?? '')); set({ time: startOf(state.project) }); };
/** Puts a layer, with whatever it wears and its effects, into every other frame, replacing the same layer where there is one. */
export function spread(id: string) {
  edit((p) => {
    const own = new Set([id]); for (const i of p.items) if (i.id === id && i.type === 'cat') i.parts.forEach((q) => own.add(q.id)); for (const i of p.items) if (i.type === 'prop' && i.attach?.cat === id) own.add(i.id);
    const kin = p.items.filter((i) => own.has(i.id) || (i.type === 'lowres' && i.one && own.has(i.one))), top = kin.find((i) => i.id === id)!, cat = top.type === 'prop' && top.attach?.cat;
    for (const f of p.frames!) if (f.id !== p.frame && (!cat || f.items.some((o) => o.id === cat))) { for (const i of kin) { const k = f.items.findIndex((o) => o.id === i.id), c = structuredClone(i); if (k < 0) f.items.push(c); else f.items[k] = c; } f.rev = Date.now(); }
  });
  say('Every frame has it now');
}

// ---------- low-res and blur layers ----------
const isFx = (i: Item, blur: boolean): i is LowRes => i.type === 'lowres' && (i.blur !== undefined) === blur;
/** The topmost layer of its kind that changes everything beneath it. */
export const lowLayer = (p: Project, blur = false) => p.items.findLast((i): i is LowRes => isFx(i, blur) && !i.one);
/** What the tools should work on: with an effect selected, the layer it belongs to. */
export const aim = (p: Project, s: Sel | null): Sel | null => {
  const i = itemOf(p, s); if (i?.type !== 'lowres') return s; if (!i.one) return null;
  const on = p.items.find((o) => o.id === i.one || (o.type === 'cat' && o.parts.some((q) => q.id === i.one))); return on ? { item: on.id, part: on.id === i.one ? undefined : i.one } : null;
};
/** Adds a layer for the selected thing only, or over everything when nothing is selected. Selects the one already there instead of stacking a second. */
export function addFx(blur: boolean, all = false) {
  const { project: p, sel } = state, on = all ? null : aim(p, sel), one = on ? (on.part ?? on.item) : undefined, had = p.items.find((o) => isFx(o, blur) && o.one === one), l = had ?? (blur ? makeBlur({ one }) : makeLowRes({ one }));
  if (!had) edit((q) => q.items.push(l)); set({ sel: { item: l.id } });
}
/** Points an effect at one layer, or at everything under it. */
export const setReach = (id: string, one?: string) => edit((p) => {
  const l = p.items.find((i): i is LowRes => i.id === id && i.type === 'lowres')!, at = p.items.indexOf(l);
  if (one) { l.one = one; p.items = p.items.filter((o) => o === l || !(isFx(o, l.blur !== undefined) && o.one === one)); return; }
  let k = p.items.findIndex((i) => i.id === l.one || (i.type === 'cat' && i.parts.some((q) => q.id === l.one))); const on = p.items[k]; if (on?.type === 'prop' && on.attach) k = p.items.findIndex((i) => i.id === on.attach!.cat); delete l.one; p.items.splice(at, 1); p.items.splice(k < 0 ? p.items.length : k + (at < k ? 0 : 1), 0, l);
});
export const isLow = (p: Project, id: string, blur = false) => { const n = p.items.findIndex((i) => i.id === id); return p.items.some((i, k) => isFx(i, blur) && !i.hidden && (i.one ? i.one === id : n >= 0 && k > n)); };
/** The cat a body part or worn thing belongs to, whose effects it shares. */
export const holderOf = (p: Project, s: Sel): string | undefined => { const i = itemOf(p, s); return s.part ? s.item : i?.type === 'prop' ? i.attach?.cat : undefined; };
/** Turns low-res or blur on or off for one layer and nothing else. Only a layer lying under a full effect has to move, above it, to get out from under it. */
export const setLow = (id: string, on: boolean, blur = false) => edit((p) => {
  if (on) { if (!isLow(p, id, blur)) p.items = [...p.items.filter((o) => !(isFx(o, blur) && o.one === id)), blur ? makeBlur({ one: id }) : makeLowRes({ one: id })]; return; }
  p.items = p.items.filter((o) => !(isFx(o, blur) && o.one === id)); const n = p.items.findIndex((o) => o.id === id && !tied(o)), top = p.items.findLastIndex((o) => isFx(o, blur) && !o.one && !o.hidden);
  if (n >= 0 && n < top) p.items.splice(top, 0, ...p.items.splice(n, 1));
});
export const flag = (s: Sel, key: 'hidden' | 'locked') => { const l = crowd(s); edit((p) => { const o = target(p, s), v = !o?.[key]; for (const i of l ? p.items.filter((i) => l.includes(i.id)) : [o]) if (i) i[key] = v; }); };
