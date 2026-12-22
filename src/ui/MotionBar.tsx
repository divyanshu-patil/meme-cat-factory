import { useRef } from 'react';
import { edit, endEdit, get, itemOf, partOf, playPause, set, shown, target, useArt, useEditor } from '../editor.ts';
import { facesOf } from '../library.ts';
import { paintKey } from '../render.ts';
import { type Item, type MotionId, type Motion, MOTIONS, SLOT_NAMES, facing, motionSpec, setKey, snapshot } from '../scene.ts';
import { clipSecs } from '../sound.ts';
import { IconButton, Slider } from './bits.tsx';
import { SoundButton } from './Frames.tsx';
import { labelOf } from './Inspector.tsx';
import { withKey } from './keys.ts';

/** Why a motion can't run on this object, if it can't. */
function blocked(i: Item, id: MotionId): string | undefined {
  if (i.type !== 'cat') return motionSpec(id).cat ? 'Needs a cat with body parts' : undefined;
  if (id !== 'blink' && id !== 'meow') return undefined; const head = i.parts.find((q) => q.slot === 'head');
  if (facing(i, 'head') === 'rear') return 'The face is turned away'; if (head?.paint?.[paintKey(i, head)]) return 'This face has been retouched, so its eyes and mouth are fixed';
  return facesOf(i.char, facing(i, 'head')).has(id) ? undefined : `Import a “${id === 'blink' ? 'eyes closed' : 'mouth open'}” head to use this`;
}

/** Remembers where the selection is at the playhead. */
export const addKey = () => { const { project, sel, time } = get(); if (sel && project.animated) edit((p) => { setKey(target(p, sel)!, snapshot(shown(project, sel)!, Math.min(time, project.duration))); }); };

export function MotionBar({ onSound }: { onSound: () => void }) {
  const project = useEditor((s) => s.project), sel = useEditor((s) => s.sel), playing = useEditor((s) => s.playing), time = useEditor((s) => s.time), track = useRef<HTMLDivElement>(null); useArt();
  const { duration, loop } = project, picked = itemOf(project, sel), item = picked?.type === 'prop' && picked.attach ? project.items.find((i) => i.id === picked.attach!.cat) : picked?.type === 'lowres' ? undefined : picked, o = sel ? target(project, sel) : undefined, keys = o?.keys ?? [];
  const up = (f: (i: Item) => void, tag = '') => item && edit((p) => f(p.items.find((i) => i.id === item.id)!), tag && tag + item.id), motions: Motion[] = item?.motions ?? [];
  const seek = (e: React.PointerEvent) => { const r = track.current!.getBoundingClientRect(), t = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * duration, near = [...keys, ...(picked?.changes ?? [])].find((k) => Math.abs(k.t - t) < (duration * 7) / r.width); set({ time: near ? near.t : t, playing: false }); };
  const here = keys.find((k) => Math.abs(k.t - time) < 0.04), who = picked && (partOf(picked, sel) ? SLOT_NAMES[partOf(picked, sel)!.slot] : labelOf(picked));
  return (
    <section className="motion" aria-label="Animation">
      <div className="motions">
        {item ? (Object.keys(MOTIONS) as MotionId[]).map((id) => { const m = motions.find((x) => x.id === id), why = blocked(item, id); return (
          <div key={id} className={`chip${m ? ' on' : ''}`}>
            <button type="button" aria-pressed={!!m} disabled={!!why && !m} title={why} onClick={() => { up((i) => { i.motions = m ? (i.motions ?? []).filter((x) => x.id !== id) : [...(i.motions ?? []), { id, speed: 1, amount: 1 }]; }); if (!m) set({ playing: true }); }}>{MOTIONS[id].name}</button>
            {m && <><Slider label="Speed" value={m.speed} min={0.25} max={3} neutral={1} onChange={(v) => up((i) => { i.motions!.find((x) => x.id === id)!.speed = v; }, 'sp' + id)} onDone={endEdit} />{id !== 'blink' && <Slider label="Intensity" value={m.amount} min={0.1} max={2.5} neutral={1} onChange={(v) => up((i) => { i.motions!.find((x) => x.id === id)!.amount = v; }, 'am' + id)} onDone={endEdit} />}</>}
          </div>); }) : <p className="note">Select a cat or picture to give it a motion. You can combine several.</p>}
      </div>
      <div className="timeline">
        <button type="button" className="play" aria-label={playing ? 'Pause' : 'Play'} title={withKey(playing ? 'Pause' : 'Play', 'Space')} onClick={playPause}>{playing ? 'Pause' : 'Play'}</button>
        <div ref={track} className="track" role="slider" tabIndex={0} aria-label="Playhead" aria-valuemin={0} aria-valuemax={duration} aria-valuenow={+time.toFixed(2)} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); seek(e); }} onPointerMove={(e) => e.buttons === 1 && seek(e)} onKeyDown={(e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); e.stopPropagation(); set({ playing: false, time: Math.min(duration, Math.max(0, time + d / 12)) }); } }}>
          {Array.from({ length: Math.floor(duration) + 1 }, (_, s) => <i key={s} style={{ left: `${(s / duration) * 100}%` }}><span>{s}s</span></i>)}
          {project.sound && project.sound.at < duration && <s style={{ left: `${(project.sound.at / duration) * 100}%`, width: `${((project.sound.again ? duration - project.sound.at : Math.min(duration - project.sound.at, Math.max(0, (clipSecs(project.sound.id) ?? 0) - project.sound.from))) / duration) * 100}%` }} />}
          {keys.filter((k) => k.t <= duration + 0.001).map((k) => <b key={k.t} className={k === here ? 'on' : ''} style={{ left: `${(k.t / duration) * 100}%` }} />)}
          {picked && !partOf(picked, sel) && picked.changes?.filter((c) => c.t <= duration + 0.001).map((c) => <u key={c.t} className={Math.abs(c.t - time) < 0.04 ? 'on' : ''} style={{ left: `${(c.t / duration) * 100}%` }} />)}
          <em style={{ left: `${(time / duration) * 100}%` }} />
        </div>
        <div className="time-tools">
          {here ? <button type="button" onClick={() => sel && edit((p) => { const q = target(p, sel)!; q.keys = q.keys!.filter((k) => Math.abs(k.t - time) >= 0.04); if (!q.keys.length) delete q.keys; })}>Remove keyframe</button> : <button type="button" disabled={!sel} title={who ? withKey(`Remember where ${who} is at this moment`, 'K') : 'Select something first'} onClick={addKey}>Add keyframe</button>}
          <SoundButton onClick={onSound} />
          <label className="secs"><span>Length</span><input type="number" min={1} max={10} step={0.5} value={duration} onChange={(e) => { const v = Math.min(10, Math.max(1, +e.target.value || 1)); edit((p) => { p.duration = v; }, 'dur'); set({ time: Math.min(time, v) }); }} /><span>s</span></label>
          <label className="toggle"><input type="checkbox" role="switch" checked={loop} onChange={(e) => { const v = e.target.checked; edit((p) => { p.loop = v; }); }} /><span>Loop</span></label>
          {keys.length > 0 && <IconButton icon="trash" label={`Clear all keyframes on ${who}`} onClick={() => sel && edit((p) => { delete target(p, sel)!.keys; })} />}
        </div>
      </div>
    </section>
  );
}
