import { type ReactNode, useDeferredValue, useState } from 'react';
import { type Face, plainEyes } from '../art/cats.ts';
import { PROPS, type PropSpec } from '../art/props.ts';
import { activeCat, addPicture, alter, addProp, catIn, catSize, edit, get, guard, heldBy, insertCat, open, say, set, swapCat, useArt, useEditor, useSeen } from '../editor.ts';
import { type OwnFace, characters, facesOf, lib, picture, ranked, removeAsset, removeFrom, removePack, saveTo, toggleFav, touchRecent } from '../library.ts';
import { type Cat, type Pose, type Project, type Twist, EYES, FACE_NAMES, POSES, TEMPLATES, applyPose, facing, makeCat, makeProp, makeProject, poseFrom, propAt, uid, vary } from '../scene.ts';
import { Icon, IconButton, pickFiles } from './bits.tsx';
import { withKey } from './keys.ts';
import { PartsShelf } from './Parts.tsx';
import { BODY_CROP, CHEST_CROP, type Crop, HEAD_CROP, Thumb } from './Thumb.tsx';

const TABS = ['Cats', 'Parts', 'Poses', 'Faces', 'Props', 'Templates'] as const;
type Tab = (typeof TABS)[number];

interface CardProps { id: string; name: string; note?: string; on?: boolean; off?: string; make: () => Project | ReturnType<typeof makeProject>['items']; stamp: string; crop?: Crop; plain?: boolean; onPick: () => void; drag?: string; actions?: ReactNode }
function Card({ id, name, note, on, off, make, stamp, crop, plain, onPick, drag, actions }: CardProps) {
  const fav = lib.prefs.favs.includes(id);
  return (
    <li className={`card${on ? ' on' : ''}${off ? ' off' : ''}`}>
      <button type="button" className="card-main" onClick={onPick} disabled={!!off} title={off ?? name} aria-pressed={on} draggable={!!drag} onDragStart={(e) => drag && e.dataTransfer.setData('text/prop', drag)}>
        <Thumb make={make} id={stamp} crop={crop} plain={plain} /><span>{name}</span>{(off ?? note) && <small>{off ?? note}</small>}
      </button>
      <span className="card-tools">{actions}<IconButton icon="star" fill={fav} label={fav ? `Remove ${name} from favourites` : `Add ${name} to favourites`} on={fav} onClick={() => toggleFav(id)} /></span>
    </li>
  );
}
const Group = ({ title, children, side }: { title?: string; children: ReactNode; side?: ReactNode }) => <section className="group">{title && <header><h3>{title}</h3>{side}</header>}<ul className="cards">{children}</ul></section>;
const Trash = ({ name, onClick }: { name: string; onClick: () => void }) => <IconButton icon="trash" label={`Delete ${name}`} onClick={() => { if (confirm(`Delete “${name}”? Memes that already use it will lose it.`)) onClick(); }} />;

