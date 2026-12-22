import { type Slot, type View, onHead } from '../art/cats.ts';
import { PATCH, REAL, artId, baseOf, cutOfArt, isReal } from '../art/real.ts';
import { activeCat, addProp, catIn, edit, get, useEditor } from '../editor.ts';
import { type Cat, type Item, propAt } from '../scene.ts';
import { IconButton } from './bits.tsx';
import { type Crop, Thumb } from './Thumb.tsx';

/** What the picker offers, and which layers of the cat each choice fills. */
const GROUPS: { name: string; words: string; slots: (Slot | 'patch')[] }[] = [
  { name: 'Head', words: 'face base fur', slots: ['head'] }, { name: 'Ears', words: 'ear', slots: ['earL', 'earR'] }, { name: 'Eyes', words: 'eye', slots: ['eyeL', 'eyeR'] }, { name: 'Nose and mouth', words: 'muzzle whiskers', slots: ['mouth'] }, { name: 'Belly', words: 'torso body', slots: ['torso'] },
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
export const partName = (id: string) => { const [, cat, , slot] = id.split('/'); return `${REAL.find((c) => c.id === cat)?.name} ${(GROUPS.find((g) => g.slots.includes(slot as Slot))?.name ?? 'part').toLowerCase()}`; };

function Choices({ cat, view, slots, name }: { cat?: Cat; view: View; slots: (Slot | 'patch')[]; name: string }) {
  const patch = slots[0] === 'patch', fits = !!cat && isReal(cat.char) && !patch, now = fits ? new Set(cat.parts.filter((q) => slots.includes(q.slot)).map((q) => q.from ?? baseOf(cat.char))) : new Set<string>();
  return <ul className="cards parts">{REAL.map((c) => { const ids = artOf(c.id, view, slots); if (!ids.length) return null; return (
    <li key={c.id} className={`card${now.has(c.id) ? ' on' : ''}`}>
      <button type="button" className="card-main" title={fits ? `Use ${c.name}’s ${name.toLowerCase()}` : `Add ${c.name}’s ${name.toLowerCase()}`} aria-pressed={now.has(c.id)} draggable onDragStart={(e) => e.dataTransfer.setData('text/prop', ids[0])} onClick={() => (fits ? wearPart(cat, slots as Slot[], c.id) : loose(ids))}><Thumb make={() => lay(ids)} id={ids.join()} crop={FRAME} /><span>{c.name}</span></button>
      {fits && <span className="card-tools"><IconButton icon="plus" label={`Add ${c.name}’s ${name.toLowerCase()} as a separate object`} onClick={() => loose(ids)} /></span>}
    </li>); })}</ul>;
}
/** The full parts library: every piece cut from the sheets, from the angle your cat is facing. */
export function PartsShelf({ query }: { query: string }) {
  const project = useEditor((s) => s.project), sel = useEditor((s) => s.sel), cat = activeCat(project, sel), view = cat?.view ?? 'front', shown = GROUPS.filter((g) => !query || (g.name + ' ' + g.words).toLowerCase().includes(query)); if (!shown.length) return null;
  return <>
    {!query && <p className="note">{cat && isReal(cat.char) ? 'Click a part to give it to your cat, or drag it onto the canvas on its own.' : 'Click a part to add it to the canvas. To swap parts on a cat, pick a photo cat first.'}</p>}
    {shown.map((g) => artOf(REAL[0].id, view, g.slots).length > 0 && <section key={g.name} className="group"><header><h3>{g.name}</h3></header><Choices cat={cat} view={view} slots={g.slots} name={g.name} /></section>)}
  </>;
}
/** The same choices for one selected part, in the settings panel. */
export const PartArt = ({ cat, slot }: { cat: Cat; slot: Slot }) => <Choices cat={cat} view={cat.view} slots={[slot]} name="part" />;
/** Clicking a face first picks up the head; click again to reach the eye, ear or muzzle under the pointer. */
export function drill(cat: Cat, part: { id: string; slot: Slot }): string {
  const head = cat.parts.find((q) => q.slot === 'head' && !q.hidden && !q.locked), s = get().sel, now = s?.item === cat.id ? cat.parts.find((q) => q.id === s.part) : undefined;
  return onHead(part.slot) && head && !(now && (now.slot === 'head' || onHead(now.slot))) ? head.id : part.id;
}
