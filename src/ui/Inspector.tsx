import { Fragment, type ReactNode, useState } from 'react';
import { OWN, type View, VIEWS, mouthOf } from '../art/cats.ts';
import { earsOf, specOf } from '../art/features.ts';
import { propById } from '../art/props.ts';
import { isReal } from '../art/real.ts';
import { activeCat, addFx, align, alter, arrange, canReorder, catIn, distribute, duplicate, edit, endEdit, flag, flip, get, group, guard, holderOf, isLow, itemOf, lowLayer, move, partOf, remove, reorder, set, setLow, setReach, shown, target, toggle, turn, ungroup, useArt, useEditor, useSeen } from '../editor.ts';
import { SCENES, addAsset, addFile, facesOf, lib, removeAsset, viewsOf } from '../library.ts';
import { type Sel, paintKey, propPaintKey } from '../render.ts';
import { type Caption, type Cat, type Item, type LowRes, type Part, type Project, type Figure, type Prop, type Side, BODY, CRUNCHES, EYES, FACE_NAMES, SLOT_NAMES, TEXT_STYLES, VIEW_NAMES, facing, isLimb, xf } from '../scene.ts';
import { Choice, Color, Icon, IconButton, type IconName, Section, Slider, Splitter, Toggle, degrees, pickFiles, pixels } from './bits.tsx';
import { HeadAngles, PartArt, importPart } from './Parts.tsx';
import { Changes } from './Changes.tsx';
import { withKey } from './keys.ts';
import { saveFace } from './Shelf.tsx';
import { attachTo, nameOfProp } from './Stage.tsx';
import type { RetouchTool } from './Retouch.tsx';

export const FONTS = ['Impact', 'Arial Rounded MT Bold', 'Comic Sans MS', 'Marker Felt', 'Helvetica Neue', 'Georgia', 'Courier New'];
export const labelOf = (i: Item) => (i.type === 'cat' ? 'Cat' : i.type === 'text' ? `“${i.text.split('\n')[0].slice(0, 22) || 'Empty text'}”` : i.type === 'shape' ? SHAPE_NAMES[i.kind] : i.type === 'lowres' ? (i.blur === undefined ? 'Low-res' : 'Blur') : nameOfProp(i.asset, i.name));
export const SHAPE_NAMES = { rect: 'Rectangle', ellipse: 'Ellipse', bubble: 'Speech bubble', arrow: 'Arrow', line: 'Line' };

const SIDES: [Side, IconName, string][] = [['left', 'alignLeft', 'left edges'], ['center', 'alignCenter', 'middles, side to side'], ['right', 'alignRight', 'right edges'], ['top', 'alignTop', 'top edges'], ['middle', 'alignMiddle', 'middles, up and down'], ['bottom', 'alignBottom', 'bottom edges']];
/** Lines the selection up: with each other, or a single layer with the canvas. */
function AlignBar({ many }: { many?: boolean }) { return <div className="aligns" role="toolbar" aria-label={many ? 'Line up' : 'Line up with the canvas'}>{SIDES.map(([side, icon, what]) => <IconButton key={side} icon={icon} label={many ? `Line up ${what}` : `Move to the ${{ left: 'left', center: 'middle, side to side', right: 'right', top: 'top', middle: 'middle, up and down', bottom: 'bottom' }[side]}`} onClick={() => align(side)} />)}</div>; }
function Several({ ids }: { ids: string[] }) {
  const p = useEditor((s) => s.project), grouped = p.items.some((i) => i.group && ids.includes(i.id)), one = grouped && new Set(p.items.filter((i) => ids.includes(i.id)).map((i) => i.group)).size === 1;
  return <Section title={`${ids.length} layers`}>
    <AlignBar many />
    {ids.length > 2 && <div className="row"><button type="button" onClick={() => distribute(0)}><Icon name="spreadX" />Space across</button><button type="button" onClick={() => distribute(1)}><Icon name="spreadY" />Space down</button></div>}
    <div className="row">{!one && <button type="button" title={withKey('Group', 'Mod+G')} onClick={group}>Group</button>}{grouped && <button type="button" title={withKey('Ungroup', 'Mod+Shift+G')} onClick={ungroup}>Ungroup</button>}</div>
    <p className="note">Shift-click a layer to add it or take it out.</p>
  </Section>;
}
function Actions({ sel }: { sel: Sel }) {
  const p = useEditor((s) => s.project), o = target(p, sel), i = itemOf(p, sel); if (!o || !i) return null;
  return (
    <div className="actions" role="toolbar" aria-label="Arrange">
      {i.type !== 'lowres' && <><IconButton icon="flip" label="Flip" keys="Shift+H" onClick={() => flip(sel)} />
      <IconButton icon="copy" label="Duplicate" keys="Mod+D" onClick={() => duplicate(sel)} /></>}
      {!(i.type === 'lowres' && i.one) && <><IconButton icon="up" label="Bring forward" keys="]" onClick={() => arrange(sel, 1)} />
      <IconButton icon="down" label="Send backward" keys="[" onClick={() => arrange(sel, -1)} /></>}
      <IconButton icon={o.locked ? 'lock' : 'open'} label={o.locked ? 'Unlock' : 'Lock in place'} keys="Shift+L" on={!!o.locked} onClick={() => flag(sel, 'locked')} />
      <IconButton icon={o.hidden ? 'shut' : 'eye'} label={o.hidden ? 'Show' : 'Hide'} keys="H" on={!!o.hidden} onClick={() => flag(sel, 'hidden')} />
      <IconButton icon="trash" label="Delete" keys="Delete" disabled={o.locked} onClick={() => remove(sel)} />
    </div>
  );
}

