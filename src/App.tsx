import { useCallback, useEffect, useRef, useState } from 'react';
import { addFx, aim, addPicture, arrange, duplicate, edit, get, guard, move, open, redo, remove, say, saveNow, set, shown, undo, unsaved, useEditor, useArt } from './editor.ts';
import { bundle, listProjects, removeProject, unbundle } from './library.ts';
import { type Project, TEXT_STYLES, blankProject, clampSize, makeShape, makeText, uid } from './scene.ts';
import { Dialog, Icon, IconButton, type IconName, Splitter, download, pickFiles } from './ui/bits.tsx';
import { ExportDialog, slug } from './ui/ExportDialog.tsx';
import { Inspector } from './ui/Inspector.tsx';
import { MotionBar } from './ui/MotionBar.tsx';
import { PackDialog } from './ui/PackDialog.tsx';
import { type RetouchTool, Retouch } from './ui/Retouch.tsx';
import { Shelf } from './ui/Shelf.tsx';
import { Stage, setGuides } from './ui/Stage.tsx';
import { Thumb } from './ui/Thumb.tsx';
import { ctxOf, drawFinal, FULL } from './render.ts';

type Open = { kind: 'export' } | { kind: 'projects' } | { kind: 'preview' } | { kind: 'pack'; pack?: string; head?: boolean } | { kind: 'retouch'; tool: RetouchTool };
const SIZES: [string, number, number][] = [['Square', 1080, 1080], ['Portrait 4:5', 1080, 1350], ['Story 9:16', 1080, 1920], ['Landscape 16:9', 1920, 1080]];

/** Changes the canvas and keeps everything centred on it. */
const resize = (w: number, h: number) => edit((p) => { const dx = (w - p.w) / 2, dy = (h - p.h) / 2; for (const i of p.items) if (!(i.type === 'prop' && i.attach)) { i.x += dx; i.y += dy; i.keys?.forEach((k) => { k.x += dx; k.y += dy; }); } p.w = w; p.h = h; });
const drop = (item: Project['items'][number]) => { edit((p) => p.items.push(item)); set({ sel: { item: item.id } }); };

