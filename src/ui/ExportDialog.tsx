import { useEffect, useRef, useState } from 'react';
import { endEdit, get, guard, moment, say, useArt, useEditor } from '../editor.ts';
import { type Reel, Gif, bitrate, encodeGif, encodeMp4, encodeWebm, palette, webmType } from '../encode.ts';
import { characters } from '../library.ts';
import { FULL, ctxOf, drawFinal, settle } from '../render.ts';
import { type Project, POSES } from '../scene.ts';
import { Choice, Color, Dialog, Slider, download } from './bits.tsx';
import { LowResLayer } from './Inspector.tsx';

type Format = 'png' | 'jpg' | 'gif' | 'mp4' | 'webm';
const SIZES: [number, string][] = [[2160, 'Double'], [1080, 'Full'], [720, '720'], [480, '480'], [240, 'Tiny'], [128, 'Emoji']];
const bytes = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
export const slug = (p: Project) => { const c = p.items.find((i) => i.type === 'cat'), pose = c?.pose && POSES.find((q) => q.id === c.pose)?.name; return [p.name, c && !p.name.toLowerCase().includes('cat') && characters().find((x) => x.id === c.char)?.name, pose && !p.name.toLowerCase().includes(pose.toLowerCase()) && pose].filter(Boolean).join(' ').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) || 'cat-meme'; };
const LO = 32, HI = 2160, toWidth = (v: number) => Math.round(LO * (HI / LO) ** v), fromWidth = (w: number) => Math.log(w / LO) / Math.log(HI / LO);

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const project = useEditor((s) => s.project), art = useArt(), [format, setFormat] = useState<Format>(project.animated ? 'mp4' : 'png'), [width, setWidth] = useState(project.animated ? Math.min(1080, project.w) : project.w), [fps, setFps] = useState(project.animated ? 30 : 24), [quality, setQuality] = useState(0.92), [matte, setMatte] = useState('#ffffff'), [size, setSize] = useState(''), [progress, setProgress] = useState<number | null>(null), stop = useRef<AbortController | null>(null), view = useRef<HTMLCanvasElement>(null);
  const moving = format === 'gif' || format === 'mp4' || format === 'webm', even = (n: number) => (format === 'mp4' ? Math.max(16, Math.round(n / 2) * 2) : Math.max(1, Math.round(n))), w = even(width), h = even((width * project.h) / project.w), rate = format === 'gif' ? Math.min(fps, 25) : fps, frames = Math.max(1, Math.round(project.duration * rate)), clear = project.bg.type === 'none', solid = clear && (format === 'mp4' || format === 'jpg');
  useEffect(() => () => stop.current?.abort(new DOMException('Closed', 'AbortError')), []);
  const pick = (f: Format) => { setFormat(f); if (f === 'gif') { setWidth((v) => Math.min(v, 480)); setFps(12); } else if (f !== 'png' && f !== 'jpg') { setFps((v) => (v === 12 ? 30 : v)); setWidth((v) => Math.min(1920, Math.max(v, 480))); } };
  /** Draws a frame of the finished file into c. */
  const shoot = (c: OffscreenCanvas, i: number | null) => { const x = ctxOf(c); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); if (solid) { x.fillStyle = matte; x.fillRect(0, 0, c.width, c.height); } drawFinal(x, project, i === null ? { ...moment(), res: FULL } : { t: i / rate, res: FULL }, c.width, c.height); return c; };
  const still = () => shoot(new OffscreenCanvas(w, h), null).convertToBlob(format === 'jpg' ? { type: 'image/jpeg', quality } : { type: 'image/png' });
  const reel = (): Reel => { const c = new OffscreenCanvas(w, h); ctxOf(c); return { w, h, fps: rate, frames, draw: (i) => shoot(c, i) }; };

  useEffect(() => { // live preview of the real output size, blown up to fit
    if (progress !== null) return; let raf = 0; const t0 = performance.now(), c = view.current!, small = new OffscreenCanvas(w, h), draw = () => { shoot(small, moving ? Math.floor((((performance.now() - t0) / 1000) * rate) % frames) : null); const x = ctxOf(c), W = c.width; x.clearRect(0, 0, W, c.height); x.imageSmoothingEnabled = w >= 200; x.drawImage(small, 0, 0, W, c.height); };
    if (!moving) { draw(); return; } let last = -1; const loop = () => { raf = requestAnimationFrame(loop); const n = Math.floor(((performance.now() - t0) / 1000) * Math.min(rate, 24)); if (n !== last) { last = n; draw(); } }; loop(); return () => cancelAnimationFrame(raf);
  }, [project, w, h, format, rate, matte, art, progress]);
  useEffect(() => { // size: measured for stills and GIF, worked out from the bitrate for video
    setSize('…'); let on = true; const t = setTimeout(() => guard((async () => {
      let s: string; if (format === 'png' || format === 'jpg') s = bytes((await still()).size);
      else if (format === 'gif') { const r = reel(), grab = (i: number) => r.draw(i).getContext('2d')!.getImageData(0, 0, w, h), g = new Gif(w, h, palette([grab(0)], 255), clear, true), before = g.bytes; g.frame(grab(0), 8); g.frame(grab(Math.floor(frames / 3)), 8); s = 'about ' + bytes(before + ((g.bytes - before) / 2) * frames); }
      else s = 'up to ' + bytes((bitrate(w, h, rate) * project.duration) / 8);
      if (on) setSize(s);
    })()), 350); return () => { on = false; clearTimeout(t); };
  }, [project, w, h, format, rate, quality, matte, art]);

  async function run() {
    const ac = (stop.current = new AbortController()); setProgress(0);
    try {
      const probe = new OffscreenCanvas(64, 64); await settle(() => { if (moving) for (let i = 0; i < 24; i++) shoot(probe, (i / 24) * frames); else shoot(probe, null); });
      const blob = !moving ? await still() : format === 'gif' ? await encodeGif(reel(), clear, project.loop, setProgress, ac.signal) : format === 'mp4' ? await encodeMp4(reel(), setProgress, ac.signal) : await encodeWebm(reel(), setProgress, ac.signal);
      const name = `${slug(get().project)}-${w}px.${format}`; download(blob, name); say(`Exported ${name}, ${bytes(blob.size)}`); onClose();
    } catch (e) { if ((e as Error).name !== 'AbortError') { console.error(e); say(e instanceof Error ? e.message : 'The export failed', true); } } finally { setProgress(null); }
  }
  const copy = () => guard((async () => { await settle(() => shoot(new OffscreenCanvas(64, 64), null)); await navigator.clipboard.write([new ClipboardItem({ 'image/png': shoot(new OffscreenCanvas(w, h), null).convertToBlob({ type: 'image/png' }) })]); say('Copied the picture'); })());

  const k = Math.min(420 / project.w, 460 / project.h);
  return (
    <Dialog title="Export" onClose={onClose}>
      <div className="export">
        <div className="export-view"><canvas ref={view} className={clear && !solid ? 'checks' : ''} width={Math.round(project.w * k)} height={Math.round(project.h * k)} aria-label="Preview of the exported file" /><p><strong>{w} × {h}</strong> px{moving && `, ${project.duration}s at ${rate} fps`}, {size}</p></div>
        <div className="export-form">
          <Choice label="File" value={format} options={[['png', 'PNG'], ['jpg', 'JPG'], ['gif', 'GIF'], ['mp4', 'MP4'], ...(webmType() ? [['webm', 'WebM'] as [Format, string]] : [])]} onChange={pick} />
          <p className="note">{{ png: clear ? 'Keeps the transparent background.' : 'Best quality for a still picture.', jpg: 'Smaller, no transparency.', gif: clear ? 'Transparent, with hard edges. Plays anywhere.' : 'Plays anywhere. Keep it small.', mp4: 'Best for posting. H.264, no sound.', webm: 'Keeps soft transparency. Records in real time.' }[format]}</p>
          <div><Slider label="Width" value={fromWidth(width)} min={0} max={1} step={0.002} show={() => `${w} px`} onChange={(v) => setWidth(toWidth(v))} />
            <div className="presets">{SIZES.filter(([s]) => (format === 'gif' ? s <= 720 : moving ? s <= 1080 && s >= 240 : true)).map(([s, name]) => <button key={s} type="button" aria-pressed={width === s} onClick={() => setWidth(s)}>{name}</button>)}</div></div>
          {moving && <Choice label="Frames per second" value={fps} options={[[12, '12'], [24, '24'], [30, '30']]} onChange={setFps} />}
          {format === 'jpg' && <Slider label="JPG quality" value={quality} min={0.01} max={1} onChange={setQuality} />}
          {solid && <Color label={`${format.toUpperCase()} can’t be transparent, so fill with`} value={matte} onChange={setMatte} />}
          <LowResLayer project={project} />
          {moving && !project.items.some((i) => i.motions?.length || i.keys?.length || (i.type === 'cat' && i.parts.some((q) => q.keys))) && <p className="note">Nothing moves in this scene yet. Add a motion first, or export a PNG.</p>}
          {progress !== null ? <div className="row"><progress value={progress} max={1} aria-label="Export progress" /><button type="button" onClick={() => stop.current?.abort(new DOMException('Cancelled', 'AbortError'))}>Cancel</button></div>
            : <div className="row"><button type="button" className="primary" onClick={() => { endEdit(); void run(); }}>Export {format.toUpperCase()}</button>{!moving && <button type="button" onClick={copy}>Copy picture</button>}</div>}
        </div>
      </div>
    </Dialog>
  );
}
