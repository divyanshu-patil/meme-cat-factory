import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { addFrame, addFx, aim, addPicture, arrange, copy, duplicate, edit, flag, flip, get, group, guard, itemOf, modeOf, nudge as push, open, outer, paste, redo, remove, say, saveNow, selectAll, set, setMode, step, stepFrame, target, undo, ungroup, unsaved, useEditor, useArt } from './editor.ts';
import { bundle, listProjects, removeProject, unbundle } from './library.ts';
import { type Project, TEXT_STYLES, blankProject, canvases, clampSize, lengthOf, makeShape, makeText, uid } from './scene.ts';
import { Dialog, Icon, IconButton, type IconName, Shortcuts, Splitter, download, pickFiles, typeWords } from './ui/bits.tsx';
import { ExportDialog, fileName } from './ui/ExportDialog.tsx';
import { changeSel } from './ui/Changes.tsx';
import { Frames } from './ui/Frames.tsx';
import { Inspector, labelOf } from './ui/Inspector.tsx';
import { FIELD, type Group, type Row, press, show, withKey } from './ui/keys.ts';
import { MotionBar, addKey } from './ui/MotionBar.tsx';
import { PackDialog } from './ui/PackDialog.tsx';
import { type RetouchTool, Retouch } from './ui/Retouch.tsx';
import { Shelf } from './ui/Shelf.tsx';
import { SoundDialog } from './ui/SoundDialog.tsx';
import { Stage, camera, setGuides } from './ui/Stage.tsx';
import { Versions } from './ui/Versions.tsx';
import { Thumb } from './ui/Thumb.tsx';
import { type Sel, ctxOf, drawFinal, FULL } from './render.ts';
import { follow, watchSound } from './sound.ts';

type Open = { kind: 'export' } | { kind: 'keys' } | { kind: 'projects' } | { kind: 'preview' } | { kind: 'sound' } | { kind: 'versions' } | { kind: 'pack'; pack?: string; head?: boolean } | { kind: 'retouch'; tool: RetouchTool; /** what it was opened on; moving a cut-out to its own layer changes the selection */ sel: Sel | null };
const SIZES: [string, number, number][] = [['Square', 1080, 1080], ['Portrait 4:5', 1080, 1350], ['Story 9:16', 1080, 1920], ['Landscape 16:9', 1920, 1080]];

/** Changes the canvas and keeps everything centred on it. */
const resize = (w: number, h: number) => edit((p) => { const dx = (w - p.w) / 2, dy = (h - p.h) / 2; for (const f of canvases(p)) { for (const i of f.items) if (!(i.type === 'prop' && i.attach)) { i.x += dx; i.y += dy; i.keys?.forEach((k) => { k.x += dx; k.y += dy; }); } if (f.rev) f.rev = Date.now(); } p.w = w; p.h = h; });
const drop = (item: Project['items'][number]) => { edit((p) => p.items.push(item)); set({ sel: { item: item.id } }); };

type Tool = [icon: IconName, name: string, run: () => void, key: string];
// what the keyboard does to the selection; with an effect selected, that means the layer it belongs to
const unlocked = (s: Sel, run: () => unknown) => { const { project: p, more } = get(); if (!more.length && itemOf(p, s)?.locked || target(p, s)?.locked) say('That layer is locked'); else run(); };
const onLayer = (run: (s: Sel) => unknown, changes = false) => { const { project: p, sel } = get(), s = aim(p, sel); if (s) { if (changes) unlocked(s, () => run(s)); else run(s); } };
const nudge = (x: number, y: number) => onLayer((s) => push(s, x, y), true);
const stack = (by: number) => { const { sel: s } = get(); if (s) arrange(s, by); };
/** Also puts the name on the system clipboard, so a picture copied earlier doesn't get pasted instead. */
const copyLayer = (s: Sel) => { const i = itemOf(get().project, s)!; copy(s); void navigator.clipboard?.writeText(i.type === 'text' ? i.text : labelOf(i)).catch(() => {}); };