export function App() {
  const project = useEditor((s) => s.project), can = useEditor((s) => (s.past.length ? 1 : 0) + (s.future.length ? 2 : 0)), saved = useEditor((s) => s.saved), note = useEditor((s) => s.note), sel = useEditor((s) => s.sel);
  const [dialog, setDialog] = useState<Open | null>(null), [guides, showGuides] = useState(false), close = useCallback(() => setDialog(null), []), preset = SIZES.find(([, w, h]) => w === project.w && h === project.h);
  const [panes, setPanes] = useState(() => ({ shelf: 296, inspector: 292, layers: Math.round(innerHeight * 0.36), open: true, ...JSON.parse(localStorage.getItem('panes') ?? '{}') as object })), pane = (p: Partial<typeof panes>) => setPanes((s) => { const n = { ...s, ...p }; localStorage.setItem('panes', JSON.stringify(n)); return n; });
  const retouch = (tool: RetouchTool) => { set({ playing: false }); setDialog({ kind: 'retouch', tool }); }, importArt = (o: { pack?: string; head?: boolean }) => setDialog({ kind: 'pack', ...o });
  const toggleGuides = () => { setGuides(!guides); showGuides(!guides); }, picture = () => guard(pickFiles('image/*', true).then(async (f) => { for (const x of f) await addPicture(x, x.name); }));

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement; if (document.querySelector('dialog[open]') || t.matches('input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=color]),textarea,select')) return;
      const s = get(), k = e.key.toLowerCase(), cmd = e.metaKey || e.ctrlKey; let hit = true;
      if (cmd && k === 'z') (e.shiftKey ? redo : undo)(); else if (cmd && k === 'y') redo(); else if (cmd && k === 's') guard(saveNow().then(() => say('Saved'))); else if (cmd && k === 'e') setDialog({ kind: 'export' });
      else if (cmd && k === 'd' && s.sel) duplicate(s.sel); else if (cmd) hit = false;
      else if ((k === 'delete' || k === 'backspace') && s.sel) remove(s.sel); else if (k === 'escape') set({ sel: null }); else if (k === ']' && s.sel) arrange(s.sel, 1); else if (k === '[' && s.sel) arrange(s.sel, -1);
      else if (k.startsWith('arrow') && s.sel && !t.matches('input')) { const o = shown(s.project, s.sel), d = e.shiftKey ? 20 : 2; if (o) move(s.sel, { x: o.x + (k === 'arrowright' ? d : k === 'arrowleft' ? -d : 0), y: o.y + (k === 'arrowdown' ? d : k === 'arrowup' ? -d : 0) }, 'nudge'); }
      else if (k === 'enter' && s.project.animated && !t.matches('button,input')) set({ playing: !s.playing }); else hit = false;
      if (hit) e.preventDefault();
    };
    const paste = (e: ClipboardEvent) => { if (document.querySelector('dialog[open]')) return; const f = [...(e.clipboardData?.files ?? [])].filter((x) => x.type.startsWith('image/')); if (f.length) { e.preventDefault(); guard(addPicture(f[0], 'Pasted picture')); } };
    const leave = (e: BeforeUnloadEvent) => { if (unsaved()) { void saveNow(); e.preventDefault(); } };
    addEventListener('keydown', key); addEventListener('paste', paste); addEventListener('beforeunload', leave); return () => { removeEventListener('keydown', key); removeEventListener('paste', paste); removeEventListener('beforeunload', leave); };
  }, []);

  const mid = { x: project.w / 2, y: project.h / 2 };
  const rail: ([IconName, string, () => void] | null)[] = [
    ['text', 'Text', () => drop(makeText('type something', { x: mid.x, y: project.h * 0.1, wrap: Math.round(project.w * 0.92), ...TEXT_STYLES['Classic meme'] }))], ['rect', 'Box', () => drop(makeShape('rect', mid))], ['ellipse', 'Oval', () => drop(makeShape('ellipse', mid))], ['bubble', 'Bubble', () => drop(makeShape('bubble', { x: mid.x, y: project.h * 0.2 }))], ['arrow', 'Arrow', () => drop(makeShape('arrow', mid))], ['picture', 'Picture', picture], ['pixels', 'Low-res', () => addFx(false)], ['blur', 'Blur', () => addFx(true)], null,
    ['lasso', 'Cut out', () => retouch('lasso')], ['brush', 'Brush', () => retouch('brush')], ['fur', 'Fur', () => retouch('fur')], ['eraser', 'Erase', () => retouch('eraser')], ['clone', 'Clone', () => retouch('clone')], ['smudge', 'Smudge', () => retouch('smudge')], ['liquify', 'Liquify', () => retouch('liquify')], ['warp', 'Warp', () => retouch('warp')], ['tone', 'Colour', () => retouch('adjust')],
  ];
  return (
    <div className={`app${project.animated ? ' animated' : ''}`} style={{ '--shelf': `${panes.open ? panes.shelf : 0}px`, '--inspector': `${panes.inspector}px` } as React.CSSProperties}>
      <header className="top">
        <IconButton icon="panel" label={panes.open ? 'Close library' : 'Open library'} on={panes.open} onClick={() => pane({ open: !panes.open })} />
        <h1>Meme Cat Factory</h1>
        <input className="title" aria-label="Meme name" value={project.name} onChange={(e) => edit((p) => { p.name = e.target.value; }, 'name')} />
        <span className={`saved ${saved}`} role="status">{{ saved: 'Saved', saving: 'Saving', failed: 'Not saved: this browser’s storage is full or blocked' }[saved]}</span>
        <span className="gap" />
        <button type="button" onClick={() => guard(open(blankProject()))}>New</button><button type="button" onClick={() => setDialog({ kind: 'projects' })}>Open</button>
        <IconButton icon="undo" label="Undo" disabled={!(can & 1)} onClick={undo} /><IconButton icon="redo" label="Redo" disabled={!(can & 2)} onClick={redo} />
        <label className="field inline"><span className="sr">Canvas size</span><select value={preset ? preset[0] : 'custom'} onChange={(e) => { const s = SIZES.find(([n]) => n === e.target.value); if (s) resize(s[1], s[2]); else { const v = prompt('Canvas size in pixels, width × height', `${project.w} × ${project.h}`)?.match(/(\d+)\D+(\d+)/); if (v) resize(clampSize(+v[1]), clampSize(+v[2])); } }}>{SIZES.map(([n]) => <option key={n}>{n}</option>)}<option value="custom">{preset ? 'Custom size…' : `Custom ${project.w} × ${project.h}`}</option></select></label>
        <div className="switch" role="group" aria-label="Still or animated"><button type="button" aria-pressed={!project.animated} onClick={() => { edit((p) => { p.animated = false; }); set({ playing: false, time: 0 }); }}>Still</button><button type="button" aria-pressed={project.animated} onClick={() => { edit((p) => { p.animated = true; }); set({ playing: !matchMedia('(prefers-reduced-motion: reduce)').matches, time: 0 }); }}>Animated</button></div>
        <button type="button" onClick={() => setDialog({ kind: 'preview' })}>Preview</button><button type="button" className="primary" onClick={() => { set({ playing: false }); setDialog({ kind: 'export' }); }}>Export</button>
      </header>
      <Shelf onImport={importArt} open={panes.open} onClose={() => pane({ open: false })} />
      {panes.open && <Splitter label="Drag to resize the library" grow="right" size={panes.shelf} min={210} max={560} onSize={(shelf) => pane({ shelf })} />}
      <main className="middle">
        <nav className="rail" aria-label="Tools">{rail.map((r, i) => (r ? <button key={r[1]} type="button" onClick={r[2]} title={r[1]}><Icon name={r[0]} />{r[1]}</button> : <hr key="gap" />))}</nav>
        <Stage guides={guides} onGuides={toggleGuides} onLibrary={panes.open ? undefined : () => pane({ open: true })} />
      </main>
      <Splitter label="Drag to resize the settings" grow="left" size={panes.inspector} min={230} max={560} onSize={(inspector) => pane({ inspector })} />
      <Inspector onImport={importArt} retouch={retouch} layers={panes.layers} onLayers={(layers) => pane({ layers })} />
      {project.animated && <MotionBar />}
      {dialog?.kind === 'export' && <ExportDialog onClose={close} />}
      {dialog?.kind === 'projects' && <Projects onClose={close} />}
      {dialog?.kind === 'preview' && <Preview onClose={close} />}
      {dialog?.kind === 'pack' && <PackDialog pack={dialog.pack} head={dialog.head} onClose={close} />}
      {dialog?.kind === 'retouch' && <Retouch sel={aim(get().project, sel)} first={dialog.tool} onClose={close} />}
      {note && <p className={`toast${note.bad ? ' bad' : ''}`} role={note.bad ? 'alert' : 'status'} popover="manual" ref={(e) => { e?.showPopover?.(); }} key={note.id}>{note.text}</p>}
    </div>
  );
}

