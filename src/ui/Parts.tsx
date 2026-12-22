import { HEAD_SLOTS, type Slot, type View, onHead } from '../art/cats.ts';
import { PATCH, REAL, artId, baseOf, cutOfArt, isReal, realPart } from '../art/real.ts';
import { activeCat, addPicture, addProp, alter, catIn, edit, endEdit, get, guard, say, useEditor } from '../editor.ts';
import { addAsset, facesOf, picture, tight, viewsOf } from '../library.ts';
import { FULL, paintKey, partSprite, settle } from '../render.ts';
import { type Cat, type Item, type Part, VIEW_NAMES, catName, facing, makeCat, propAt } from '../scene.ts';
import { IconButton, pickFiles } from './bits.tsx';
import { addGroup } from './subjects.ts';
import { type Crop, HEAD_CROP, Thumb } from './Thumb.tsx';

/** What the picker offers, and which layers of the cat each choice fills. */
const FACE: Slot[] = ['eyeL', 'eyeR', 'mouth', 'nose'], HEAD: Slot[] = ['head', ...HEAD_SLOTS];
const GROUPS: { name: string; words: string; slots: (Slot | 'patch')[]; /** shown assembled, and added as one picture */ whole?: Crop }[] = [
  { name: 'Whole head', words: 'face group', slots: HEAD, whole: HEAD_CROP }, { name: 'Whole face', words: 'eyes nose mouth group', slots: FACE, whole: [330, 370, 420, 330] },
  { name: 'Head', words: 'face base fur', slots: ['head'] }, { name: 'Ears', words: 'ear', slots: ['earL', 'earR'] }, { name: 'Eyes', words: 'eye', slots: ['eyeL', 'eyeR'] }, { name: 'Nose', words: 'snout', slots: ['nose'] }, { name: 'Mouth', words: 'muzzle whiskers lips', slots: ['mouth'] }, { name: 'Belly', words: 'torso body', slots: ['torso'] },
  { name: 'Front paws', words: 'arms hands', slots: ['armL', 'armR'] }, { name: 'Back paws', words: 'feet legs', slots: ['footL', 'footR'] }, { name: 'Tail', words: 'tails', slots: ['tail'] }, { name: PATCH, words: 'cover seam', slots: ['patch'] },
];
const FRAME: Crop = [0, 0, 400, 400];
/** The cut-out pictures themselves, side by side, filling the thumbnail. */
function lay(ids: string[]): Item[] {
  const cuts = ids.map((id) => cutOfArt(id)!), gap = 14, w = cuts.reduce((s, c) => s + c.w, 0) + gap * (cuts.length - 1), k = Math.min(370 / w, 370 / Math.max(...cuts.map((c) => c.h))); let x = 200 - (w * k) / 2;
  return ids.map((id, i) => { const p = { ...propAt(id, { x: x + (cuts[i].w * k) / 2, y: 200 }), sx: k / 2, sy: k / 2 }; x += (cuts[i].w + gap) * k; return p; });
}
const artOf = (cat: string, view: View, slots: (Slot | 'patch')[]) => slots.map((s) => artId(cat, view, s)).filter((id) => cutOfArt(id));

/** Swaps the artwork of these layers for another cat's, bringing back any that were deleted. */
export function wearPart(cat: Cat, slots: Slot[], from: string) {
  edit((p) => { const c = catIn(p, cat.id), own = baseOf(c.char); for (const slot of slots) for (const q of c.parts) if (q.slot === slot) { if (from === own) delete q.from; else q.from = from; delete q.hidden; } });
}
/** Drops a loose copy of a part on the canvas, at the size it has on a cat. */
const loose = (ids: string[]) => { const { w, h } = get().project; ids.forEach((id, i) => { const q = addProp(id, { x: w / 2 + (i - (ids.length - 1) / 2) * 190, y: h / 2 }); edit((p) => { const o = p.items.find((x) => x.id === q.id); if (o?.type === 'prop') Object.assign(o, { sx: 1, sy: 1, name: partName(id) }); }, 'loose'); }); };
export const partName = (id: string) => { const [, cat, , slot] = id.split('/'); return `${REAL.find((c) => c.id === cat)?.name} ${(GROUPS.find((g) => !g.whole && g.slots.includes(slot as Slot))?.name ?? 'part').toLowerCase()}`; };