const nudge = (sel: Sel, patch: Parameters<typeof move>[1], what: string) => move(sel, patch, what + sel.item + (sel.part ?? ''));
function Place({ sel, scale = [0.1, 3], spin = true }: { sel: Sel; scale?: [number, number]; spin?: boolean }) {
  const p = useEditor((s) => s.project); useEditor((s) => (s.playing ? 0 : s.time)); const o = shown(p, sel); if (!o) return null; const size = Math.sqrt(o.sx * o.sy);
  return <>
    <Slider label="Size" value={size} min={scale[0]} max={Math.max(scale[1], size)} neutral={1} onChange={(v) => nudge(sel, { sx: (o.sx / size) * v, sy: (o.sy / size) * v }, 'size')} onDone={endEdit} />
    {!sel.part && <Fade sel={sel} />}
    {spin && <Slider label="Rotation" value={((o.rot + 540) % 360) - 180} min={-180} max={180} step={1} neutral={0} show={degrees} onChange={(v) => nudge(sel, { rot: v }, 'rot')} onDone={endEdit} />}
  </>;
}

function Fade({ sel }: { sel: Sel }) { const v = useEditor((s) => itemOf(s.project, sel)?.opacity) ?? 1; return <Slider label="Opacity" value={v} min={0.05} max={1} neutral={1} onChange={(v) => edit((p) => { const i = itemOf(p, sel)!; i.opacity = v; }, 'op' + sel.item)} onDone={endEdit} />; }

