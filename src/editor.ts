// Editor state: the open project, undo history, selection and the play clock.
import { useSyncExternalStore } from 'react';
import { addAsset, artVersion, facesOf, lib, onArt, savePrefs, saveProject, touchRecent, viewsOf } from './library.ts';
import type { Moment, Sel } from './render.ts';
import { FULL } from './render.ts';
import { type Cat, type Item, type Part, type Project, type Prop, type Xf, TEMPLATES, makeCat, makeProp, propAt, restOrder, setKey, snapshot, tween, uid } from './scene.ts';

export interface State { project: Project; sel: Sel | null; time: number; playing: boolean; past: Project[]; future: Project[]; saved: 'saved' | 'saving' | 'failed'; note: { text: string; bad?: boolean; id: number } | null }
let state: State = { project: TEMPLATES[0].make(), sel: null, time: 0, playing: false, past: [], future: [], saved: 'saved', note: null };
let subs: (() => void)[] = [];
const subscribe = (f: () => void) => { subs.push(f); return () => { subs = subs.filter((g) => g !== f); }; };
export const get = () => state;
export const set = (patch: Partial<State>) => { state = { ...state, ...patch }; subs.forEach((f) => f()); };
export const useEditor = <T,>(pick: (s: State) => T): T => useSyncExternalStore(subscribe, () => pick(state));
export const useArt = () => useSyncExternalStore(onArt, artVersion);
export const watch = subscribe;

export const say = (text: string, bad = false) => { const id = Date.now(); set({ note: { text, bad, id } }); setTimeout(() => state.note?.id === id && set({ note: null }), bad ? 7000 : 2600); };
export const guard = (p: Promise<unknown>) => void p.catch((e) => { if (e?.name !== 'AbortError') { console.error(e); say(e instanceof Error ? e.message : String(e), true); } });

// ---------- history ----------
let tag = '', tagTime = 0, timer: ReturnType<typeof setTimeout> | undefined;
/** Changes the project. Repeated edits with the same tag (one drag, one slider) undo as one step. */
export function edit(change: (p: Project) => void, as = '') {
  const next = structuredClone(state.project); change(next); next.updated = Date.now();
  const same = as !== '' && as === tag && Date.now() - tagTime < 1200; tag = as; tagTime = Date.now();
  set({ project: next, past: same ? state.past : [...state.past, state.project].slice(-120), future: [] }); autosave();
}
export const endEdit = () => { tag = ''; };
const go = (from: 'past' | 'future', to: 'past' | 'future') => { const s = state[from], p = s.at(-1); if (!p) return; tag = ''; set({ project: p, [from]: s.slice(0, -1), [to]: [...state[to], state.project], sel: keepSel(p, state.sel), time: Math.min(state.time, p.duration) } as Partial<State>); autosave(); };
const keepSel = (p: Project, s: Sel | null) => { const i = s && p.items.find((o) => o.id === s.item); return !i ? null : s!.part && !(i.type === 'cat' && i.parts.some((q) => q.id === s!.part)) ? { item: i.id } : s; };
export const undo = () => go('past', 'future');
export const redo = () => go('future', 'past');
async function save() { clearTimeout(timer); timer = undefined; try { await saveProject(state.project); if (lib.prefs.last !== state.project.id) { lib.prefs.last = state.project.id; await savePrefs(); } set({ saved: 'saved' }); } catch (e) { console.error(e); set({ saved: 'failed' }); } }
function autosave() { clearTimeout(timer); if (state.saved !== 'saving') set({ saved: 'saving' }); timer = setTimeout(() => void save(), 500); }
export const saveNow = save;
export const unsaved = () => timer !== undefined;
export async function open(p: Project) { if (timer) await save(); tag = ''; const c = p.items.find((i) => i.type === 'cat'); set({ project: p, sel: c ? { item: c.id } : null, past: [], future: [], time: 0, playing: false }); await save(); }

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
export const moment = (s: State = state): Moment => ({ t: s.time, res: FULL, still: !s.project.animated });

/** Moves the selection. In a scene with keyframes this updates the keyframe under the playhead. */
export function move(s: Sel, patch: Partial<Xf>, as: string) {
  edit((p) => {
    const o = target(p, s); if (!o || o.locked) return;
    if (p.animated && o.keys?.length) { const now = { ...tween(o, state.time, p.duration, p.loop), ...patch }; if ('flip' in patch) o.flip = patch.flip; setKey(o, snapshot(now, state.time)); } else Object.assign(o, patch);
  }, as);
}
/** Position as currently shown, keyframes included. */
export const shown = (p: Project, s: Sel): Xf | undefined => { const o = target(p, s); return o && (p.animated ? tween(o, state.time, p.duration, p.loop) : o); };

