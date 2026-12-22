import { useEffect, useRef, useState } from 'react';
import { addFrame, dropFrame, edit, endEdit, goFrame, moveFrame, playPause, set, setSecs, spread, useEditor } from '../editor.ts';
import { FRAME_SECS, type Shot, lengthOf, shotAt, showFrame } from '../scene.ts';
import { Icon, IconButton, Slider, Toggle } from './bits.tsx';
import { withKey } from './keys.ts';
import { Thumb } from './Thumb.tsx';

export const secs = (n: number) => `${+n.toFixed(2)} s`;
/** Shows the frame before this one faintly on the canvas. Read by the canvas's paint loop. */
export const ghost = { on: false };
let held: string | null = null; // the frame being dragged

/** The frames in order: pick one to edit, drag to rearrange, type how long each one shows. Used under the canvas and again when exporting. */
export function FrameStrip() {
  const p = useEditor((s) => s.project), now = useEditor((s) => (s.playing ? shotAt(s.project, s.time).id : s.project.frame)), list = useRef<HTMLOListElement>(null);
  useEffect(() => { list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [now, p.frames?.length]);
  return <ol className="frames" ref={list}>{p.frames!.map((f, i) => <Frame key={f.id} f={f} i={i} on={f.id === now} />)}</ol>;
}
function Frame({ f, i, on }: { f: Shot; i: number; on: boolean }) {
  const p = useEditor((s) => s.project), [over, setOver] = useState(false), [typed, setTyped] = useState<string | null>(null), name = `frame ${i + 1}`;
  return (
    <li className={`${on ? 'on' : ''}${over ? ' over' : ''}`} draggable onDragStart={(e) => { held = f.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/frame', f.id); }} onDragEnd={() => { held = null; }} onDragOver={(e) => { if (held && held !== f.id) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); if (held) moveFrame(held, i); }}>
      <button type="button" className="pic" style={{ aspectRatio: `${p.w} / ${p.h}` }} aria-label={`Edit ${name}`} aria-current={on} title="Drag to rearrange, or press Option (Alt) and an arrow key" onClick={() => goFrame(f.id)} onKeyDown={(e) => { const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (!d) return; e.preventDefault(); e.stopPropagation(); if (e.altKey) moveFrame(f.id, i + d); else (e.currentTarget.closest('ol')!.children[i + d]?.querySelector('.pic') as HTMLElement | null)?.focus(); }}><Thumb id={f.id + f.rev + p.w + p.h} plain={false} make={() => showFrame({ ...p, filmed: false }, f)} /><span>{i + 1}</span></button>
      <label><span className="sr">Seconds for {name}</span><input type="number" min={FRAME_SECS[0]} max={FRAME_SECS[1]} step={0.05} value={typed ?? +f.secs.toFixed(2)} onChange={(e) => { setTyped(e.target.value); if (+e.target.value >= FRAME_SECS[0]) setSecs(+e.target.value, f.id); }} onBlur={() => setTyped(null)} /> s</label>
      {p.frames!.length > 1 && <IconButton icon="close" label={`Delete ${name}`} onClick={() => dropFrame(f.id)} />}
    </li>
  );
}
/** One length for every frame. */
export function EveryFrame() { const p = useEditor((s) => s.project), l = p.frames!, same = l.every((f) => f.secs === l[0].secs); return <Slider label="Every frame shows for" value={lengthOf(p) / l.length} min={FRAME_SECS[0]} max={2} step={0.05} show={(v) => (same ? secs(v) : `about ${secs(v)}`)} onChange={(v) => setSecs(v)} onDone={endEdit} />; }

/** Says which sound the video has, and opens the choice. */
export const SoundButton = ({ onClick }: { onClick: () => void }) => { const s = useEditor((x) => x.project.sound); return <button type="button" className="sound-btn" aria-pressed={!!s} title={withKey('Sound', 'M')} onClick={onClick}><Icon name="sound" />{s?.name ?? 'Add sound'}</button>; };
export function Frames({ onSound }: { onSound: () => void }) {
  const p = useEditor((s) => s.project), playing = useEditor((s) => s.playing), sel = useEditor((s) => s.sel), many = p.frames!.length > 1, [faint, setFaint] = useState(ghost.on), item = p.items.find((i) => i.id === sel?.item);
  return (
    <section className="motion filmed" aria-label="Frames">
      <button type="button" className="play" disabled={!many} aria-label={playing ? 'Pause' : 'Play'} title={many ? withKey(playing ? 'Pause' : 'Play', 'Space') : 'Add a second frame first'} onClick={playPause}>{playing ? 'Pause' : 'Play'}</button>
      <FrameStrip />
      <button type="button" className="add-frame" title={withKey('Duplicate this frame', 'N')} onClick={addFrame}><Icon name="plus" />Duplicate frame</button>
      <div className="frame-tools">
        <EveryFrame />
        <p className="note">{p.frames!.length} {many ? 'frames' : 'frame'}, {secs(lengthOf(p))}</p>
        <SoundButton onClick={onSound} />
        <Toggle label="Loop" on={p.loop} onChange={(v) => edit((o) => { o.loop = v; })} />
        <Toggle label="Show the frame before" on={faint} disabled={!many} onChange={(v) => { ghost.on = v; setFaint(v); set({}); }} />
        {item && item.type !== 'lowres' && many && <button type="button" onClick={() => spread(item.id)}>Put this layer in every frame</button>}
      </div>
    </section>
  );
}