function CatPanel({ cat, sel, onImport, onSaveHint }: { cat: Cat; sel: Sel; onImport: (o: { pack?: string; head?: boolean }) => void; onSaveHint: ReactNode }) {
  const up = (what: string, f: (c: Cat) => void) => edit((p) => f(catIn(p, cat.id)), what + cat.id), b = cat.body, views = viewsOf(cat.char), faces = facesOf(cat.char, facing(cat, 'head')), drawn = faces.has('blink');
  const body = (k: keyof Cat['body'], label: string, min: number, max: number) => <Slider label={label} value={b[k]} min={min} max={max} neutral={1} onChange={(v) => up('b' + k, (c) => { c.body[k] = v; })} onDone={endEdit} />;
  const eyes = (k: keyof Cat['eyes'], label: string, min: number, max: number, neutral?: number, value = cat.eyes[k]!) => <Slider label={label} value={value} min={min} max={max} neutral={neutral} onChange={(v) => alter(cat.id, { eyes: { ...cat.eyes, [k]: v } }, 'e' + k)} onDone={endEdit} />, F = specOf(cat.face), lips = mouthOf(cat.face, cat.eyes);
  return <>
    <Section title="Angle">
      <div className="views">{(Object.keys(VIEWS) as View[]).map((v) => <button key={v} type="button" aria-pressed={v === cat.view} disabled={!views.includes(v)} title={views.includes(v) ? VIEW_NAMES[v] : `${VIEW_NAMES[v]}: no artwork for this angle yet`} onClick={() => up('view', (c) => { turn(c, v); if (v !== 'rear' && !facesOf(c.char, v).has(c.face)) c.face = 'blank'; })}><Facing view={v} /><span>{VIEW_NAMES[v]}</span></button>)}</div>
      {views.length < 6 && <button type="button" className="link" onClick={() => onImport({ pack: cat.char })}>Add artwork for a missing angle</button>}
    </Section>
    <Section title="Head angle"><HeadAngles cat={cat} /></Section>
    <Section title="Body" side={<button type="button" className="link" onClick={() => up('body', (c) => { c.body = { ...BODY }; })}>Reset</button>}>
      <Place sel={sel} scale={[0.2, 2.5]} />
      {body('head', 'Head size', 0.4, 2)}{body('bellyW', 'Belly width', 0.6, 2.2)}{body('bellyH', 'Belly height', 0.6, 1.7)}{body('paws', 'Paw size', 0.5, 2.2)}{body('tail', 'Tail size', 0.3, 2)}
      <Toggle label="Floor shadow" on={cat.grounded !== false} onChange={(v) => up('gr', (c) => { c.grounded = v; })} />
      <TailCurve cat={cat} />
      <button type="button" onClick={() => edit((p) => { const c = catIn(p, cat.id); for (const q of c.parts) if (!q.locked) Object.assign(q, { x: 0, y: 0, rot: 0, sx: 1, sy: 1, bend: 0, flip: false }); c.lean = xf(); delete c.pose; })}>Reset pose</button>
    </Section>
    {drawn && facing(cat, 'head') !== 'rear' && <Section title="Face" side={<button type="button" className="link" onClick={() => alter(cat.id, { eyes: { ...EYES } })}>Reset</button>}>
      {eyes('open', 'Mouth open', 0, 1, undefined, lips.open)}{eyes('smile', 'Frown or smile', -1, 1, undefined, lips.smile)}
      {eyes('lid', 'Droopy eyelids', 0, 1, undefined, cat.eyes.lid ?? (F.shut ? 1 : F.lid ?? 0))}{eyes('slant', 'Angry or sad eyes', -0.8, 0.8, undefined, cat.eyes.slant ?? F.slant ?? 0)}{isReal(cat.char) && eyes('ears', 'Ears back', -0.4, 1, undefined, earsOf(cat.face, cat.eyes))}
      {eyes('size', 'Eye size', 0.5, 1.6, 1)}{eyes('pupil', 'Pupil size', 0.2, 1.3, 1)}{eyes('gazeX', 'Look left or right', -1, 1, 0)}{eyes('gazeY', 'Look up or down', -1, 1, 0)}{eyes('cross', 'Cross-eyed', -1, 1, 0)}
      <div className="row">{OWN.some((k) => cat.eyes[k] !== undefined) && <button type="button" onClick={() => alter(cat.id, { face: cat.face })}>Back to {FACE_NAMES[cat.face].toLowerCase()}</button>}<button type="button" onClick={() => saveFace(cat)}>Save this expression</button></div>
    </Section>}
    {onSaveHint}
  </>;
}
function TailCurve({ cat }: { cat: Cat }) {
  const tail = cat.parts.find((q) => q.slot === 'tail'); if (!tail) return null; const f = (k: 'bend' | 'rot') => (v: number) => edit((p) => { catIn(p, cat.id).parts.find((q) => q.id === tail.id)![k] = v; }, 'tail' + k);
  return <><Slider label="Tail curve" value={tail.bend} min={-200} max={260} step={1} neutral={0} show={degrees} onChange={f('bend')} onDone={endEdit} /><Slider label="Tail direction" value={tail.rot} min={-180} max={180} step={1} neutral={0} show={degrees} onChange={f('rot')} onDone={endEdit} /></>;
}
/** Little head turned the way each button turns the cat. */
const Facing = ({ view }: { view: View }) => { const k = { front: 0, 'front-left': -3, 'front-right': 3, left: -6, right: 6, rear: 99 }[view]; return <svg viewBox="0 0 28 26" className="facing" aria-hidden="true"><path d="M5 3l5 4h8l5-4v11c0 6-4 9-9 9s-9-3-9-9z" />{k !== 99 && <g>{abs(k) < 6 ? [-1, 1].map((s) => <circle key={s} cx={14 + k + s * (4 - abs(k) * 0.35)} cy="13" r="1.7" />) : <circle cx={14 + k} cy="13" r="1.7" />}<path d={`M${14 + k * 1.25 - 1.4} 16.5h2.8`} /></g>}</svg>; };
const abs = Math.abs;

function PartPanel({ cat, part, sel, onImport }: { cat: Cat; part: Part; sel: Sel; onImport: (o: { pack?: string; head?: boolean }) => void }) {
  const o = shown(useEditor((s) => s.project), sel)!, up = (f: (q: Part) => void, what = '') => edit((p) => f(catIn(p, cat.id).parts.find((q) => q.id === part.id)!), what && what + part.id), key = paintKey(cat, part), swap = isReal(cat.char);
  return <>
    {part.slot === 'head' && <Section title="Head angle"><HeadAngles cat={cat} /></Section>}
    {swap && <Section title={`Swap ${SLOT_NAMES[part.slot].toLowerCase()}`}><PartArt cat={cat} slot={part.slot} /></Section>}
    <Section title={SLOT_NAMES[part.slot]} side={<button type="button" className="link" onClick={() => set({ sel: { item: cat.id } })}>Whole cat</button>}>
      <Place sel={sel} scale={[0.2, 2.5]} />
      <Slider label="Stretch wide" value={o.sx} min={0.3} max={2.5} neutral={1} onChange={(v) => nudge(sel, { sx: v }, 'sx')} onDone={endEdit} />
      <Slider label="Stretch tall" value={o.sy} min={0.3} max={2.5} neutral={1} onChange={(v) => nudge(sel, { sy: v }, 'sy')} onDone={endEdit} />
      {isLimb(part.slot) && !part.slot.startsWith('foot') && <Slider label="Curve" value={part.bend} min={-200} max={200} step={1} neutral={0} show={degrees} onChange={(v) => up((q) => { q.bend = v; }, 'bend')} onDone={endEdit} />}
      <div className="row"><button type="button" onClick={() => nudge(sel, { x: 0, y: 0 }, '')}>Snap to joint</button><button type="button" onClick={() => up((q) => Object.assign(q, { x: 0, y: 0, rot: 0, sx: 1, sy: 1, bend: 0, flip: false, keys: undefined }))}>Reset part</button></div>
      {part.paint?.[key] && <button type="button" onClick={() => up((q) => { delete q.paint![key]; })}>Undo retouching on this part</button>}
      <button type="button" onClick={() => guard(importPart(cat, part))}>Use my own picture</button>
      {part.slot === 'head' && <button type="button" onClick={() => onImport({ pack: lib.packs.has(cat.char) ? cat.char : undefined, head: true })}>Import another head</button>}
    </Section>
  </>;
}

