// Everything the creator owns, kept in IndexedDB: artwork, cat packs, poses, characters, templates, projects.
import { type Eyes, type Face, type Slot, type View, CATS, VIEWS, catById, onHead } from './art/cats.ts';
import { type Cut, BASES, REAL, UP, cutOfArt, isReal, realPart, upright } from './art/real.ts';
import { type Cat, type Item, type Pose, type Project, canvases, catName, upgrade } from './scene.ts';
import { alphaMask, bounds } from './pixels.ts';

export interface Asset { id: string; name: string; kind: 'prop' | 'sheet' | 'part' | 'paint' | 'photo' | 'sound' | 'font'; blob: Blob }
export type HeadArt = Face | 'blink' | 'meow';
/** One cut-out piece of an imported cat. px/py: joint inside the picture. ax/ay: joint on the body. size: canvas units per pixel. */
export interface PackPart { id: string; slot: Slot; view: View; face?: HeadArt; asset: string; px: number; py: number; ax: number; ay: number; size: number; sheet: string; rect: [number, number, number, number]; label?: number; turn?: number }
export interface Sheet { asset: string; gap: number; /** colour tolerance when a plain background was removed */ knock?: number }
export interface Pack { id: string; name: string; base?: string; sheets: Sheet[]; parts: PackPart[] }
export interface Preset { id: string; name: string; cat: Cat; extras: Project['items']; v?: number }
export interface SavedTemplate { id: string; name: string; project: Project }
/** An expression the creator made with the sliders */
export interface OwnFace { id: string; name: string; face: Face; eyes: Eyes }
export interface Prefs { favs: string[]; recent: string[] }