// ---------- shared actions ----------
export function addProp(asset: string, where?: { x: number; y: number }) {
  const cat = activeCat(state.project, state.sel), q = where ? propAt(asset, where) : makeProp(asset, cat); touchRecent('prop:' + asset);
  edit((p) => p.items.push(q)); set({ sel: { item: q.id } }); return q;
}
export function remove(s: Sel) {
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
  edit((p) => { const c = catIn(p, cat.id); c.char = char; if (c.view !== view) turn(c, view); if (!faces.has(c.face)) c.face = 'blank'; }); set({ sel: { item: cat.id } });
}
export function insertCat(char: string) {
  const { project: p } = state, n = p.items.filter((i) => i.type === 'cat').length, k = Math.min(p.w, p.h * 0.95) / 1080, view = viewsOf(char)[0] ?? 'front', cat = makeCat(char, { view, x: p.w * (n ? 0.74 : 0.5), y: p.h / 2 + 150 * k, sx: k * (n ? 0.72 : 1) }); touchRecent('cat:' + char);
  edit((q) => { const first = q.items.find((i) => i.type === 'cat'); if (n === 1 && first && Math.abs(first.x - p.w / 2) < 60 && !first.keys?.length) { first.x = p.w * 0.27; first.sx *= 0.72; first.sy *= 0.72; } q.items.push(cat); }); set({ sel: { item: cat.id } });
}
/** Changes the camera angle but keeps the pose. */
export function turn(c: Cat, view: Cat['view']) {
  const from = restOrder(c.view), was = c.parts.map((q) => q.slot), untouched = from.every((s, i) => was[i] === s); c.view = view;
  if (untouched) { const o = restOrder(view); c.parts.sort((a, b) => o.indexOf(a.slot) - o.indexOf(b.slot)); }
}
export function duplicate(s: Sel) {
  const i = itemOf(state.project, s), q = partOf(i, s); if (!i) return;
  if (q) { const copy: Part = { ...structuredClone(q), id: uid(), x: q.x + 40, y: q.y + 20 }; edit((p) => { const c = catIn(p, i.id), k = c.parts.findIndex((o) => o.id === q.id); c.parts.splice(k + 1, 0, copy); }); set({ sel: { item: i.id, part: copy.id } }); return; }
  const copy = structuredClone(i); copy.id = uid(); if (!(copy.type === 'prop' && copy.attach)) { copy.x += 60; copy.y += 30; copy.keys?.forEach((k) => { k.x += 60; k.y += 30; }); } else { copy.x += 24; copy.y += 24; }
  const extra: Item[] = [copy];
  if (copy.type === 'cat') { const ids = new Map(copy.parts.map((p) => [p.id, uid()])); for (const p of copy.parts) p.id = ids.get(p.id)!; for (const h of heldBy(state.project, i as Cat)) extra.push({ ...structuredClone(h), id: uid(), attach: { cat: copy.id, part: ids.get(h.attach!.part)! } }); }
  edit((p) => p.items.push(...extra)); set({ sel: { item: copy.id } });
}
const LAYERS = ['back', 'part', 'neck', 'top'] as const;
export function arrange(s: Sel, by: 1 | -1) {
  edit((p) => {
    const i = itemOf(p, s)!; const hop = <T,>(l: T[], v: T) => { const a = l.indexOf(v), b = a + by; if (b >= 0 && b < l.length) [l[a], l[b]] = [l[b], l[a]]; };
    if (i.type === 'cat' && s.part) hop(i.parts, i.parts.find((q) => q.id === s.part)!);
    else if (i.type === 'prop' && i.attach) i.layer = LAYERS[Math.min(3, Math.max(0, LAYERS.indexOf(i.layer ?? 'part') + by))];
    else { const loose = p.items.filter((o) => !(o.type === 'prop' && o.attach)), held = p.items.filter((o) => o.type === 'prop' && o.attach); hop(loose, i); p.items = [...loose, ...held]; }
  });
}
export const flag = (s: Sel, key: 'hidden' | 'locked') => edit((p) => { const o = target(p, s); if (o) o[key] = !o[key]; });