function PropPanel({ prop, sel, project }: { prop: Prop; sel: Sel; project: Project }) {
  const spec = propById[prop.asset], up = (f: (q: Prop) => void, what = '') => edit((p) => f(p.items.find((i) => i.id === prop.id) as Prop), what && what + prop.id), cats = project.items.filter((i): i is Cat => i.type === 'cat'), wearer = cats.find((c) => c.id === prop.attach?.cat), key = propPaintKey(prop, wearer, spec?.on), first = spec?.fit;
  return <>
    <Section title={nameOfProp(prop.asset, prop.name)}>
      <Place sel={sel} scale={[0.05, 3]} />
      {(spec?.color || !spec) && <div className="row"><Color label={spec ? 'Colour' : 'Tint'} value={prop.color ?? '#f4799a'} onChange={(v) => up((q) => { q.color = v; }, 'color')} />{!spec && prop.color && <button type="button" className="link" onClick={() => up((q) => { delete q.color; })}>Remove tint</button>}</div>}
      {spec?.label && <label className="field"><span>Words on it</span><textarea rows={2} value={prop.text ?? ''} onChange={(e) => alter(prop.id, { text: e.target.value }, 'text')} /></label>}
      {prop.paint?.[key] && <button type="button" onClick={() => up((q) => { delete q.paint![key]; })}>Undo retouching</button>}
    </Section>
    <Section title="Attached to">
      <label className="field"><span className="sr">Attach to</span><select value={prop.attach ? `${prop.attach.cat}:${first ? 'wear' : prop.attach.part}` : ''} onChange={(e) => { const [c, q] = e.target.value.split(':'); if (!c) attachTo(prop.id, undefined); else attachTo(prop.id, { cat: c, part: q === 'wear' ? catIn(get().project, c).parts.find((o) => o.slot === spec!.on)!.id : q }); }}>
        {!first && <option value="">Nothing, loose on the canvas</option>}
        {cats.map((c, n) => (first ? <option key={c.id} value={`${c.id}:wear`}>Cat {n + 1}</option> : <optgroup key={c.id} label={cats.length > 1 ? `Cat ${n + 1}` : 'Cat'}>{c.parts.map((q) => <option key={q.id} value={`${c.id}:${q.id}`}>{SLOT_NAMES[q.slot]}</option>)}</optgroup>))}
      </select></label>
      {prop.attach && <Choice label="In front of" value={prop.layer ?? 'part'} options={[['back', 'Nothing'], ['part', 'That part'], ['neck', 'The paws'], ['top', 'Everything']]} onChange={(v) => up((q) => { q.layer = v; })} />}
      {!prop.attach && !spec && <Toggle label="Floor shadow" on={!!prop.grounded} onChange={(v) => up((q) => { q.grounded = v; })} />}
    </Section>
  </>;
}