const some = (c: Cat, slots: Slot[]): Cat => ({ ...c, x: 540, y: 690, sx: 1, sy: 1, rot: 0, flip: false, hidden: false, keys: undefined, motions: [], parts: c.parts.filter((q) => slots.includes(q.slot)) });
function Choices({ cat, view, slots, name, whole }: { cat?: Cat; view: View; slots: (Slot | 'patch')[]; name: string; whole?: Crop }) {
  const patch = slots[0] === 'patch', fits = !!cat && isReal(cat.char) && !patch, worn = fits ? new Set(cat.parts.filter((q) => slots.includes(q.slot)).map((q) => q.from ?? baseOf(cat.char))) : new Set<string>(), what = name.toLowerCase();
  return <ul className="cards parts">{REAL.map((c) => {
    const ids = artOf(c.id, view, slots), on = worn.size === 1 && worn.has(c.id), group = () => makeCat(c.id, { view, face: cat?.face }), free = () => (whole ? guard(addGroup(group(), slots as Slot[], `${c.name} ${what}`)) : loose(ids)); if (!ids.length) return null;
    return (
      <li key={c.id} className={`card${on ? ' on' : ''}`}>
        <button type="button" className="card-main" title={fits ? `Use ${c.name}’s ${what}` : `Add ${c.name}’s ${what}`} aria-pressed={on} draggable={!whole} onDragStart={(e) => e.dataTransfer.setData('text/prop', ids[0])} onClick={() => (fits ? wearPart(cat, slots as Slot[], c.id) : free())}><Thumb make={() => (whole ? [some(group(), slots as Slot[])] : lay(ids))} id={ids.join() + (whole ? cat?.face : '')} crop={whole ?? FRAME} /><span>{c.name}</span></button>
        {fits && <span className="card-tools"><IconButton icon="plus" label={whole ? `Add ${c.name}’s ${what} as one picture` : `Add ${c.name}’s ${what} as a separate object`} onClick={free} /></span>}
      </li>);
  })}</ul>;
}
/** The head seen from every side. Turns only the head; the plus adds that view as a picture. */
export function HeadAngles({ cat }: { cat: Cat }) {
  const views = viewsOf(cat.char), now = facing(cat, 'head'), key = JSON.stringify([cat.char, cat.face, cat.eyes, cat.body.head, cat.parts.filter((q) => q.slot === 'head' || onHead(q.slot))]);
  return <ul className="cards parts">{VIEW_ORDER.filter((v) => views.includes(v)).map((v) => (
    <li key={v} className={`card${v === now ? ' on' : ''}`}>
      <button type="button" className="card-main" aria-pressed={v === now} onClick={() => { alter(cat.id, { look: v === cat.view ? null : v }, 'look'); if (v !== 'rear' && !facesOf(cat.char, v).has(cat.face)) alter(cat.id, { face: 'blank' }, 'look'); endEdit(); }}><Thumb make={() => [{ ...some(cat, HEAD), look: v }]} id={v + key} crop={HEAD_CROP} /><span>{VIEW_NAMES[v]}</span></button>
      <span className="card-tools"><IconButton icon="plus" label={`Add this head, ${VIEW_NAMES[v].toLowerCase()}, as one picture`} onClick={() => guard(addGroup({ ...cat, look: v }, HEAD, `${catName(cat.char) ?? 'Cat'} head`))} /></span>
    </li>))}</ul>;
}
const VIEW_ORDER: View[] = ['left', 'front-left', 'front', 'front-right', 'right', 'rear'];
/** Someone's own picture of a face: goes on the head in place of the eyes, nose and mouth, and follows it. */
async function importFace(cat?: Cat) {
  const [f] = await pickFiles('image/*'), head = cat?.parts.find((q) => q.slot === 'head'); if (!f) return; if (!cat || !head) { await addPicture(f, f.name); return; }
  const q = await addPicture(f, f.name), pic = picture(q.asset)!, at = (s: Slot) => realPart(baseOf(cat.char), s, facing(cat, s)), mid = [at('eyeL') ?? at('eyeR'), at('mouth')], k = 330 / Math.max(pic.width, pic.height);
  edit((p) => { Object.assign(p.items.find((i) => i.id === q.id)!, { attach: { cat: cat.id, part: head.id }, x: mid[1]?.ax ?? 0, y: mid[0] && mid[1] ? (mid[0].ay + mid[1].ay) / 2 : -130, sx: k, sy: k }); for (const o of catIn(p, cat.id).parts) if (FACE.includes(o.slot)) o.hidden = true; }); say('Added the face. The cat’s own eyes, nose and mouth are hidden, not deleted.');
}
/** Someone's own picture in place of one part, sized to match it. */
export async function importPart(cat: Cat, part: Part) {
  const [f] = await pickFiles('image/*'); if (!f) return; const a = await addAsset(f, f.name, 'paint'), t = tight(picture(a.id)!); let b = [-80, -80, 80, 80]; await settle(() => { b = partSprite(cat, part, FULL, false, false, true)?.box ?? b; });
  const res = Math.max((t[2] - t[0]) / (b[2] - b[0]), (t[3] - t[1]) / (b[3] - b[1])); edit((p) => { const q = catIn(p, cat.id).parts.find((o) => o.id === part.id)!; q.paint = { ...q.paint, [paintKey(cat, part)]: { asset: a.id, px: (t[0] + t[2]) / 2 - ((b[0] + b[2]) / 2) * res, py: (t[1] + t[3]) / 2 - ((b[1] + b[3]) / 2) * res, res } }; });
}
/** The full parts library: every piece cut from the sheets, from the angle your cat is facing. */
export function PartsShelf({ query, onImport }: { query: string; onImport: (o: { head?: boolean }) => void }) {
  const project = useEditor((s) => s.project), sel = useEditor((s) => s.sel), cat = activeCat(project, sel), shown = GROUPS.filter((g) => !query || (g.name + ' ' + g.words).toLowerCase().includes(query)); if (!shown.length) return null;
  return <>
    {!query && <p className="note">{cat && isReal(cat.char) ? 'Click a part to give it to your cat, or drag it onto the canvas on its own.' : 'Click a part to add it to the canvas. To swap parts on a cat, pick a photo cat first.'}</p>}
    {cat && (!query || 'turn head angle rotate'.includes(query)) && <section className="group"><header><h3>Turn the head</h3></header><HeadAngles cat={cat} /></section>}
    {shown.map((g) => { const view = cat ? facing(cat, g.slots[0] === 'patch' ? 'torso' : g.slots[0]) : 'front'; return artOf(REAL[0].id, view, g.slots).length > 0 && <section key={g.name} className="group"><header><h3>{g.name}</h3>{g.whole && <button type="button" className="link" onClick={() => (g.name === 'Whole head' && cat ? onImport({ head: true }) : guard(importFace(g.name === 'Whole face' ? cat : undefined)))}>Import image</button>}</header><Choices cat={cat} view={view} slots={g.slots} name={g.name} whole={g.whole && g.name === 'Whole face' && (view === 'left' || view === 'right') ? [view === 'left' ? 170 : 490, 370, 420, 330] : g.whole} /></section>; })}
  </>;
}
/** The same choices for one selected part, in the settings panel. */
export const PartArt = ({ cat, slot }: { cat: Cat; slot: Slot }) => <Choices cat={cat} view={facing(cat, slot)} slots={[slot]} name="part" />;
/** Clicking a face first picks up the head; click again to reach the eye, ear or muzzle under the pointer. */
export function drill(cat: Cat, part: { id: string; slot: Slot }): string {
  const head = cat.parts.find((q) => q.slot === 'head' && !q.hidden && !q.locked), s = get().sel, now = s?.item === cat.id ? cat.parts.find((q) => q.id === s.part) : undefined;
  return onHead(part.slot) && head && !(now && (now.slot === 'head' || onHead(now.slot))) ? head.id : part.id;
}