export function App() {
  const project = useEditor((s) => s.project), can = useEditor((s) => (s.past.length ? 1 : 0) + (s.future.length ? 2 : 0)), saved = useEditor((s) => s.saved), note = useEditor((s) => s.note);
  const [dialog, setDialog] = useState<Open | null>(null), [guides, showGuides] = useState(false), close = useCallback(() => setDialog(null), []), preset = SIZES.find(([, w, h]) => w === project.w && h === project.h);
  const [panes, setPanes] = useState(() => ({ shelf: 296, inspector: 292, layers: Math.round(innerHeight * 0.36), open: true, ...JSON.parse(localStorage.getItem('panes') ?? '{}') as object })), pane = (p: Partial<typeof panes>) => setPanes((s) => { const n = { ...s, ...p }; localStorage.setItem('panes', JSON.stringify(n)); return n; });
  const retouch = (tool: RetouchTool) => { set({ playing: false }); setDialog({ kind: 'retouch', tool, sel: aim(get().project, get().sel) }); }, importArt = (o: { pack?: string; head?: boolean }) => setDialog({ kind: 'pack', ...o });
  const toggleGuides = () => { setGuides(!guides); showGuides(!guides); }, picture = () => guard(pickFiles('image/*', true).then(async (f) => { for (const x of f) await addPicture(x, x.name); }));

  useEffect(watchSound, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (!document.querySelector('dialog[open]')) press(e, table.current); };
    const click = (e: MouseEvent) => { if (e.detail) (e.target as HTMLElement).closest('button')?.blur(); }; // a button clicked with the mouse shouldn't keep Space and Enter to itself
    const pasted = (e: ClipboardEvent) => { if (document.querySelector('dialog[open]')) return; const f = [...(e.clipboardData?.files ?? [])].filter((x) => x.type.startsWith('image/')); if (f.length) { e.preventDefault(); guard(addPicture(f[0], 'Pasted picture')); } else if (!(e.target as HTMLElement).matches(FIELD)) paste(); };
    const leave = (e: BeforeUnloadEvent) => { if (unsaved()) { void saveNow(); e.preventDefault(); } };
    addEventListener('keydown', key); addEventListener('click', click); addEventListener('paste', pasted); addEventListener('beforeunload', leave); return () => { removeEventListener('keydown', key); removeEventListener('click', click); removeEventListener('paste', pasted); removeEventListener('beforeunload', leave); };
  }, []);

  const mid = { x: project.w / 2, y: project.h / 2 };
  const create: Tool[] = [
    ['text', 'Text', () => { drop(makeText('type something', { x: mid.x, y: project.h * 0.1, wrap: Math.round(project.w * 0.92), ...TEXT_STYLES['Classic meme'] })); typeWords(); }, 'T'], ['rect', 'Box', () => drop(makeShape('rect', mid)), 'R'], ['ellipse', 'Oval', () => drop(makeShape('ellipse', mid)), 'O'], ['bubble', 'Bubble', () => { drop(makeShape('bubble', { x: mid.x, y: project.h * 0.2 })); typeWords(); }, 'U'], ['arrow', 'Arrow', () => drop(makeShape('arrow', mid)), 'A'], ['picture', 'Picture', picture, 'I'], ['pixels', 'Low-res', () => addFx(false), 'P'], ['blur', 'Blur', () => addFx(true), 'J'],
  ];
  const paint: Tool[] = [
    ['lasso', 'Cut out', () => retouch('lasso'), 'L'], ['brush', 'Brush', () => retouch('brush'), 'B'], ['fur', 'Fur', () => retouch('fur'), 'F'], ['eraser', 'Erase', () => retouch('eraser'), 'E'], ['clone', 'Clone', () => retouch('clone'), 'S'], ['smudge', 'Smudge', () => retouch('smudge'), 'D'], ['liquify', 'Liquify', () => retouch('liquify'), 'Y'], ['warp', 'Warp', () => retouch('warp'), 'Q'], ['tone', 'Colour', () => retouch('adjust'), 'C'],
  ];
  const rows = (l: Tool[]) => l.map(([, name, run, key]): Row => [key, name, run]), toExport = () => { set({ playing: false }); setDialog({ kind: 'export' }); }, toSound = () => setDialog({ kind: 'sound' }), toVersions = () => { set({ playing: false }); setDialog({ kind: 'versions' }); };
  const library = () => pane({ open: !panes.open }), search = () => { pane({ open: true }); setTimeout(() => document.querySelector<HTMLInputElement>('.search input')?.focus()); };
  const table = useRef<Group[]>([]); table.current = [
    ['Add', rows(create)], ['Retouch', rows(paint)],
    ['Edit', [
      ['Mod+Z', 'Undo', undo], ['Mod+Shift+Z Mod+Y', 'Redo', redo], ['Mod+C', 'Copy', () => onLayer(copyLayer)], ['Mod+X', 'Cut', () => onLayer((s) => { if (get().sel?.item === s.item) { copyLayer(s); remove(s); } }, true)], ['Mod+V', 'Paste a layer or a picture'], ['Mod+D', 'Duplicate', () => onLayer(duplicate)], ['Delete Backspace', 'Delete', () => { const { sel: s } = get(); if (s) unlocked(s, () => remove(s)); }],
      ['Enter', 'Change the words, or pick a cat’s parts', () => onLayer((s) => { const i = itemOf(get().project, s); if (i?.type !== 'cat') typeWords(); else if (!s.part) set({ sel: { item: i.id, part: (i.parts.find((q) => q.slot === 'head') ?? i.parts.at(-1))?.id } }); })], ['Escape', 'Step back out', () => { const { project: p, sel: s } = get(); if (s) set({ sel: outer(p, s) }); }]]],
    ['Layers', [
      ['Mod+A', 'Select everything', selectAll], ['', 'Select several', undefined, 'Shift-click, or drag a box'], ['Mod+G', 'Group', group], ['Mod+Shift+G', 'Ungroup', ungroup],
      ['Alt+ArrowUp', 'Select the one above', () => step(1)], ['Alt+ArrowDown', 'Select the one below', () => step(-1)], [']', 'Bring forward', () => stack(1)], ['[', 'Send backward', () => stack(-1)], ['}', 'Bring to the front', () => stack(Infinity)], ['{', 'Send to the back', () => stack(-Infinity)],
      ['ArrowLeft', 'Nudge', () => nudge(-1, 0), '← ↑ ↓ →'], ['ArrowRight', '', () => nudge(1, 0)], ['ArrowUp', '', () => nudge(0, -1)], ['ArrowDown', '', () => nudge(0, 1)], ['Shift+ArrowLeft', 'Nudge further', () => nudge(-10, 0), show('Shift+') + ' ← ↑ ↓ →'], ['Shift+ArrowRight', '', () => nudge(10, 0)], ['Shift+ArrowUp', '', () => nudge(0, -10)], ['Shift+ArrowDown', '', () => nudge(0, 10)],
      ['H', 'Hide or show', () => { const { sel: s } = get(); if (s) flag(s, 'hidden'); }], ['Shift+H', 'Flip', () => onLayer(flip, true)], ['Shift+L', 'Lock or unlock', () => { const { sel: s } = get(); if (s) flag(s, 'locked'); }]]],
    ['View', [['+ =', 'Zoom in', () => camera.zoom(1.25)], ['-', 'Zoom out', () => camera.zoom(1 / 1.25)], ['0', 'Fit to window', () => camera.fit()], ['1', 'Actual size', () => camera.actual()], ['', 'Move around', undefined, 'Hold Space and drag'], ['G', 'Guides', toggleGuides], ['\\', 'Open or close the library', library], ['/', 'Search the library', search]]],
    ['Meme', [['Mod+Enter', 'Preview', () => setDialog({ kind: 'preview' })], ['Mod+E', 'Export', toExport], ['V', 'Make versions', toVersions], ['Mod+O', 'Your memes', () => setDialog({ kind: 'projects' })], ['Mod+S', 'Save now', () => guard(saveNow().then(() => say('Saved')))], ['', 'Play or pause', undefined, 'Space'], ['M', 'Sound', () => { if (!project.animated && !project.filmed) { say('Sound is for videos. Switch to Animated or Frames first.'); return; } toSound(); }], ['K', 'Add a keyframe', addKey], ['X', 'Change the face or words from here on', changeSel], ['N', 'Duplicate as the next frame', addFrame], ['.', 'Next frame', () => stepFrame(1)], [',', 'Frame before', () => stepFrame(-1)], ['?', 'This list', () => setDialog({ kind: 'keys' })]]],
  ];
  return (
    <div className={`app${project.animated || project.filmed ? ' animated' : ''}`} style={{ '--shelf': `${panes.open ? panes.shelf : 0}px`, '--inspector': `${panes.inspector}px` } as React.CSSProperties}>
      <header className="top">
        <IconButton icon="panel" label={panes.open ? 'Close library' : 'Open library'} keys={'\\'} on={panes.open} onClick={library} />
        <h1>Meme Cat Factory</h1>
        <input className="title" aria-label="Meme name" value={project.name} onChange={(e) => edit((p) => { p.name = e.target.value; }, 'name')} />
        <span className={`saved ${saved}`} role="status">{{ saved: 'Saved', saving: 'Saving', failed: 'Not saved: this browser’s storage is full or blocked' }[saved]}</span>
        <span className="gap" />
        <button type="button" onClick={() => guard(open(blankProject()))}>New</button><button type="button" title={withKey('Your memes', 'Mod+O')} onClick={() => setDialog({ kind: 'projects' })}>Open</button>
        <IconButton icon="undo" label="Undo" keys="Mod+Z" disabled={!(can & 1)} onClick={undo} /><IconButton icon="redo" label="Redo" keys="Mod+Shift+Z" disabled={!(can & 2)} onClick={redo} />
        <label className="field inline"><span className="sr">Canvas size</span><select value={preset ? preset[0] : 'custom'} onChange={(e) => { const s = SIZES.find(([n]) => n === e.target.value); if (s) resize(s[1], s[2]); else { const v = prompt('Canvas size in pixels, width × height', `${project.w} × ${project.h}`)?.match(/(\d+)\D+(\d+)/); if (v) resize(clampSize(+v[1]), clampSize(+v[2])); } }}>{SIZES.map(([n]) => <option key={n}>{n}</option>)}<option value="custom">{preset ? 'Custom size…' : `Custom ${project.w} × ${project.h}`}</option></select></label>
        <div className="switch" role="group" aria-label="Kind of meme">{([['still', 'Still', 'One picture'], ['animated', 'Animated', 'Motions and keyframes'], ['frames', 'Frames', 'A looping video made picture by picture']] as const).map(([m, name, tip]) => <button key={m} type="button" title={tip} aria-pressed={modeOf(project) === m} onClick={() => modeOf(project) !== m && setMode(m)}>{name}</button>)}</div>
        <IconButton icon="keyboard" label="Keyboard shortcuts" keys="?" onClick={() => setDialog({ kind: 'keys' })} />
        <button type="button" title={withKey('Preview', 'Mod+Enter')} onClick={() => setDialog({ kind: 'preview' })}>Preview</button><button type="button" className="primary" title={withKey('Export', 'Mod+E')} onClick={toExport}>Export</button>
      </header>
      <Shelf onImport={importArt} onVersions={toVersions} open={panes.open} onClose={() => pane({ open: false })} />
      {panes.open && <Splitter label="Drag to resize the library" grow="right" size={panes.shelf} min={210} max={560} onSize={(shelf) => pane({ shelf })} />}
      <main className="middle">
        <nav className="rail" aria-label="Tools">{[create, paint].map((l, i) => <Fragment key={i}>{i > 0 && <hr />}{l.map(([icon, name, run, key]) => <button key={name} type="button" onClick={run} title={withKey(name, key)}><Icon name={icon} />{name}</button>)}</Fragment>)}</nav>
        <Stage guides={guides} onGuides={toggleGuides} onLibrary={panes.open ? undefined : () => pane({ open: true })} />
      </main>
      <Splitter label="Drag to resize the settings" grow="left" size={panes.inspector} min={230} max={560} onSize={(inspector) => pane({ inspector })} />
      <Inspector onImport={importArt} retouch={retouch} layers={panes.layers} onLayers={(layers) => pane({ layers })} />
      {project.animated && <MotionBar onSound={toSound} />}
      {project.filmed && <Frames onSound={toSound} />}
      {dialog?.kind === 'export' && <ExportDialog onClose={close} onSound={toSound} onVersions={toVersions} />}
      {dialog?.kind === 'versions' && <Versions onClose={close} />}
      {dialog?.kind === 'sound' && <SoundDialog onClose={close} />}
      {dialog?.kind === 'projects' && <Projects onClose={close} />}
      {dialog?.kind === 'keys' && <Shortcuts groups={table.current} onClose={close} />}
      {dialog?.kind === 'preview' && <Preview onClose={close} />}
      {dialog?.kind === 'pack' && <PackDialog pack={dialog.pack} head={dialog.head} onClose={close} />}
      {dialog?.kind === 'retouch' && <Retouch sel={dialog.sel} first={dialog.tool} onClose={close} />}
      {note && <p className={`toast${note.bad ? ' bad' : ''}`} role={note.bad ? 'alert' : 'status'} popover="manual" ref={(e) => { e?.showPopover?.(); }} key={note.id}>{note.text}</p>}
    </div>
  );
}