function TextPanel({ text, sel }: { text: Caption; sel: Sel }) {
  const fonts = [...lib.assets.values()].filter((a) => a.kind === 'font');
  const up = (f: (q: Caption) => void, what = '') => edit((p) => f(p.items.find((i) => i.id === text.id) as Caption), what && what + text.id);
  return (
    <Section title="Caption">
      <label className="field"><span className="sr">Words</span><textarea rows={3} value={text.text} onChange={(e) => alter(text.id, { text: e.target.value }, 'text')} /></label>
      <div className="presets">{Object.entries(TEXT_STYLES).map(([name, st]) => <button key={name} type="button" onClick={() => up((q) => Object.assign(q, st))}>{name}</button>)}</div>
      <label className="field"><span>Font</span><select value={text.font} onChange={(e) => up((q) => { q.font = e.target.value; })}>{FONTS.map((f) => <option key={f}>{f}</option>)}{fonts.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}{!FONTS.includes(text.font) && !fonts.some((f) => f.id === text.font) && <option value={text.font}>Missing font</option>}</select></label>
      <div className="row"><button type="button" onClick={() => guard(pickFiles('.ttf,.otf,.woff,.woff2').then(async ([f]) => { if (!f) return; const a = await addFile(f, f.name.replace(/\.\w+$/, ''), 'font'); up((q) => { q.font = a.id; }); }))}>Add a font file</button>{fonts.some((f) => f.id === text.font) && <button type="button" onClick={() => { const f = fonts.find((x) => x.id === text.font)!; if (confirm(`Delete the font “${f.name}”? Captions that use it will change.`)) { up((q) => { q.font = FONTS[0]; }); guard(removeAsset(f.id)); } }}>Delete this font</button>}</div>
      <Fade sel={sel} />
      <Slider label="Text size" value={text.size} min={16} max={320} step={1} show={pixels} onChange={(v) => up((q) => { q.size = v; }, 'fs')} onDone={endEdit} />
      <Slider label="Rotation" value={text.rot} min={-180} max={180} step={1} neutral={0} show={degrees} onChange={(v) => nudge(sel, { rot: v }, 'rot')} onDone={endEdit} />
      <Choice label="Align" value={text.align} options={[['left', 'Left'], ['center', 'Centre'], ['right', 'Right']]} onChange={(v) => up((q) => { q.align = v; })} />
      <div className="row"><Color label="Text" value={text.color} onChange={(v) => up((q) => { q.color = v; }, 'c')} /><Color label="Outline" value={text.outlineColor} onChange={(v) => up((q) => { q.outlineColor = v; }, 'oc')} /></div>
      <Slider label="Outline width" value={text.outline} min={0} max={40} step={1} show={pixels} onChange={(v) => up((q) => { q.outline = v; }, 'o')} onDone={endEdit} />
      <Slider label="Wrap width" value={text.wrap ?? 0} min={0} max={1600} step={10} show={(v) => (v ? pixels(v) : 'Off')} onChange={(v) => up((q) => { q.wrap = v; }, 'wr')} onDone={endEdit} />
      <Toggle label="All capitals" on={!!text.caps} onChange={(v) => up((q) => { q.caps = v; })} />
      <div className="row"><Toggle label="Highlight" on={!!text.box} onChange={(v) => up((q) => { q.box = v ? '#ffffff' : undefined; })} />{text.box && <Color label="Colour" value={text.box} onChange={(v) => up((q) => { q.box = v; }, 'bx')} />}</div>
    </Section>
  );
}

function ShapePanel({ shape, sel }: { shape: Figure; sel: Sel }) {
  const up = (f: (q: Figure) => void, what = '') => edit((p) => f(p.items.find((i) => i.id === shape.id) as Figure), what && what + shape.id), line = shape.kind === 'line' || shape.kind === 'arrow';
  return (
    <Section title={SHAPE_NAMES[shape.kind]}>
      {!line && <label className="field"><span>Words inside</span><textarea rows={2} value={shape.text ?? ''} onChange={(e) => alter(shape.id, { text: e.target.value }, 'text')} /></label>}
      {!line && <div className="row"><Toggle label="Fill" on={!!shape.fill} onChange={(v) => up((q) => { q.fill = v ? '#221b31' : undefined; })} />{shape.fill && <Color label="Fill" value={shape.fill} onChange={(v) => up((q) => { q.fill = v; }, 'f')} />}<Color label="Words" value={shape.textColor} onChange={(v) => up((q) => { q.textColor = v; }, 'tc')} /></div>}
      <div className="row"><Color label={line ? 'Colour' : 'Outline'} value={shape.stroke} onChange={(v) => up((q) => { q.stroke = v; }, 'st')} /></div>
      <Slider label={line ? 'Thickness' : 'Outline width'} value={shape.strokeW} min={line ? 2 : 0} max={60} step={1} show={pixels} onChange={(v) => up((q) => { q.strokeW = v; }, 'sw')} onDone={endEdit} />
      <Slider label="Width" value={shape.w * shape.sx} min={10} max={2000} step={1} show={pixels} onChange={(v) => up((q) => { q.w = v; q.sx = 1; }, 'w')} onDone={endEdit} />
      {!line && <Slider label="Height" value={shape.h * shape.sy} min={4} max={2000} step={1} show={pixels} onChange={(v) => up((q) => { q.h = v; q.sy = 1; }, 'h')} onDone={endEdit} />}
      {shape.kind === 'rect' && <Slider label="Round corners" value={shape.radius} min={0} max={300} step={1} show={pixels} onChange={(v) => up((q) => { q.radius = v; }, 'r')} onDone={endEdit} />}
      <Slider label="Opacity" value={shape.opacity} min={0.05} max={1} neutral={1} onChange={(v) => up((q) => { q.opacity = v; }, 'op')} onDone={endEdit} />
      <Slider label="Rotation" value={shape.rot} min={-180} max={180} step={1} neutral={0} show={degrees} onChange={(v) => nudge(sel, { rot: v }, 'rot')} onDone={endEdit} />
    </Section>
  );
}

