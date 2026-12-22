import { useEffect, useRef, useState } from 'react';
import { edit, endEdit, get, guard, moment, say, useArt, useEditor } from '../editor.ts';
import { carriesSound, webmType } from '../encode.ts';
import { characters } from '../library.ts';
import { type Format, type Output, bytes, guessSize, makeFile, movingFormat, plan, shoot, slug } from '../output.ts';
import { ctxOf, settle } from '../render.ts';
import { type Project, POSES } from '../scene.ts';
import { Choice, Color, Dialog, Slider, Toggle, download } from './bits.tsx';
import { EveryFrame, FrameStrip, SoundButton, secs } from './Frames.tsx';
import { LowResLayer } from './Inspector.tsx';

const SIZES: [number, string][] = [[2160, 'Double'], [1080, 'Full'], [720, '720'], [480, '480'], [240, 'Tiny'], [128, 'Emoji']];
export const fileName = (p: Project) => { const c = p.items.find((i) => i.type === 'cat'), pose = c?.pose && POSES.find((q) => q.id === c.pose)?.name; return slug([p.name, c && !p.name.toLowerCase().includes('cat') && characters().find((x) => x.id === c.char)?.name, pose && !p.name.toLowerCase().includes(pose.toLowerCase()) && pose].filter(Boolean).join(' ')) || 'cat-meme'; };
const LO = 32, HI = 2160, toWidth = (v: number) => Math.round(LO * (HI / LO) ** v), fromWidth = (w: number) => Math.log(w / LO) / Math.log(HI / LO);
/** What to start from: a file that fits what the meme is. */
export const firstOutput = (p: Project): Output => { const moves = p.animated || !!p.filmed; return { format: moves ? 'mp4' : 'png', width: moves ? Math.min(1080, p.w) : p.w, fps: moves ? 30 : 24, quality: 0.92, matte: '#ffffff', times: 1 }; };
/** Another format, at a size and rate that suit it. */
export const switchTo = (o: Output, format: Format): Output => (format === 'gif' ? { ...o, format, width: Math.min(o.width, 480), fps: 12 } : movingFormat(format) ? { ...o, format, fps: o.fps === 12 ? 30 : o.fps, width: Math.min(1920, Math.max(o.width, 480)) } : { ...o, format });