function Projects({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<Project[] | null>(null), here = useEditor((s) => s.project); useEffect(() => { guard(saveNow().then(listProjects).then(setList)); }, []);
  const load = () => guard(pickFiles('.json,application/json').then(async ([f]) => { if (!f) return; const p = await unbundle(f); await open({ ...p, id: uid() }); say(`Opened ${p.name}`); onClose(); }));
  return (
    <Dialog title="Your memes" onClose={onClose}>
      <div className="row"><button type="button" onClick={load}>Open a project file</button><button type="button" onClick={() => guard(bundle(here).then((b) => { download(b, `${fileName(here)}.memecat.json`); say('Saved a backup file with all its artwork'); }))}>Save this one as a file</button></div>
      {!list ? <p className="note">Loading</p> : <ul className="cards big">{list.map((p) => <li key={p.id} className={`card${p.id === here.id ? ' on' : ''}`}><button type="button" className="card-main" onClick={() => { guard(open(p)); onClose(); }}><Thumb make={() => p} id={p.id + p.updated} plain={false} /><span>{p.name}</span><small>{new Date(p.updated).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</small></button>{p.id !== here.id && <span className="card-tools"><IconButton icon="trash" label={`Delete ${p.name}`} onClick={() => { if (confirm(`Delete “${p.name}”? This can’t be undone.`)) guard(removeProject(p.id).then(() => setList(list.filter((o) => o.id !== p.id)))); }} /></span>}</li>)}</ul>}
    </Dialog>
  );
}
/** The finished meme alone, playing if it moves. */
function Preview({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null), art = useArt(), p = useEditor((s) => s.project);
  useEffect(() => { let raf = 0; const hear = follow(), c = ref.current!, t0 = performance.now(), x = ctxOf(c), draw = () => { const s = (performance.now() - t0) / 1000, end = lengthOf(p), t = p.loop ? s % end : Math.min(s, end), moves = p.animated || p.filmed; x.clearRect(0, 0, p.w, p.h); drawFinal(x, p, { t, res: FULL, still: !moves }, p.w, p.h); if (moves) { hear(p, p.loop || s < end ? t : null); raf = requestAnimationFrame(draw); } }; draw(); return () => { hear(p, null); cancelAnimationFrame(raf); }; }, [p, art]);
  return <Dialog title="Preview" onClose={onClose}><canvas ref={ref} width={p.w} height={p.h} className={`preview${p.bg.type === 'none' ? ' checks' : ''}`} /></Dialog>;
}