const LO = 20, detailAt = (v: number, top: number) => Math.round(LO * (top / LO) ** v), detailTo = (px: number, top: number) => Math.log(px / LO) / Math.log(top / LO);
/** What can be done to any layer: reshape its pixels, blur it, make it low-res. */
function Effects({ sel, retouch }: { sel: Sel; retouch: (t: RetouchTool) => void }) {
  const p = useEditor((s) => s.project), id = sel.part ?? sel.item, holder = holderOf(p, sel);
  return <>
    <Section title="Edit this layer"><div className="tools">{([['liquify', 'liquify', 'Liquify'], ['warp', 'warp', 'Warp'], ['brush', 'brush', 'Brush'], ['lasso', 'lasso', 'Cut out']] as const).map(([t, icon, name]) => <button key={t} type="button" onClick={() => retouch(t)}><Icon name={icon} />{name}</button>)}</div></Section>
    <Section title="Effects">{[false, true].map((blur) => {
      const on = isLow(p, id, blur), solo = p.items.find((i): i is LowRes => i.type === 'lowres' && i.one === id && (i.blur !== undefined) === blur);
      return <div key={+blur} className="effect"><Toggle label={blur ? 'Blur' : 'Low-res'} on={on} onChange={(v) => setLow(id, v, blur)} />{solo ? <Look layer={solo} project={p} /> : on ? <p className="note">Comes from the {blur ? 'blur' : 'low-res'} layer above it.</p> : holder && isLow(p, holder, blur) ? <p className="note">Already applied to the whole cat.</p> : null}</div>;
    })}</Section>
  </>;
}
function Look({ layer, project }: { layer: LowRes; project: Project }) {
  const up = (f: (c: LowRes) => void, what = '') => edit((p) => f(p.items.find((i) => i.id === layer.id) as LowRes), what && what + layer.id), s = (k: 'jpeg' | 'fry' | 'noise' | 'colors', label: string) => <Slider label={label} value={layer[k]} min={0} max={1} neutral={0} onChange={(v) => up((q) => { q[k] = v; }, 'cr' + k)} onDone={endEdit} />;
  if (layer.blur !== undefined) return <Slider label="Amount" value={layer.blur} min={2} max={120} step={1} show={pixels} onChange={(v) => up((q) => { q.blur = v; }, 'blur')} onDone={endEdit} />;
  return <>
    <div className="presets">{Object.entries(CRUNCHES).map(([name, v]) => <button key={name} type="button" onClick={() => up((q) => Object.assign(q, v))}>{name}</button>)}</div>
    <Slider label="Detail" value={detailTo(Math.min(layer.detail, project.w), project.w)} min={0} max={1} step={0.005} show={() => `${Math.min(layer.detail, project.w)} px wide`} onChange={(v) => up((q) => { q.detail = detailAt(v, project.w); }, 'crd')} onDone={endEdit} />
    {s('jpeg', 'JPEG crunch')}{s('fry', 'Deep fry')}{s('noise', 'Grain')}{s('colors', 'Fewer colours')}
    <Choice label="Blow it up" value={layer.smooth ? 'blurry' : 'blocky'} options={[['blurry', 'Blurry'], ['blocky', 'Blocky']]} onChange={(v) => up((q) => { q.smooth = v === 'blurry'; })} />
  </>;
}
/** The scene's low-res layer: shared by the scene panel and the export dialog. */
export function LowResLayer({ project }: { project: Project }) {
  const layer = lowLayer(project);
  return <>
    <Toggle label="Low-res layer" on={!!layer && !layer.hidden} onChange={(v) => { if (!layer) { const was = get().sel; addFx(false, true); set({ sel: was }); } else edit((p) => { p.items.find((i) => i.id === layer.id)!.hidden = !v; }); }} />
    {layer && !layer.hidden && <><p className="note">Degrades everything under it in the layer list. Whatever sits above it stays sharp.</p><Look layer={layer} project={project} /></>}
  </>;
}