export function ExportDialog({ onClose, onSound, onVersions }: { onClose: () => void; onSound: () => void; onVersions: () => void }) {
  const project = useEditor((s) => s.project), art = useArt(), [out, setOut] = useState(() => firstOutput(project)), [size, setSize] = useState(''), [progress, setProgress] = useState<number | null>(null), [loud, setLoud] = useState(true), [made, setMade] = useState<File | null>(null), stop = useRef<AbortController | null>(null), view = useRef<HTMLCanvasElement>(null);
  const { format, width, fps, quality, matte, times } = out, put = (o: Partial<Output>) => setOut((s) => ({ ...s, ...o })), { moving, w, h, rate, once, when, secs: long, clear, solid } = plan(project, out);
  useEffect(() => { void carriesSound(format).then(setLoud); }, [format]);
  useEffect(() => () => stop.current?.abort(new DOMException('Closed', 'AbortError')), []);

  useEffect(() => { // live preview of the real output size, blown up to fit
    if (progress !== null) return; let raf = 0; const t0 = performance.now(), c = view.current!, small = new OffscreenCanvas(w, h), draw = (t: number | null) => { shoot(project, out, small, t, moment()); const x = ctxOf(c), W = c.width; x.clearRect(0, 0, W, c.height); x.imageSmoothingEnabled = w >= 200; x.drawImage(small, 0, 0, W, c.height); };
    if (!moving) { draw(null); return; } let last = -1; const loop = () => { raf = requestAnimationFrame(loop); const s = (performance.now() - t0) / 1000, n = Math.floor(s * Math.min(rate, 24)); if (n !== last) { last = n; draw(project.filmed ? s % (long / times) : when(Math.floor((s * rate) % once))); } }; loop(); return () => cancelAnimationFrame(raf);
  }, [project, w, h, format, rate, matte, art, progress, times]);
  useEffect(() => { setSize('…'); let on = true; const t = setTimeout(() => guard(guessSize(project, out, moment()).then((s) => { if (on) setSize(s); })), 350); return () => { on = false; clearTimeout(t); }; }, [project, out, art]);

  useEffect(() => setMade(null), [project, out]);
  const type = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', mp4: 'video/mp4', webm: 'video/webm' }[format], sharing = !!navigator.canShare?.({ files: [new File([''], `cat.${format}`, { type })] });
  /** Hands the file to another app. A long export outlasts the tap that allowed it, so then it waits for one more. */
  const share = async (f: File) => { try { await navigator.share({ files: [f] }); onClose(); } catch (e) { if ((e as Error).name === 'NotAllowedError') setMade(f); else if ((e as Error).name !== 'AbortError') throw e; } };
  async function run(give?: boolean) {
    const ac = (stop.current = new AbortController()); setProgress(0);
    try {
      const blob = await makeFile(project, out, setProgress, ac.signal, moment()), name = `${fileName(get().project)}-${w}px.${format}`; if (give) { await share(new File([blob], name, { type })); return; } download(blob, name); say(`Exported ${name}, ${bytes(blob.size)}`); onClose();
    } catch (e) { if ((e as Error).name !== 'AbortError') { console.error(e); say(e instanceof Error ? e.message : 'The export failed', true); } } finally { setProgress(null); }
  }
  const copy = () => guard((async () => { await settle(() => shoot(project, out, new OffscreenCanvas(64, 64), null, moment())); await navigator.clipboard.write([new ClipboardItem({ 'image/png': shoot(project, out, new OffscreenCanvas(w, h), null, moment()).convertToBlob({ type: 'image/png' }) })]); say('Copied the picture'); })());

  const k = Math.min(420 / project.w, 460 / project.h);
  return (
    <Dialog title="Export" onClose={onClose}>
      <div className="export">
        <div className="export-view"><canvas ref={view} className={clear && !solid ? 'checks' : ''} width={Math.round(project.w * k)} height={Math.round(project.h * k)} aria-label="Preview of the exported file" /><p><strong>{w} × {h}</strong> px{moving && `, ${secs(long)}${project.filmed ? '' : ` at ${rate} fps`}`}, {size}</p></div>
        <div className="export-form">
          <Choice label="File" value={format} options={[['png', 'PNG'], ['jpg', 'JPG'], ['gif', 'GIF'], ['mp4', 'MP4'], ...(webmType() ? [['webm', 'WebM'] as [Format, string]] : [])]} onChange={(f) => setOut((s) => switchTo(s, f))} />
          <p className="note">{{ png: `${project.filmed ? 'Only the frame on the canvas. ' : ''}${clear ? 'Keeps the transparent background.' : 'Best quality for a still picture.'}`, jpg: 'Smaller, no transparency.', gif: clear ? 'Transparent, with hard edges. Plays anywhere.' : 'Plays anywhere. Keep it small.', mp4: 'Best for posting.', webm: 'Keeps soft transparency. Records in real time.' }[format]}</p>
          <div><Slider label="Width" value={fromWidth(width)} min={0} max={1} step={0.002} show={() => `${w} px`} onChange={(v) => put({ width: toWidth(v) })} />
            <div className="presets">{SIZES.filter(([s]) => (format === 'gif' ? s <= 720 : moving ? s <= 1080 && s >= 240 : true)).map(([s, name]) => <button key={s} type="button" aria-pressed={width === s} onClick={() => put({ width: s })}>{name}</button>)}</div></div>
          {moving && project.filmed && <div className="film"><FrameStrip /><EveryFrame /><p className="note">Drag to rearrange. Type a time under a frame to change only that one.</p></div>}
          {moving && !project.filmed && <Choice label="Frames per second" value={fps} options={[[12, '12'], [24, '24'], [30, '30']]} onChange={(v) => put({ fps: v })} />}
          {format === 'gif' && <Toggle label="Loop forever" on={project.loop} onChange={(v) => edit((p) => { p.loop = v; })} />}
          {moving && format !== 'gif' && <><Choice label="Plays through" value={times} options={[[1, 'Once'], [2, 'Twice'], [4, '4 times'], [8, '8 times']]} onChange={(v) => put({ times: v })} />{times === 1 && long < 3 && <p className="note">Some apps don’t repeat short videos. Play it through a few times to keep it going there.</p>}</>}
          {format === 'jpg' && <Slider label="JPG quality" value={quality} min={0.01} max={1} onChange={(v) => put({ quality: v })} />}
          {moving && format !== 'gif' && <div className="row"><SoundButton onClick={onSound} />{project.sound && !loud && <p className="note">This browser can’t put sound in an MP4, so it will be silent. WebM keeps it.</p>}</div>}
          {solid && <Color label={`${format.toUpperCase()} can’t be transparent, so fill with`} value={matte} onChange={(v) => put({ matte: v })} />}
          <LowResLayer project={project} />
          {moving && !project.filmed && !project.items.some((i) => i.motions?.length || i.keys?.length || i.changes?.length || (i.type === 'cat' && i.parts.some((q) => q.keys))) && <p className="note">Nothing moves in this scene yet. Add a motion first, or export a PNG.</p>}
          {progress !== null ? <div className="row"><progress value={progress} max={1} aria-label="Export progress" /><button type="button" onClick={() => stop.current?.abort(new DOMException('Cancelled', 'AbortError'))}>Cancel</button></div>
            : <div className="row"><button type="button" className="primary" onClick={() => { endEdit(); void run(); }}>Export {format.toUpperCase()}</button>{sharing && <button type="button" onClick={() => { endEdit(); if (made) guard(share(made)); else void run(true); }}>{made ? 'It’s ready, share it' : 'Share'}</button>}{!moving && <button type="button" onClick={copy}>Copy picture</button>}</div>}
          <button type="button" className="link" onClick={onVersions}>Export several versions at once</button>
        </div>
      </div>
    </Dialog>
  );
}