// ---------- database ----------
let opening: Promise<IDBDatabase> | undefined;
const db = () => (opening ??= new Promise((ok, no) => { const r = indexedDB.open('meme-cat-factory', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
const run = async <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => { const d = await db(); return new Promise((ok, no) => { const tx = d.transaction('kv', mode), r = f(tx.objectStore('kv')); tx.oncomplete = () => ok(r.result); tx.onerror = tx.onabort = () => no(tx.error ?? r.error); }); };
const put = (key: string, v: unknown) => run('readwrite', (s) => s.put(v, key));
const del = (key: string) => run('readwrite', (s) => s.delete(key));
const all = <T,>(prefix: string) => run('readonly', (s) => s.getAll(IDBKeyRange.bound(prefix + ':', prefix + ':\uffff'))) as Promise<T[]>;

export const lib = {
  assets: new Map<string, Asset>(), packs: new Map<string, Pack>(), poses: [] as Pose[], presets: [] as Preset[], templates: [] as SavedTemplate[], faces: [] as OwnFace[],
  prefs: { favs: [], recent: [] } as Prefs,
};
let listeners: (() => void)[] = [], version = 0;
/** Called whenever the library changes or new artwork finishes loading. */
export const onArt = (f: () => void) => { listeners.push(f); return () => { listeners = listeners.filter((g) => g !== f); }; };
export const artVersion = () => version;
let queued = false;
export const artChanged = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; version++; listeners.forEach((f) => f()); }); };

export async function openLibrary() {
  const [faces, assets, packs, poses, presets, templates, prefs, projects] = await Promise.all([all<OwnFace>('face'), all<Asset>('asset'), all<Pack>('pack'), all<Pose>('pose'), all<Preset>('preset'), all<SavedTemplate>('template'), run('readonly', (s) => s.get('prefs')) as Promise<Prefs | undefined>, all<Project>('project')]);
  Object.assign(lib, { faces, poses, presets, templates }); if (prefs) lib.prefs = prefs;
  for (const p of packs) { lib.packs.set(p.id, p); if (p.base) BASES.set(p.id, p.base); } for (const t of templates) upgrade(t.project); for (const t of presets) upgrade({ v: t.v, items: [t.cat] } as unknown as Project);
  const used = JSON.stringify([projects, presets, templates]); // retouch leftovers that nothing points at any more
  for (const a of assets) if (a.kind === 'paint' && !used.includes(a.id)) void del('asset:' + a.id); else lib.assets.set(a.id, a);
  await Promise.allSettled(assets.filter((a) => a.kind === 'font').map(loadFont));
  void navigator.storage?.persist?.();
}

const uid = () => crypto.randomUUID().slice(0, 13);
export async function addAsset(blob: Blob, name: string, kind: Asset['kind'], id = uid()) {
  const a: Asset = { id, name, kind, blob }; images.set(id, await decode(blob)); lib.assets.set(id, a); await put('asset:' + id, a); artChanged(); return a;
}
/** Keeps a file that isn't a picture. */
export async function addFile(blob: Blob, name: string, kind: 'sound' | 'font', id = kind + '-' + uid()) { const a: Asset = { id, name, kind, blob }; if (kind === 'font') await loadFont(a); lib.assets.set(id, a); await put('asset:' + id, a); artChanged(); return a; }
/** Makes a creator's font usable on the canvas, under its id. */
const loadFont = async (a: Asset) => { const f = new FontFace(a.id, await a.blob.arrayBuffer()); await f.load().catch(() => { throw new Error('That file isn’t a font this browser can read. Try a TTF, OTF or WOFF.'); }); document.fonts.add(f); };
export const removeAsset = async (id: string) => { lib.assets.delete(id); images.delete(id); await del('asset:' + id); artChanged(); };
export const savePack = async (p: Pack) => { lib.packs.set(p.id, p); if (p.base) BASES.set(p.id, p.base); await put('pack:' + p.id, p); artChanged(); };
export const removePack = async (id: string) => { lib.packs.delete(id); await del('pack:' + id); artChanged(); };
type Listed = { pose: Pose; preset: Preset; template: SavedTemplate; face: OwnFace };
const listOf = { pose: 'poses', preset: 'presets', template: 'templates', face: 'faces' } as const;
export async function saveTo<K extends keyof Listed>(kind: K, v: Listed[K]) { const l = lib[listOf[kind]] as Listed[K][], i = l.findIndex((o) => o.id === v.id); if (i < 0) l.push(v); else l[i] = v; await put(`${kind}:${v.id}`, v); artChanged(); }
export async function removeFrom(kind: keyof Listed, id: string) { const l = lib[listOf[kind]] as { id: string }[]; l.splice(l.findIndex((o) => o.id === id), 1); await del(`${kind}:${id}`); artChanged(); }
export const savePrefs = () => { artChanged(); return put('prefs', lib.prefs); };
export const toggleFav = (id: string) => { const f = lib.prefs.favs; lib.prefs.favs = f.includes(id) ? f.filter((x) => x !== id) : [...f, id]; void savePrefs(); };
export const touchRecent = (id: string) => { lib.prefs.recent = [id, ...lib.prefs.recent.filter((x) => x !== id)].slice(0, 24); void savePrefs(); };
/** favourites first, then recently used, then the original order */
export const ranked = <T extends { id: string }>(prefix: string, xs: T[]): T[] => { const { favs, recent } = lib.prefs, r = (x: T) => { const k = prefix + x.id, i = recent.indexOf(k); return favs.includes(k) ? -1 : i < 0 ? 99 : i; }; return [...xs].sort((a, b) => r(a) - r(b)); };

export const saveProject = (p: Project) => put('project:' + p.id, p);
export const listProjects = async () => (await all<Project>('project')).map(upgrade).sort((a, b) => b.updated - a.updated);
export const removeProject = (id: string) => del('project:' + id);

// ---------- pictures ----------
export type Picture = OffscreenCanvas;
const images = new Map<string, Picture>(), decoding = new Map<string, Promise<void>>();
/** Largest side we keep, so a phone photo can't exhaust memory */
const LIMIT = 3000;
export async function decode(blob: Blob): Promise<Picture> {
  const b = await createImageBitmap(blob), k = Math.min(1, LIMIT / Math.max(b.width, b.height)), c = new OffscreenCanvas(Math.max(1, Math.round(b.width * k)), Math.max(1, Math.round(b.height * k)));
  c.getContext('2d', { willReadFrequently: true })!.drawImage(b, 0, 0, c.width, c.height); b.close(); return c;
}
/** The photoreal cats' parts, one file each, fetched when first drawn. */
/** Ready-made backgrounds, drawn by scripts/explosion.ts. */
export const SCENES = [{ id: 'scenes/explosion', name: 'Explosion' }];
const FILES = import.meta.glob<string>(['./assets/cats/*/*/*.png', './assets/scenes/*.png'], { eager: true, query: '?url', import: 'default' }), fileOf = (id: string) => FILES[`./assets/${id}.png`];
export const known = (id: string) => lib.assets.has(id) || !!fileOf(id);
async function builtIn(id: string): Promise<Picture> {
  const file = await (await fetch(fileOf(id))).blob(), cut = cutOfArt(id); if (!cut) return decode(file); // a background, not a part of a cat
  const b = await createImageBitmap(file), { a, W, H } = upright(cut), c = new OffscreenCanvas(W, H), x = c.getContext('2d', { willReadFrequently: true })!;
  x.imageSmoothingQuality = 'high'; x.translate(W / 2, H / 2); x.rotate(a); x.scale(UP, UP); x.drawImage(b, -b.width / 2, -b.height / 2); b.close(); return c;
}
export function picture(id: string): Picture | undefined {
  const c = images.get(id), a = lib.assets.get(id); if (c || !known(id)) return c;
  if (!decoding.has(id)) decoding.set(id, (a ? decode(a.blob) : builtIn(id)).then((p) => { images.set(id, p); }, () => { images.set(id, new OffscreenCanvas(1, 1)); }).finally(() => { decoding.delete(id); artChanged(); }));
  return undefined;
}
export const picturesLoading = () => [...decoding.values()];
export const tight = (c: Picture): [number, number, number, number] => { const b = bounds(alphaMask(c.getContext('2d')!.getImageData(0, 0, c.width, c.height)), c.width); return b ? [b[0], b[1], b[0] + b[2], b[1] + b[3]] : [0, 0, c.width, c.height]; };

// ---------- characters ----------
export const characters = (): { id: string; name: string; note: string; kind: 'real' | 'plush' | 'custom' }[] => [...REAL.map((c) => ({ ...c, kind: 'real' as const })), ...CATS.map((c) => ({ id: c.id, name: c.name, note: c.note, kind: 'plush' as const })), ...[...lib.packs.values()].map((p) => ({ id: p.id, name: p.name, note: p.base ? 'edited ' + (catName(p.base) ?? 'cat') : 'imported', kind: 'custom' as const }))];
/** Artwork ready to place. px, py: joint inside the picture. ax, ay: joint on the body, or on the head for ears, eyes and muzzle. */
export interface Fit { asset: string; px: number; py: number; ax: number; ay: number; size: number; lean?: number; cut?: Cut }
export type Found = { cat: string } | { part: Fit; mirror: boolean };
/** The right artwork for a body part, or null when that angle was never drawn. Never substitutes another angle. */
export function findPart(char: string, slot: Slot, view: View, face: HeadArt = 'blank', from?: string): Found | null {
  const pack = lib.packs.get(char), base = pack ? pack.base : char, has = !!base && (isReal(base) || !!catById[base]);
  if (pack && !from) {
    const here = pack.parts.filter((p) => p.view === view), mine = here.filter((p) => p.slot === slot), heads = here.filter((p) => p.slot === 'head');
    const headFor = () => heads.find((p) => p.face === face) ?? (has && face !== 'blink' && face !== 'meow' ? undefined : heads.find((p) => (p.face ?? 'blank') === 'blank') ?? heads[0]);
    if (onHead(slot) && headFor()) return null; // an imported head brings its own ears and face
    const hit = slot === 'head' ? headFor() : mine[0]; if (hit) return { part: hit, mirror: false };
    const twin = slot === 'armL' ? 'armR' : slot === 'armR' ? 'armL' : slot === 'footL' ? 'footR' : slot === 'footR' ? 'footL' : null, t = twin && here.find((p) => p.slot === twin); if (t) return { part: t, mirror: true };
  }
  if (from || (base && isReal(base))) { const r = realPart(from ?? base!, slot, view, base && isReal(base) ? base : from); return r && { part: r, mirror: false }; }
  return onHead(slot) || (pack && !has) ? null : { cat: has ? base! : 'mochi' };
}
export function viewsOf(char: string): View[] {
  const all = Object.keys(VIEWS) as View[], pack = lib.packs.get(char);
  return !pack || pack.base ? all : all.filter((v) => pack.parts.some((p) => p.view === v && p.slot === 'head') || pack.parts.some((p) => p.view === v && p.slot === 'torso'));
}
/** Expressions this cat really has artwork for, from this angle. */
export function facesOf(char: string, view: View): Set<HeadArt> {
  const pack = lib.packs.get(char), own = new Set<HeadArt>(pack?.parts.filter((p) => p.slot === 'head' && p.view === view).map((p) => p.face ?? 'blank'));
  if ((!pack || pack.base) && view !== 'rear') for (const f of ['blank', 'happy', 'sad', 'embarrassed', 'angry', 'confused', 'sleepy', 'shocked', 'bored', 'asleep', 'blink', 'meow'] as HeadArt[]) own.add(f);
  return own;
}

// ---------- portable project files ----------
interface Bundle { format: 'meme-cat-factory'; version: 1; project: Project; packs: Pack[]; assets: { id: string; name: string; kind: Asset['kind']; data: string }[] }
const toData = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(b); });
export async function bundle(project: Project): Promise<Blob> {
  const packs = [...lib.packs.values()].filter((p) => canvases(project).some((f) => f.items.some((i) => i.type === 'cat' && i.char === p.id))), text = JSON.stringify([project, packs]);
  const assets = await Promise.all([...lib.assets.values()].filter((a) => text.includes(a.id)).map(async (a) => ({ id: a.id, name: a.name, kind: a.kind, data: await toData(a.blob) })));
  return new Blob([JSON.stringify({ format: 'meme-cat-factory', version: 1, project, packs, assets } satisfies Bundle)], { type: 'application/json' });
}
export async function unbundle(file: Blob): Promise<Project> {
  let b: Bundle; try { b = JSON.parse(await file.text()); } catch { throw new Error('That file is not a Meme Cat Factory project.'); }
  const p = b?.project, num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  if (b?.format !== 'meme-cat-factory' || !p || !Array.isArray(p.items) || !num(p.w) || !num(p.h) || p.w > 4096 || p.h > 4096 || p.w < 1 || p.h < 1 || !num(p.duration) || !p.bg || !p.shadow) throw new Error('That file is not a Meme Cat Factory project.');
  if (p.sound && !(typeof p.sound.id === 'string' && [p.sound.at, p.sound.from, p.sound.gain].every(num))) delete p.sound;
  if (p.frames && (!Array.isArray(p.frames) || !p.frames.every((f) => typeof f?.id === 'string' && num(f.secs) && f.secs > 0 && Array.isArray(f.items) && f.bg))) throw new Error('This project file is damaged: some of its frames can’t be read.');
  if (!p.items.concat(p.frames?.flatMap((f) => f.items) ?? []).every((i: Item) => ['cat', 'prop', 'text', 'shape', 'lowres'].includes(i?.type) && typeof i.id === 'string' && [i.x, i.y, i.rot, i.sx, i.sy, ...(i.type === 'lowres' ? [i.detail, i.jpeg, i.fry, i.colors, i.noise, i.blur ?? 1] : [])].every(num) && (!i.changes || (Array.isArray(i.changes) && i.changes.every((c) => num(c?.t)))) && (i.type !== 'cat' || (Array.isArray(i.parts) && i.view in VIEWS)))) throw new Error('This project file is damaged: some of its objects can’t be read.');
  for (const a of b.assets ?? []) if (!lib.assets.has(a.id)) {
    if (/^data:image\/(png|jpeg|webp|gif);base64,/.test(a.data)) await addAsset(await (await fetch(a.data)).blob(), String(a.name), a.kind, a.id);
    else if ((a.kind === 'sound' || a.kind === 'font') && /^data:((audio|video|font|application)\/[\w.+-]+)?(;[\w=.,"-]+)*;base64,/.test(a.data)) await addFile(await (await fetch(a.data)).blob(), String(a.name), a.kind, a.id);
  }
  for (const k of b.packs ?? []) if (!lib.packs.has(k.id) && Array.isArray(k.parts)) await savePack(k);
  return upgrade(p);
}