function ScenePanel({ project }: { project: Project }) {
  const up = (f: (p: Project) => void, what = '') => edit(f, what), { bg, shadow } = project, pick = () => guard(pickFiles('image/*').then(async ([f]) => { if (!f) return; const a = await addAsset(f, f.name, 'photo'); up((p) => { p.bg.type = 'image'; p.bg.image = a.id; }); }));
  return <>
    <Section title="Background">
      <Choice label="Kind" value={bg.type} options={[['color', 'Colour'], ['gradient', 'Gradient'], ['image', 'Picture'], ['none', 'Transparent']]} onChange={(v) => (v === 'image' && !bg.image ? pick() : up((p) => { p.bg.type = v; }))} />
      {(bg.type === 'color' || bg.type === 'gradient') && <>
        <div className="swatches">{['#ffffff', '#ffd9e2', '#d5ecff', '#e2f3cd', '#fff0b8', '#e4dcff', '#221b31'].map((c) => <button key={c} type="button" style={{ background: c }} aria-label={`Background ${c}`} aria-pressed={bg.a === c} onClick={() => up((p) => { p.bg.a = c; })} />)}</div>
        <div className="row"><Color label={bg.type === 'gradient' ? 'From' : 'Custom'} value={bg.a} onChange={(v) => up((p) => { p.bg.a = v; }, 'bga')} />{bg.type === 'gradient' && <Color label="To" value={bg.b} onChange={(v) => up((p) => { p.bg.b = v; }, 'bgb')} />}</div></>}
      {bg.type === 'gradient' && <Slider label="Direction" value={bg.angle} min={0} max={360} step={1} show={degrees} onChange={(v) => up((p) => { p.bg.angle = v; }, 'bgr')} onDone={endEdit} />}
      {bg.type === 'image' && <button type="button" onClick={pick}>Choose another picture</button>}
      <div className="presets">{SCENES.map((s) => <button key={s.id} type="button" aria-pressed={bg.type === 'image' && bg.image === s.id} onClick={() => up((p) => { p.bg.type = 'image'; p.bg.image = s.id; })}>{s.name}</button>)}</div>
    </Section>
    <Section title="Low-res"><LowResLayer project={project} /></Section>
    <Section title="Floor shadow">
      <Toggle label="Show shadow" on={shadow.on} onChange={(v) => up((p) => { p.shadow.on = v; })} />
      {shadow.on && <>{([['opacity', 'Darkness', 0, 0.8], ['size', 'Shadow size', 0.3, 2], ['blur', 'Softness', 0, 1]] as const).map(([k, l, a, b]) => <Slider key={k} label={l} value={shadow[k]} min={a} max={b} onChange={(v) => up((p) => { p.shadow[k] = v; }, 'sh' + k)} onDone={endEdit} />)}</>}
    </Section>
  </>;
}

