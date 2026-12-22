import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import type { Face } from '../art/cats.ts';
import { PROPS } from '../art/props.ts';
import { activeCat, get, guard, open, say, useArt, useEditor } from '../editor.ts';
import { zip } from '../encode.ts';
import { characters, facesOf, lib, saveProject, viewsOf } from '../library.ts';
import { type Format, bytes, makeFile, movingFormat, slug } from '../output.ts';
import { type Cat, type Picks, FACE_NAMES, VERSIONS_MAX, facing, versions } from '../scene.ts';
import { Choice, Dialog, download } from './bits.tsx';
import { firstOutput, switchTo } from './ExportDialog.tsx';
import { Thumb } from './Thumb.tsx';

const NONE: Picks = { cats: [], faces: [], words: [], colours: [], props: [] }, COLOURS = ['#ffffff', '#ffd9e2', '#d5ecff', '#e2f3cd', '#fff0b8', '#e4dcff', '#ffd9b8', '#221b31'];
const WEAR = PROPS.filter((p) => p.group === 'wear');
/** A new cat may not have this angle or expression drawn. */
const fit = (c: Cat) => { const v = viewsOf(c.char); if (!v.includes(c.view)) c.view = v[0] ?? 'front'; if (c.look && !v.includes(c.look)) delete c.look; if (!facesOf(c.char, facing(c, 'head')).has(c.face)) c.face = 'blank'; };

