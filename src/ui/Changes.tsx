import { type Face, type View, VIEWS } from '../art/cats.ts';
import { changeHere, edit, get, itemOf, set, useEditor } from '../editor.ts';
import { facesOf, lib, viewsOf } from '../library.ts';
import { type Change, type Item, FACE_NAMES, VIEW_NAMES, facing, now } from '../scene.ts';
import { IconButton, Section } from './bits.tsx';
import { withKey } from './keys.ts';
import { sameFace } from './Shelf.tsx';

const wordy = (i: Item) => i.type === 'text' || ((i.type === 'shape' || i.type === 'prop') && i.text !== undefined);
/** A new face or new words from the playhead on, starting as they are, ready to be changed. */
function start(i: Item) { const s = get(), at = now(s.project, { t: s.time, res: 1 })[0].items.find((o) => o.id === i.id)!; if (at.type === 'cat') changeHere(i.id, { face: at.face, eyes: at.eyes }); else if (wordy(at)) changeHere(i.id, { text: (at as { text?: string }).text }); }
export const changeSel = () => { const { project: p, sel } = get(), i = itemOf(p, sel); if (!i || !p.animated || !(i.type === 'cat' || wordy(i))) return false; start(i); setTimeout(() => document.querySelector<HTMLElement>('.changes .on :is(select, textarea)')?.focus()); return true; };

/** What this layer turns into, and when. */
export function Changes({ item }: { item: Item }) {
  const time = useEditor((s) => (s.playing ? -1 : s.time)), long = useEditor((s) => s.project.duration), l = item.changes ?? [], cat = item.type === 'cat' ? item : undefined;
  const up = (n: number, f: (c: Change, all: Change[]) => void, tag = '') => edit((p) => { const i = p.items.find((o) => o.id === item.id)!, all = i.changes!; f(all[n], all); all.sort((a, b) => a.t - b.t); if (!all.length) delete i.changes; }, tag && tag + item.id + n);
  const drop = (n: number, key: 'face' | 'look' | 'text' | 'hidden') => up(n, (c, all) => { delete c[key]; if (key === 'face') delete c.eyes; if (Object.keys(c).every((k) => k === 't' || k === 'pop')) all.splice(n, 1); });
  const pick = (n: number, v: string) => { const own = lib.faces.find((f) => f.id === v); up(n, (c) => { c.face = own?.face ?? (v as Face); if (own) c.eyes = { ...own.eyes }; else delete c.eyes; }); };
  const row = (c: Change, n: number, key: 'face' | 'look' | 'text' | 'hidden', what: React.ReactNode, name: string) => (
    <li key={c.t + key} className={Math.abs(c.t - time) < 0.04 ? 'on' : ''}>
      <label className="when"><span className="sr">{name} at, in seconds</span><input type="number" min={0} max={long} step={0.1} defaultValue={c.t} onBlur={(e) => { const t = Math.min(long, Math.max(0, +e.target.value || 0)); if (t !== c.t) { up(n, (x) => { x.t = t; }); set({ time: t, playing: false }); } }} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} /> s</label>
      <div className="what">{what}</div><IconButton icon="close" label={`Remove: ${name} at ${c.t} s`} onClick={() => drop(n, key)} />
    </li>);
  const mine = (c: Change) => (c.eyes && lib.faces.find((f) => sameFace(c, f))?.id) ?? c.face!, faces = cat ? facesOf(cat.char, facing(cat, 'head')) : new Set<string>();
  return (
    <Section title="Changes over time">
      {l.length ? <ul className="changes">{l.flatMap((c, n) => [
        c.hidden !== undefined && row(c, n, 'hidden', <select aria-label="Seen or not" value={c.hidden ? 'gone' : c.pop ? 'pop' : 'cut'} onChange={(e) => up(n, (x) => { x.hidden = e.target.value === 'gone'; x.pop = e.target.value === 'pop'; })}><option value="gone">{c.t ? 'Disappears' : 'Starts hidden'}</option><option value="pop">Pops in</option><option value="cut">Appears</option></select>, 'Seen or not'),
        c.face && row(c, n, 'face', <select aria-label="Expression" value={mine(c)} onChange={(e) => pick(n, e.target.value)}>{(Object.keys(FACE_NAMES) as Face[]).filter((f) => faces.has(f) || f === c.face).map((f) => <option key={f} value={f}>{FACE_NAMES[f]}</option>)}{lib.faces.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>, 'Expression'),
        c.look !== undefined && cat && row(c, n, 'look', <select aria-label="Head angle" value={c.look ?? ''} onChange={(e) => up(n, (x) => { x.look = (e.target.value || null) as View | null; })}><option value="">Head straight</option>{(Object.keys(VIEWS) as View[]).filter((v) => viewsOf(cat.char).includes(v)).map((v) => <option key={v} value={v}>Head: {VIEW_NAMES[v].toLowerCase()}</option>)}</select>, 'Head angle'),
        c.text !== undefined && row(c, n, 'text', <textarea rows={2} aria-label="Words" value={c.text} onChange={(e) => up(n, (x) => { x.text = e.target.value; }, 'words')} />, 'Words'),
      ])}</ul> : <p className="note">Move the playhead to a moment, then choose what happens there.</p>}
      <div className="row wrap">
        {(cat || wordy(item)) && <button type="button" title={withKey(cat ? 'New face from here on' : 'New words from here on', 'X')} onClick={() => start(item)}>{cat ? 'New face' : 'New words'}</button>}
        {cat && <button type="button" onClick={() => changeHere(cat.id, { look: cat.look ?? null })}>Turn head</button>}
        <button type="button" onClick={() => changeHere(item.id, { hidden: false, pop: true })}>Pop in</button><button type="button" onClick={() => changeHere(item.id, { hidden: true, pop: false })}>Disappear</button>
      </div>
    </Section>
  );
}