const nameOfId = (p: Project, id?: string) => { for (const i of p.items) { if (i.id === id) return i.type === 'cat' ? `Cat ${p.items.filter((o) => o.type === 'cat').indexOf(i) + 1}` : labelOf(i); const q = i.type === 'cat' && i.parts.find((o) => o.id === id); if (q) return SLOT_NAMES[q.slot]; } return undefined; };
/** Everything on the canvas, front to back. The cat being edited opens up into its parts. */
function Layers({ project, sel, height, onHeight }: { project: Project; sel: Sel | null; height: number; onHeight: (n: number) => void }) {
  const [open, setOpen] = useState(true), active = activeCat(project, sel), loose = project.items.filter((i) => !(i.type === 'prop' && i.attach) && !(i.type === 'lowres' && i.one)).reverse(); let n = project.items.filter((i) => i.type === 'cat').length + 1;
  return <>
    {open && <Splitter label="Drag to resize the layer list" grow="up" size={height} min={90} max={700} onSize={onHeight} />}
    <section className="section layers" aria-label="Layers" style={open ? { height } : undefined}><header><h3>Layers</h3><button type="button" className="link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'}</button></header>
      {open && <ul className="stack">
        {loose.map((i) => { const name = i.type === 'cat' ? `Cat ${--n}` : labelOf(i), fx = (id: string) => project.items.filter((h) => h.type === 'lowres' && h.one === id).reverse().map((h) => <Row key={h.id} nested name={labelOf(h)} sel={{ item: h.id }} o={h} />); return [
          <Row key={i.id} name={name} sel={{ item: i.id }} o={i} />, ...fx(i.id), ...project.items.filter((h) => h.type === 'prop' && h.attach?.cat === i.id).flatMap((h) => [<Row key={h.id} nested name={labelOf(h)} sel={{ item: h.id }} o={h} />, ...fx(h.id)]),
          ...(i.type === 'cat' && i === active ? [...i.parts].reverse().flatMap((q) => [<Row key={q.id} nested name={SLOT_NAMES[q.slot]} sel={{ item: i.id, part: q.id }} o={q} />, ...fx(q.id)]) : [])]; })}
        <li className={sel ? '' : 'on'}><button type="button" className="name" onClick={() => set({ sel: null })}><Icon name="picture" /> Background and shadow</button></li>
      </ul>}
    </section>
  </>;
}
let dragged: Sel | null = null; // the layer row being dragged
function Row({ name, sel, o, nested }: { name: string; sel: Sel; o: Part | Item; nested?: boolean }) {
  const now = useEditor((s) => s.sel), more = useEditor((s) => s.more), on = (now?.item === sel.item && now?.part === sel.part) || (!sel.part && more.includes(sel.item)), p = useEditor((s) => s.project), layer = 'type' in o && o.type === 'lowres', id = sel.part ?? sel.item, low = !layer && isLow(p, id), holder = holderOf(p, sel);
  const [over, setOver] = useState(false);
  return (
    <li draggable onDragStart={(e) => { dragged = sel; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/layer', id); }} onDragEnd={() => { dragged = null; }} onDragOver={(e) => { if (dragged && canReorder(dragged, sel)) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); if (dragged) reorder(dragged, sel); }}
      className={`${over ? 'over ' : ''}${on ? 'on' : ''}${o.hidden ? ' dim' : ''}${nested ? ' nested' : ''}${layer && !nested ? ' lowres' : ''}`}>
      <button type="button" className="name" onClick={(e) => (e.shiftKey || e.metaKey || e.ctrlKey ? toggle(sel.item) : set({ sel }))}>{'group' in o && o.group && <Icon name="group" />}{layer && <Icon name={(o as LowRes).blur === undefined ? 'pixels' : 'blur'} />}{name}</button>
      {on && !more.length && !(layer && nested) && <><IconButton icon="up" label={`Bring ${name} forward`} onClick={() => arrange(sel, 1)} /><IconButton icon="down" label={`Send ${name} backward`} onClick={() => arrange(sel, -1)} /></>}
      {!layer && !(holder && isLow(p, holder)) && <IconButton icon="pixels" label={low ? `Make ${name} sharp` : `Make ${name} low-res`} on={low} onClick={() => setLow(id, !low)} />}
      <IconButton icon={o.locked ? 'lock' : 'open'} label={`${o.locked ? 'Unlock' : 'Lock'} ${name}`} on={!!o.locked} onClick={() => flag(sel, 'locked')} />
      <IconButton icon={o.hidden ? 'shut' : 'eye'} label={`${o.hidden ? 'Show' : 'Hide'} ${name}`} on={!!o.hidden} onClick={() => flag(sel, 'hidden')} />
    </li>
  );
}

export function Inspector({ onImport, retouch, saveCat, layers, onLayers }: { layers: number; onLayers: (n: number) => void; onImport: (o: { pack?: string; head?: boolean }) => void; retouch: (t: RetouchTool) => void; saveCat?: ReactNode }) {
  const project = useEditor((s) => s.project), sel = useEditor((s) => s.sel), item = itemOf(useSeen(), sel), part = partOf(item, sel), more = useEditor((s) => s.more); useArt();
  return (
    <aside className="inspector" aria-label="Settings for the selection">
      <div className="settings">
      {sel && item && <Actions sel={sel} />}
      {more.length > 0 && <Several ids={[sel!.item, ...more]} />}
      {item && !more.length && <fieldset disabled={!!target(project, sel!)?.locked} className="plain">
        {!part && item.type !== 'lowres' && !(item.type === 'prop' && item.attach) && <AlignBar />}
        {project.animated && !part && item.type !== 'lowres' && <Changes item={itemOf(project, sel) ?? item} />}
        {item.type === 'cat' && !part && <CatPanel key={item.id} cat={item} sel={sel!} onImport={onImport} onSaveHint={saveCat} />}
        {item.type === 'cat' && part && <PartPanel key={part.id} cat={item} part={part} sel={sel!} onImport={onImport} />}
        {item.type === 'prop' && <PropPanel key={item.id} prop={item} sel={sel!} project={project} />}
        {item.type === 'text' && <TextPanel key={item.id} text={item} sel={sel!} />}
        {item.type === 'shape' && <ShapePanel key={item.id} shape={item} sel={sel!} />}
        {item.type === 'lowres' && <Section title={`${labelOf(item)} layer`}>
          <label className="field"><span>Applies to</span><select value={item.one ?? ''} onChange={(e) => setReach(item.id, e.target.value || undefined)}>
            <option value="">Everything under it</option>
            {project.items.filter((i) => i.type !== 'lowres').reverse().map((i) => <Fragment key={i.id}><option value={i.id}>Only {nameOfId(project, i.id)}</option>{i.type === 'cat' && [...i.parts].reverse().map((q) => <option key={q.id} value={q.id}>{'\u2003'}Only its {SLOT_NAMES[q.slot].toLowerCase()}</option>)}</Fragment>)}
          </select></label>
          <Look layer={item} project={project} />{!item.one && <p className="note">Drag it down the layer list, or drag something above it, to keep that part sharp.</p>}</Section>}
        {item.type !== 'lowres' && <Effects sel={sel!} retouch={retouch} />}
      </fieldset>}
      {!item && <ScenePanel project={project} />}
      </div>
      <Layers project={project} sel={sel} height={layers} onHeight={onLayers} />
    </aside>
  );
}
