import { useEffect, useState } from 'react';
import { type Channels, NOISES, type Sound } from '../audio.ts';
import { edit, endEdit, guard, say, set, useArt, useEditor } from '../editor.ts';
import { addFile, lib, removeAsset } from '../library.ts';
import { lengthOf } from '../scene.ts';
import { clipOf, clipSecs, decodeSound, hear, hush, soundtrack } from '../sound.ts';
import { Dialog, Icon, IconButton, Slider, Toggle, pickFiles } from './bits.tsx';
import { secs } from './Frames.tsx';

const BIGGEST = 20e6;
export function SoundDialog({ onClose }: { onClose: () => void }) {
  const p = useEditor((s) => s.project), s = p.sound, long = lengthOf(p), [busy, setBusy] = useState(false); useArt(); const mine = [...lib.assets.values()].filter((a) => a.kind === 'sound'), clip = s && clipSecs(s.id);
  useEffect(() => { set({ playing: false }); return hush; }, []);
  const put = (o: Partial<Sound>, tag = '') => edit((q) => { q.sound = { ...q.sound!, ...o }; }, tag), play = (c: Promise<Channels | undefined>) => guard((async () => { const ch = await c; if (!ch) return; setBusy(true); try { await hear(ch); } finally { setBusy(false); } })());
  const choose = (id: string, name: string) => { edit((q) => { q.sound = { at: 0, gain: 1, ...q.sound, id, name, from: 0, again: id === 'purr' }; }); play(clipOf(id)); };
  const add = () => guard(pickFiles('audio/*,video/mp4').then(async ([f]) => { if (!f) return; if (f.size > BIGGEST) throw new Error('That sound is over 20 MB. Trim it first.'); await decodeSound(f); const a = await addFile(f, f.name.replace(/\.\w+$/, '') || 'Sound', 'sound'); choose(a.id, a.name); }));
  const option = (id: string, name: string) => <button key={id} type="button" aria-pressed={s?.id === id} onClick={() => choose(id, name)}><Icon name="sound" />{name}</button>;
  return (
    <Dialog title="Sound" onClose={onClose}>
      <div className="sound">
        <section><h3>Cat noises</h3><div className="noises">{NOISES.map((n) => option(n.id, n.name))}</div>
          <h3>Your sounds</h3>{mine.length > 0 && <div className="noises">{mine.map((a) => <span key={a.id}>{option(a.id, a.name)}<IconButton icon="trash" label={`Delete ${a.name}`} onClick={() => { if (confirm(`Delete “${a.name}”? Memes that use it will go silent.`)) { if (s?.id === a.id) edit((q) => { delete q.sound; }); guard(removeAsset(a.id)); } }} /></span>)}</div>}
          <button type="button" onClick={add}>Add a sound file</button></section>
        {s ? <section>
          <h3>{s.name}</h3>
          <Slider label="Starts at" value={Math.min(s.at, long)} min={0} max={long} step={0.05} neutral={0} show={secs} onChange={(v) => put({ at: v }, 'sat')} onDone={endEdit} />
          {clip !== undefined && clip > 0.5 && <Slider label="Skip the beginning" value={s.from} min={0} max={clip - 0.1} step={0.05} neutral={0} show={secs} onChange={(v) => put({ from: v }, 'sfr')} onDone={endEdit} />}
          <Slider label="Volume" value={s.gain} min={0} max={1.5} neutral={1} onChange={(v) => put({ gain: v }, 'sg')} onDone={endEdit} />
          <Toggle label="Repeat to the end" on={s.again} onChange={(v) => put({ again: v })} />
          <div className="row"><button type="button" onClick={() => (busy ? hush() : play(soundtrack(p)))}>{busy ? 'Stop' : 'Hear it in place'}</button><button type="button" onClick={() => { hush(); edit((q) => { delete q.sound; }); say('Sound removed'); }}>Remove sound</button></div>
          <p className="note">Heard in MP4 and WebM videos. GIFs are always silent.</p>
        </section> : <p className="note">Pick a noise or add your own file. A meme has one sound.</p>}
      </div>
    </Dialog>
  );
}