export function Shelf({ onImport, onVersions, open: showing, onClose }: { onVersions: () => void; onImport: (o: { pack?: string; head?: boolean }) => void; open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('Cats'), [query, setQuery] = useState(''), q = useDeferredValue(query.trim().toLowerCase());
  const project = useEditor((s) => s.project), sel = useEditor((s) => s.sel), art = useArt(), cat = activeCat(useSeen(), sel), char = cat?.char ?? 'ginger';
  const match = (...t: (string | undefined)[]) => !q || t.some((s) => s?.toLowerCase().includes(q)), see = (t: Tab) => (q ? true : tab === t);
  const look = JSON.stringify([char, cat?.view, cat?.look, cat?.face, cat?.eyes, cat?.body]); // thumbnails show your cat, so they refresh when it changes
  const posed = (pose: Pose): Cat => { const c = makeCat(char, { view: cat?.view, body: cat?.body, eyes: cat?.eyes, face: cat?.face }); applyPose(c, pose); return c; };
  const faces = cat ? facesOf(cat.char, facing(cat, 'head')) : new Set<string>();

  const cats = see('Cats') && (() => {
    const chars = ranked('cat:', characters()).filter((c) => match(c.name, c.note, 'cat')), saved = lib.presets.filter((p) => match(p.name));
    return <>
      {([['custom', 'Your cats'], ['real', 'Photo cats'], ['plush', 'Plush cats']] as const).map(([kind, title]) => { const l = chars.filter((c) => c.kind === kind); return !!l.length && <Group key={kind} title={title}>{l.map((c) => <Card key={c.id} id={'cat:' + c.id} name={c.name} note={c.note} on={c.id === cat?.char} crop={BODY_CROP} stamp={c.kind === 'custom' ? c.id + art : c.id} make={() => [makeCat(c.id, { view: undefined })]} onPick={() => swapCat(c.id)}
        actions={<><IconButton icon="plus" label={`Add ${c.name} as another cat`} onClick={() => insertCat(c.id)} />{c.kind === 'custom' && <><IconButton icon="pencil" label={`Edit ${c.name}’s artwork`} onClick={() => onImport({ pack: c.id })} /><Trash name={c.name} onClick={() => guard(removePack(c.id))} /></>}</>} />)}</Group>; })}
      {!!saved.length && <Group title="Saved characters">{saved.map((p) => <Card key={p.id} id={'preset:' + p.id} name={p.name} crop={BODY_CROP} stamp={p.id} make={() => [{ ...p.cat, x: 540, y: 690, sx: 1, sy: 1 }, ...p.extras]} onPick={() => {
        const ids = new Map(p.cat.parts.map((o) => [o.id, uid()])), c = structuredClone(p.cat), old = cat && project.items.length ? cat : undefined; c.id = uid(); c.parts.forEach((o) => (o.id = ids.get(o.id)!)); const k = catSize(project); Object.assign(c, old ? { x: old.x, y: old.y, sx: old.sx, sy: old.sy } : { x: project.w / 2, y: project.h / 2 + 150 * k, sx: k, sy: (k * c.sy) / c.sx });
        edit((s) => { if (old) s.items = s.items.filter((i) => i.id !== old.id && !(i.type === 'prop' && i.attach?.cat === old.id)); s.items.push(c, ...p.extras.map((e) => ({ ...structuredClone(e), id: uid(), ...(e.type === 'prop' && e.attach ? { attach: { cat: c.id, part: ids.get(e.attach.part)! } } : {}) }))); }); set({ sel: { item: c.id } });
      }} actions={<Trash name={p.name} onClick={() => guard(removeFrom('preset', p.id))} />} />)}</Group>}
      {!q && <div className="shelf-actions"><button type="button" onClick={() => onImport({})}>Import your own cat art</button><button type="button" disabled={!cat} onClick={() => { if (!cat) return; const name = prompt('Name this character', characters().find((c) => c.id === cat.char)?.name + ' remix'); if (name?.trim()) guard(saveTo('preset', { id: uid(), name: name.trim(), v: 2, cat: structuredClone(cat), extras: structuredClone(heldBy(project, cat)) }).then(() => say(`Saved ${name.trim()}`))); }}>Save this cat as a character</button></div>}
    </>;
  })();

  const poses = see('Poses') && (() => {
    const all = ranked('pose:', [...POSES, ...lib.poses]).filter((p) => match(p.name, 'pose'));
    return <>{!!all.length && <Group title={q ? 'Poses' : undefined}>{all.map((p) => <Card key={p.id} id={'pose:' + p.id} name={p.name} on={cat?.pose === p.id} crop={BODY_CROP} stamp={p.id + look + (lib.packs.has(char) ? art : '')} make={() => [posed(p)]} onPick={() => { if (!cat) return say('Add a cat first'); touchRecent('pose:' + p.id); edit((s) => { const c = catIn(s, cat.id); applyPose(c, p, heldBy(s, c)); if (!facesOf(c.char, c.view).has(c.face)) c.face = 'blank'; }); set({ sel: { item: cat.id } }); }} actions={p.custom && <Trash name={p.name} onClick={() => guard(removeFrom('pose', p.id))} />} />)}</Group>}
      {!q && <div className="shelf-actions"><button type="button" disabled={!cat} onClick={() => { if (!cat) return; const name = prompt('Name this pose', 'My pose'); if (name?.trim()) guard(saveTo('pose', poseFrom(cat, name.trim())).then(() => say(`Saved ${name.trim()}`))); }}>Save the current pose</button></div>}</>;
  })();

  const expr = see('Faces') && (() => {
    const all = ranked('face:', (Object.keys(FACE_NAMES) as Face[]).map((id) => ({ id, name: FACE_NAMES[id] }))).filter((f) => match(f.name, 'expression face')), own = ranked('face:', lib.faces).filter((f) => match(f.name, 'expression face'));
    return <>{cat && facing(cat, 'head') === 'rear' && !q ? <p className="note">This cat is facing away. Turn it around in the panel on the right to change its expression.</p> : !!all.length && <Group title={q ? 'Expressions' : undefined}>{all.map((f) => <Card key={f.id} id={'face:' + f.id} name={f.name} on={cat?.face === f.id} off={cat && !faces.has(f.id) ? 'No artwork yet' : undefined} crop={HEAD_CROP} stamp={f.id + JSON.stringify([char, cat?.view, cat && plainEyes(cat.eyes)]) + (lib.packs.has(char) ? art : '')} make={() => [makeCat(char, { view: cat?.view, face: f.id, eyes: plainEyes(cat?.eyes ?? EYES) })]} onPick={() => { if (!cat) return say('Add a cat first'); touchRecent('face:' + f.id); alter(cat.id, { face: f.id }); }} />)}</Group>}
      {!!own.length && <Group title="Your expressions">{own.map((f) => <Card key={f.id} id={'face:' + f.id} name={f.name} on={!!cat && sameFace(cat, f)} crop={HEAD_CROP} stamp={f.id + char + cat?.view} make={() => [makeCat(char, { view: cat?.view, face: f.face, eyes: f.eyes })]} onPick={() => { if (!cat) return say('Add a cat first'); touchRecent('face:' + f.id); alter(cat.id, { face: f.face, eyes: { ...f.eyes } }); }} actions={<Trash name={f.name} onClick={() => guard(removeFrom('face', f.id))} />} />)}</Group>}
      {!q && <div className="shelf-actions"><button type="button" disabled={!cat} onClick={() => cat && saveFace(cat)}>Save this expression</button><button type="button" onClick={() => onImport({ pack: lib.packs.has(char) ? char : undefined, head: true })}>Import another head</button></div>}</>;
  })();

  const props = see('Props') && (() => {
    const tried = (s: PropSpec) => { if (!s.fit) return [propAt(s.id, { x: 540, y: 540 })]; const c = makeCat(char === 'mochi' || !lib.packs.has(char) ? char : 'mochi'); return [c, makeProp(s.id, c)]; };
    const shown = ranked('prop:', PROPS).filter((p) => match(p.name, p.tags, 'prop')), mine = ranked('prop:', [...lib.assets.values()].filter((a) => a.kind === 'prop')).filter((a) => match(a.name));
    const card = (s: PropSpec) => <Card key={s.id} id={'prop:' + s.id} name={s.name} drag={s.id} crop={s.fit ? (s.on === 'head' ? (s.id === 'glasses' || s.id === 'shades' || s.id === 'slim' || s.id === 'daisy' ? HEAD_CROP : TALL) : CHEST_CROP) : s.group === 'scene' ? WIDE : SMALL_ITEM} stamp={s.id + (s.fit ? char : '')} make={() => tried(s)} onPick={() => addProp(s.id)} />;
    return <>
      {(['wear', 'hold', 'scene'] as const).map((g) => { const l = shown.filter((p) => p.group === g); return !!l.length && <Group key={g} title={{ wear: 'Hats and clothes', hold: 'Things to hold', scene: 'Things and furniture' }[g]}>{l.map(card)}</Group>; })}
      {!!mine.length && <Group title="My pictures">{mine.map((a) => <Card key={a.id} id={'prop:' + a.id} name={a.name} drag={a.id} stamp={a.id} make={() => [picProp(a.id)]} onPick={() => { const c = get().project; const p = addProp(a.id, { x: c.w / 2, y: c.h / 2 }); guard(fitPicture(p.id, a.blob)); }} actions={<Trash name={a.name} onClick={() => guard(removeAsset(a.id))} />} />)}</Group>}
      {!q && <div className="shelf-actions"><button type="button" onClick={() => guard(pickFiles('image/*', true).then(async (f) => { for (const x of f) await addPicture(x, x.name); }))}>Import a picture or prop</button></div>}
    </>;
  })();

  const scenes = see('Templates') && (() => {
    const all = ranked('template:', [...lib.templates.map((t) => ({ id: t.id, name: t.name, custom: true, full: true, make: () => ({ ...structuredClone(t.project), id: uid(), updated: Date.now() }) })), ...TEMPLATES]).filter((t) => match(t.name, 'template'));
    return <>
      {!q && <section className="group"><header><h3>New variation of this meme</h3></header><div className="twists">{([['cat', 'Other cat'], ['expression', 'Other face'], ['prop', 'Other prop'], ['background', 'Other colour']] as [Twist, string][]).map(([t, name]) => <button key={t} type="button" disabled={!cat} onClick={() => { const next = vary(get().project, t, characters().filter((c) => c.kind !== 'plush' || c.id === char).map((c) => c.id)); guard(open(next).then(() => say(`Made “${next.name}”. The original is in Open.`))); }}>{name}</button>)}</div><div className="shelf-actions"><button type="button" title={withKey('Make versions', 'V')} onClick={onVersions}>Make many at once</button></div></section>}
      {(['Full memes', 'One cat, ready to go'] as const).map((title, g) => { const l = all.filter((t) => !!t.full === !g); return !!l.length && <Group key={title} title={title}>{l.map((t) => <Card key={t.id} id={'template:' + t.id} name={t.name} plain={false} stamp={t.id} make={t.make} onPick={() => { touchRecent('template:' + t.id); guard(open(t.make())); }} actions={t.custom && <Trash name={t.name} onClick={() => guard(removeFrom('template', t.id))} />} />)}</Group>; })}
      {!q && <div className="shelf-actions"><button type="button" onClick={() => { const name = prompt('Name this template', project.name); if (name?.trim()) guard(saveTo('template', { id: uid(), name: name.trim(), project: structuredClone(project) }).then(() => say(`Saved ${name.trim()}`))); }}>Save this scene as a template</button></div>}
    </>;
  })();

  return (
    <aside className="shelf" aria-label="Library" hidden={!showing}>
      <div className="search"><Icon name="search" /><input type="search" placeholder="Search everything" aria-label="Search the library" title={withKey('Search the library', '/')} value={query} onChange={(e) => setQuery(e.target.value)} /><IconButton icon="close" label="Close library" keys={'\\'} onClick={onClose} /></div>
      {!q && <div className="tabs" role="tablist" aria-label="Library">{TABS.map((t) => <button key={t} type="button" role="tab" aria-selected={t === tab} onClick={() => setTab(t)}>{t}</button>)}</div>}
      <div className="shelf-scroll" role="tabpanel">{cats}{see('Parts') && <PartsShelf query={q} onImport={onImport} />}{poses}{expr}{props}{scenes}</div>
    </aside>
  );
}
export const sameFace = (c: { face?: Face; eyes?: Cat['eyes'] }, f: OwnFace) => c.face === f.face && JSON.stringify(Object.entries(c.eyes ?? {}).sort()) === JSON.stringify(Object.entries(f.eyes).sort());
/** Keeps the face the sliders made, to use on any cat. */
export const saveFace = (cat: Cat) => { const name = prompt('Name this expression', `${FACE_NAMES[cat.face]}, my way`); if (name?.trim()) guard(saveTo('face', { id: 'face-' + uid(), name: name.trim(), face: cat.face, eyes: { ...cat.eyes } }).then(() => say(`Saved ${name.trim()} under Faces`))); };
const SMALL_ITEM: Crop = [400, 390, 280, 280], WIDE: Crop = [0, 260, 1080, 700], TALL: Crop = [165, -60, 750, 780];
const picProp = (id: string) => { const c = picture(id), k = c ? 940 / Math.max(c.width, c.height) : 1; return { ...propAt(id, { x: 540, y: 540 }), sx: k, sy: k }; };
async function fitPicture(id: string, blob: Blob) { const b = await createImageBitmap(blob), { w, h } = get().project, k = Math.min(1, (w * 0.7) / b.width, (h * 0.7) / b.height); b.close(); edit((p) => { const o = p.items.find((i) => i.id === id); if (o) o.sx = o.sy = k; }, 'fit'); }