function Projects({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<Project[] | null>(null), here = useEditor((s) => s.project); useEffect(() => { guard(saveNow().then(listProjects).then(setList)); }, []);
  const load = () => guard(pickFiles('.json,application/json').then(async ([f]) => { if (!f) return; const p = await unbundle(f); await open({ ...p, id: uid() }); say(`Opened ${p.name}`); onClose(); }));
  return (
    <Dialog title="Your memes" onClose={onClose}>
      <div className="row"><button type="button" onClick={load}>Open a project file</button><button type="button" onClick={() => guard(bundle(here).then((b) => { download(b, `${slug(here)}.memecat.json`); say('Saved a backup file with all its artwork'); }))}>Save this one as a file</button></div>
      {!list ? <p className="note">Loading</p> : <ul className="cards big">{list.map((p) => <li key={p.id} className={`card${p.id === here.id ? ' on' : ''}`}><button type="button" className="card-main" onClick={() => { guard(open(p)); onClose(); }}><Thumb make={() => p} id={p.id + p.updated} plain={false} /><span>{p.name}</span><small>{new Date(p.updated).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</small></button>{p.id !== here.id && <span className="card-tools"><IconButton icon="trash" label={`Delete ${p.name}`} onClick={() => { if (confirm(`Delete “${p.name}”? This can’t be undone.`)) guard(removeProject(p.id).then(() => setList(list.filter((o) => o.id !== p.id)))); }} /></span>}</li>)}</ul>}
    </Dialog>
  );
}
/** The finished meme alone, playing if it moves. */
function Preview({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null), art = useArt(), p = useEditor((s) => s.project);
  useEffect(() => { let raf = 0; const c = ref.current!, t0 = performance.now(), x = ctxOf(c), draw = () => { const s = (performance.now() - t0) / 1000, t = p.loop ? s % p.duration : Math.min(s, p.duration); x.clearRect(0, 0, p.w, p.h); drawFinal(x, p, { t, res: FULL, still: !p.animated }, p.w, p.h); if (p.animated) raf = requestAnimationFrame(draw); }; draw(); return () => cancelAnimationFrame(raf); }, [p, art]);
  return <Dialog title="Preview" onClose={onClose}><canvas ref={ref} width={p.w} height={p.h} className={`preview${p.bg.type === 'none' ? ' checks' : ''}`} /></Dialog>;
}