/** One meme, many ways: choose what should differ, tick the good ones, export them together. */
export function Versions({ onClose }: { onClose: () => void }) {
  const base = useEditor((s) => s.project), who = useRef(activeCat(base, get().sel)?.id).current, [picks, setPicks] = useState(NONE), [text, setText] = useState(''), [good, setGood] = useState<Set<string>>(new Set()), [out, setOut] = useState(() => firstOutput(base)), [progress, setProgress] = useState<number | null>(null), stop = useRef<AbortController | null>(null); useArt();
  const all = useMemo(() => versions(base, { ...picks, words: text.split('\n').map((l) => l.trim()).filter(Boolean) }, who, fit), [base, picks, text, who]), list = all.list, ticked = list.filter((v) => good.has(v.key)), moving = base.animated || !!base.filmed;
  useEffect(() => () => stop.current?.abort(new DOMException('Closed', 'AbortError')), []);
  const flip = <T,>(l: T[], v: T) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v]), pick = <K extends 'cats' | 'colours' | 'props'>(k: K, v: string) => setPicks((s) => ({ ...s, [k]: flip(s[k], v) }));
  const pickFace = (id: string, face: Face, eyes?: Cat['eyes']) => setPicks((s) => ({ ...s, faces: s.faces.some((f) => f.id === id) ? s.faces.filter((f) => f.id !== id) : [...s.faces, { id, face, eyes, name: lib.faces.find((f) => f.id === id)?.name ?? FACE_NAMES[face] }] }));
  const some = <T,>(l: T[], n: number) => [...l].sort(() => Math.random() - 0.5).slice(0, n);
  const surprise = () => { setGood(new Set()); setPicks({ ...NONE, cats: some(characters().filter((c) => c.kind === 'real'), 3).map((c) => c.id), faces: some(Object.keys(FACE_NAMES) as Face[], 4).map((f) => ({ id: f, face: f, name: FACE_NAMES[f] })) }); };

  async function run() {
    const ac = (stop.current = new AbortController()), files: { name: string; data: Uint8Array }[] = []; setProgress(0);
    try {
      for (const [i, v] of ticked.entries()) { const b = await makeFile(v.project, out, (d) => setProgress((i + d) / ticked.length), ac.signal); if (ac.signal.aborted) throw ac.signal.reason; files.push({ name: `${String(i + 1).padStart(2, '0')}-${slug(v.project.name) || 'cat-meme'}.${out.format}`, data: new Uint8Array(await b.arrayBuffer()) }); setProgress((i + 1) / ticked.length); }
      if (files.length === 1) download(new Blob([files[0].data as BlobPart]), files[0].name); else { const z = new Blob([zip(files) as BlobPart], { type: 'application/zip' }); download(z, `${slug(base.name) || 'cat-memes'}-${files.length}-versions.zip`); say(`Exported ${files.length} versions in one zip, ${bytes(z.size)}`); } onClose();
    } catch (e) { if ((e as Error).name !== 'AbortError') { console.error(e); say(e instanceof Error ? e.message : 'The export failed', true); } } finally { setProgress(null); }
  }
  const keep = () => guard((async () => { for (const v of ticked) await saveProject(v.project); say(`${ticked.length === 1 ? 'It is' : `All ${ticked.length} are`} under Open now`); })());
  const chips = (label: string, kids: ReactNode) => <section><h3>{label}</h3><div className="presets">{kids}</div></section>, chip = (id: string, name: string, on: boolean, run: () => void) => <button key={id} type="button" aria-pressed={on} onClick={run}>{name}</button>;
  return (
    <Dialog title="Versions" wide onClose={onClose}>
      <div className="versions">
        <div className="axes">
          <button type="button" onClick={surprise} disabled={!who}>Surprise me</button>
          {who && chips('Cats', characters().map((c) => chip(c.id, c.name, picks.cats.includes(c.id), () => pick('cats', c.id))))}
          {who && chips('Faces', [...(Object.keys(FACE_NAMES) as Face[]).map((f) => chip(f, FACE_NAMES[f], picks.faces.some((x) => x.id === f), () => pickFace(f, f))), ...lib.faces.map((f) => chip(f.id, f.name, picks.faces.some((x) => x.id === f.id), () => pickFace(f.id, f.face, f.eyes)))])}
          <section><h3>Captions</h3><label><span className="sr">One version per line</span><textarea rows={4} value={text} placeholder={'one caption per line\ntop words | bottom words'} onChange={(e) => setText(e.target.value)} /></label></section>
          {who && chips('Wearing', WEAR.map((w) => chip(w.id, w.name, picks.props.includes(w.id), () => pick('props', w.id))))}
          <section><h3>Background</h3><div className="swatches">{COLOURS.map((c) => <button key={c} type="button" style={{ background: c }} aria-label={`Background ${c}`} aria-pressed={picks.colours.includes(c)} onClick={() => pick('colours', c)} />)}</div></section>
        </div>
        <div className="grid">
          <div className="row"><p className="note">{list.length < 2 ? 'Choose what should differ. Every combination shows up here.' : all.total > VERSIONS_MAX ? `That makes ${all.total}. Here are the first ${VERSIONS_MAX}; choose fewer to see the rest.` : `${all.total} versions. Tick the good ones.`}</p>{list.length > 1 && <button type="button" className="link" onClick={() => setGood(ticked.length === list.length ? new Set() : new Set(list.map((v) => v.key)))}>{ticked.length === list.length ? 'Untick all' : 'Tick all'}</button>}</div>
          {list.length > 1 && <ul>{list.map((v) => <li key={v.key} className={good.has(v.key) ? 'on' : ''}><label><Thumb id={v.key} plain={false} make={() => v.project} /><span><input type="checkbox" checked={good.has(v.key)} onChange={() => setGood((g) => { const n = new Set(g); if (!n.delete(v.key)) n.add(v.key); return n; })} />{v.name}</span></label><button type="button" className="link" onClick={() => { guard(open(v.project).then(() => say('Opened this version. The original is under Open.'))); onClose(); }}>Edit</button></li>)}</ul>}
        </div>
      </div>
      <footer className="row">
        <Choice label="File" value={out.format} options={([['png', 'PNG'], ['jpg', 'JPG'], ...(moving ? [['gif', 'GIF'], ['mp4', 'MP4']] : [])] as [Format, string][])} onChange={(f) => setOut((o) => switchTo(o, f))} />
        <Choice label="Width" value={out.width} options={[...new Set([base.w, ...(movingFormat(out.format) ? [] : [1080]), 720, 480, out.width])].filter((w) => !movingFormat(out.format) || w <= 1080 || w === out.width).sort((a, b) => b - a).map((w) => [w, `${w}`])} onChange={(width) => setOut((o) => ({ ...o, width }))} />
        <span className="gap" />
        {progress !== null ? <><progress value={progress} max={1} aria-label="Export progress" /><button type="button" onClick={() => stop.current?.abort(new DOMException('Cancelled', 'AbortError'))}>Cancel</button></>
          : <><button type="button" disabled={!ticked.length} onClick={keep}>Keep as memes</button><button type="button" className="primary" disabled={!ticked.length} onClick={() => void run()}>{ticked.length > 1 ? `Export ${ticked.length} versions` : 'Export'}</button></>}
      </footer>
    </Dialog>
  );
}
