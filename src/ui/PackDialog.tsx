import { useEffect, useMemo, useRef, useState } from 'react';
import { type Face, type Slot, type View, SLOTS, VIEWS, onHead } from '../art/cats.ts';
import { isReal, realPart } from '../art/real.ts';
import { activeCat, catIn, edit, get, guard, say, swapCat, useArt } from '../editor.ts';
import { type HeadArt, type Pack, type PackPart, type Picture, type Sheet, addAsset, decode, lib, picture, savePack } from '../library.ts';
import { type Piece, type Pixels, type Rect, applyMask, backdrop, splitSheet } from '../pixels.ts';
import { SMALL, ctxOf, partSprite, ready } from '../render.ts';
import { FACE_NAMES, SLOT_NAMES, VIEW_NAMES, catName, joint, makeCat, mat, rest, restOrder, uid } from '../scene.ts';
import { Dialog, IconButton, Slider, degrees, pickFiles, pixels } from './bits.tsx';

/** A cut-out being tagged. u, v: joint position inside it, 0 to 1. */
interface Draft { id: string; sheet: string; rect: Rect; label?: number; turn: number; slot: Slot | ''; view: View; face: HeadArt; u: number; v: number; ax?: number; ay?: number; size?: number }
interface Loaded extends Sheet { name: string; art: Picture; knocked: Picture; split: ReturnType<typeof splitSheet>; solid: boolean }
const JOINT: Record<string, [number, number]> = { head: [0.5, 0.87], torso: [0.5, 0.5], arm: [0.5, 0.14], foot: [0.5, 0.3], tail: [0.5, 0.94] };
const kind = (s: Slot) => s.replace(/[LR]$/, '');
const HEADS: [HeadArt, string][] = [...(Object.entries(FACE_NAMES) as [Face, string][]), ['blink', 'Eyes closed (for blinking)'], ['meow', 'Mouth open (for meowing)']];

function prepare(asset: string, name: string, art: Picture, gap: number, knock?: number): Loaded {
  const { width: w, height: h } = art, px: Pixels = ctxOf(art).getImageData(0, 0, w, h); let clear = 0; for (let k = 3; k < px.data.length; k += 4) if (px.data[k] < 24) clear++;
  const solid = clear < (w * h) * 0.01; let knocked = art; if (knock !== undefined) { applyMask(px, backdrop(px, knock), true); knocked = new OffscreenCanvas(w, h); ctxOf(knocked).putImageData(px as ImageData, 0, 0); }
  return { asset, name, art, knocked, gap, knock, solid, split: splitSheet(px, gap) };
}
function crop(s: Loaded, d: Draft, all: Draft[]): OffscreenCanvas {
  const [x, y, w, h] = d.rect.map(Math.round) as Rect, c = new OffscreenCanvas(Math.max(1, w), Math.max(1, h)), k = ctxOf(c); k.drawImage(s.knocked, -x, -y);
  if (d.label) { // neighbours that poke into this box belong to their own piece
    const others = new Set(all.filter((o) => o.sheet === d.sheet && o.label && o.label !== d.label).map((o) => o.label!)), p = k.getImageData(0, 0, c.width, c.height), { labels, cell, cols } = s.split; let hit = false;
    for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) if (others.has(labels[Math.floor((y + j) / cell) * cols + Math.floor((x + i) / cell)])) { p.data[(j * c.width + i) * 4 + 3] = 0; hit = true; } if (hit) k.putImageData(p, 0, 0);
  }
  if (!d.turn) return c; const a = (d.turn * Math.PI) / 180, W = Math.ceil(Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a))), H = Math.ceil(Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a))), o = new OffscreenCanvas(W, H), q = ctxOf(o); q.imageSmoothingQuality = 'high'; q.translate(W / 2, H / 2); q.rotate(a); q.drawImage(c, -w / 2, -h / 2); return o;
}
/** Canvas units per pixel: the whole sheet shares one scale when it has a head or body to measure by. */
function scaleOf(d: Draft, all: Draft[]): number {
  if (d.size) return d.size; const mates = all.filter((o) => o.sheet === d.sheet && o.slot && o.view === d.view), by = mates.find((o) => o.slot === 'head') ?? mates.find((o) => o.slot === 'torso'), wide = { head: 520, torso: 385, arm: 100, foot: 150, tail: 95 } as Record<string, number>;
  if (by && mates.length > 1) return wide[by.slot] / by.rect[2]; return d.slot ? wide[kind(d.slot)] / d.rect[2] : 1;
}
const guess = (ps: Piece[], sheet: string, view: View): Draft[] => { const big = [...ps].sort((a, b) => b.rect[2] * b.rect[3] - a.rect[2] * a.rect[3]), flat = (p?: Piece) => (p ? p.rect[2] / p.rect[3] : 0); if (flat(big[1]) > flat(big[0])) [big[0], big[1]] = [big[1], big[0]]; /* of the two biggest pieces, the head is the wider shape */ return ps.map((p) => { const n = big.indexOf(p), slot: Slot | '' = ps.length < 3 ? '' : n === 0 ? 'head' : n === 1 ? 'torso' : '', [u, v] = slot ? JOINT[slot] : [0.5, 0.5]; return { id: uid(), sheet, rect: p.rect, label: p.label, turn: 0, slot, view, face: 'blank', u, v }; }); };

export function PackDialog({ pack: packId, head, onClose }: { pack?: string; head?: boolean; onClose: () => void }) {
  const from = packId ? lib.packs.get(packId) : undefined, wearing = activeCat(get().project, get().sel)?.char, art = useArt();
  const [name, setName] = useState(from?.name ?? (head ? `${catName(wearing ?? '') ?? 'My'} remix` : 'My cat')), [base] = useState(from?.base ?? (head && !from && wearing && catName(wearing) ? wearing : undefined));
  const [sheets, setSheets] = useState<Loaded[]>([]), [now, setNow] = useState(0), [drafts, setDrafts] = useState<Draft[]>([]), [on, setOn] = useState<string | null>(null), [view, setView] = useState<View>('front'), [busy, setBusy] = useState(false);
  const sheet = sheets[now], mine = drafts.filter((d) => d.sheet === sheet?.asset), sel = drafts.find((d) => d.id === on), up = (id: string, f: Partial<Draft>) => setDrafts((l) => l.map((d) => (d.id === id ? { ...d, ...f } : d)));

  useEffect(() => { if (!from) return; guard((async () => { // reopen with every box, tag and joint as it was left
    const l: Loaded[] = []; for (const s of from.sheets) { const a = lib.assets.get(s.asset); if (a) l.push(prepare(s.asset, a.name, picture(s.asset) ?? (await decode(a.blob)), s.gap, s.knock)); } setSheets(l);
    setDrafts(from.parts.map((p) => { const a = picture(p.asset); return { ...p, face: p.face ?? 'blank', turn: p.turn ?? 0, u: a ? p.px / a.width : 0.5, v: a ? p.py / a.height : 0.5 } as Draft; }));
    for (const p of from.parts) if (!picture(p.asset)) { const c = await decode(lib.assets.get(p.asset)!.blob); up(p.id, { u: p.px / c.width, v: p.py / c.height }); }
  })()); }, []);

  async function bring(files: File[]) {
    for (const f of files) { const a = await addAsset(f, f.name, 'sheet'), s = prepare(a.id, f.name, picture(a.id)!, 6), ps = s.split.pieces; setSheets((l) => { setNow(l.length); return [...l, s]; }); const d = guess(ps, a.id, view); if (d.length === 1 || head) { d[0].slot = 'head'; [d[0].u, d[0].v] = JOINT.head; d[0].face = head ? 'happy' : 'blank'; if (head) d.slice(1).forEach((o) => (o.slot = '')); } setDrafts((l) => [...l, ...d]); setOn(d[0]?.id ?? null); }
  }
  const resplit = (gap: number, knock = sheet.knock) => { const s = prepare(sheet.asset, sheet.name, sheet.art, gap, knock); setSheets((l) => l.map((o, i) => (i === now ? s : o))); const kept = mine.filter((d) => d.slot && s.split.pieces.some((p) => p.rect.join() === d.rect.join())), add = guess(s.split.pieces, s.asset, view).filter((d) => !kept.some((k) => k.rect.join() === d.rect.join())); const d = [...kept.map((k) => ({ ...k, label: s.split.pieces.find((p) => p.rect.join() === k.rect.join())!.label })), ...add]; setDrafts((l) => [...l.filter((o) => o.sheet !== s.asset), ...d]); setOn(null); };
  const tag = (slot: Slot | '') => { if (!sel) return; const [u, v] = slot ? JOINT[kind(slot)] : [sel.u, sel.v]; up(sel.id, { slot, u, v, ax: undefined, ay: undefined }); };

  // ---------- boxes on the sheet ----------
  const svg = useRef<SVGSVGElement>(null), drag = useRef<{ id: string; at: [number, number]; rect: Rect; corner: number } | null>(null);
  const pt = (e: React.PointerEvent): [number, number] => { const m = svg.current!.getScreenCTM()!.inverse(), p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); return [p.x, p.y]; };
  const down = (e: React.PointerEvent) => { const t = e.target as SVGElement, id = t.dataset.id, p = pt(e); svg.current!.setPointerCapture(e.pointerId); if (id) { setOn(id); drag.current = { id, at: p, rect: drafts.find((d) => d.id === id)!.rect, corner: +(t.dataset.corner ?? -1) }; } else { const d: Draft = { id: uid(), sheet: sheet.asset, rect: [p[0], p[1], 1, 1], turn: 0, slot: '', view, face: 'blank', u: 0.5, v: 0.5 }; setDrafts((l) => [...l, d]); setOn(d.id); drag.current = { id: d.id, at: p, rect: d.rect, corner: 2 }; } };
  const moveBox = (e: React.PointerEvent) => { const g = drag.current; if (!g) return; const p = pt(e), dx = p[0] - g.at[0], dy = p[1] - g.at[1]; if (Math.hypot(dx, dy) < 2) return; let [x, y, w, h] = g.rect; if (g.corner < 0) { x += dx; y += dy; } else { const l = g.corner === 0 || g.corner === 3, t = g.corner < 2; if (l) { x += dx; w -= dx; } else w += dx; if (t) { y += dy; h -= dy; } else h += dy; if (w < 0) { x += w; w = -w; } if (h < 0) { y += h; h = -h; } } const W = sheet.art.width, H = sheet.art.height; x = Math.max(0, Math.min(W - 2, x)); y = Math.max(0, Math.min(H - 2, y)); up(g.id, { rect: [Math.round(x), Math.round(y), Math.round(Math.min(W - x, w)), Math.round(Math.min(H - y, h))], ...(g.corner >= 0 ? { label: undefined } : {}) }); };
  const upBox = () => { const g = drag.current; drag.current = null; if (g) setDrafts((l) => l.filter((d) => d.id !== g.id || (d.rect[2] > 6 && d.rect[3] > 6))); };

  // ---------- assembled preview ----------
  const canvas = useRef<HTMLCanvasElement>(null), cuts = useMemo(() => new Map(drafts.filter((d) => d.slot).flatMap((d) => { const s = sheets.find((o) => o.asset === d.sheet); return s ? [[d.id, crop(s, d, drafts)] as const] : []; })), [drafts, sheets]), S = 320 / 980, spots = useRef<{ id: string; box: Rect }[]>([]);
  /** Where a part joins the cat being edited: photo cats have their own proportions. */
  const home = (slot: Slot, v: View): [number, number] => { const r = base && isReal(base) ? realPart(base, slot, v) : null, h = r && onHead(slot) ? realPart(base!, 'head', v) : null; return r ? [r.ax + (h?.ax ?? 0), r.ay + (h?.ay ?? 0)] : joint(slot, v); };
  const place = (d: Draft): [number, number] => (d.ax !== undefined && d.ay !== undefined ? [d.ax, d.ay] : home(d.slot as Slot, d.view)), used = (slot: Slot) => { const l = drafts.filter((d) => d.slot === slot && d.view === view); return l.find((d) => d.id === on) ?? l.find((d) => d.face === 'blank') ?? l[0]; };
  useEffect(() => {
    const c = canvas.current; if (!c) return; /* nothing to show until a sheet is in */ const x = ctxOf(c); c.width = c.height = 640; const stand = base && makeCat(base, { view });
    ready(() => {
      x.setTransform(2, 0, 0, 2, 0, 0); x.clearRect(0, 0, 320, 320); x.translate(160, 160 + 145 * S); x.scale(S, S); spots.current = [];
      for (const slot of restOrder(view, !!base && isReal(base))) { if (onHead(slot) && used('head')) continue; /* a new head brings its own face */ const d = used(slot), cut = d && cuts.get(d.id); x.save();
        if (cut) { const k = scaleOf(d, drafts), [ax, ay] = place(d); x.translate(ax, ay); x.scale(k, k); x.drawImage(cut, -d.u * cut.width, -d.v * cut.height); if (d.id === on) { x.strokeStyle = '#c93d66'; x.lineWidth = 3 / k; x.strokeRect(-d.u * cut.width, -d.v * cut.height, cut.width, cut.height); x.fillStyle = '#c93d66'; x.beginPath(); x.arc(0, 0, 9 / k, 0, 7); x.fill(); } spots.current.push({ id: d.id, box: [ax - d.u * cut.width * k, ay - d.v * cut.height * k, cut.width * k, cut.height * k] }); }
        else if (stand) { const sp = partSprite(stand, stand.parts.find((q) => q.slot === slot)!, SMALL); if (sp) { const [hx, hy] = home(slot, view); x.transform(...mat({ x: hx, y: hy, rot: isReal(base!) ? realPart(base!, slot, view)!.lean : rest(slot, view).rot })); x.globalAlpha = 0.9; x.scale(1 / sp.res, 1 / sp.res); x.drawImage(sp.img, -sp.px, -sp.py); } }
        x.restore(); }
    });
  }, [cuts, view, on, art, drafts, base]);
  const nudge = useRef<{ id: string; x: number; y: number; ax: number; ay: number } | null>(null);
  const grab = (e: React.PointerEvent) => { const r = canvas.current!.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width * 320 - 160) / S, y = ((e.clientY - r.top) / r.height * 320 - 160 - 145 * S) / S, hit = [...spots.current].reverse().find(({ box: b }) => x > b[0] && y > b[1] && x < b[0] + b[2] && y < b[1] + b[3]); if (!hit) return; const d = drafts.find((o) => o.id === hit.id)!, [ax, ay] = place(d); setOn(d.id); setNow(Math.max(0, sheets.findIndex((s) => s.asset === d.sheet))); nudge.current = { id: d.id, x: e.clientX, y: e.clientY, ax, ay }; canvas.current!.setPointerCapture(e.pointerId); };
  const drift = (e: React.PointerEvent) => { const n = nudge.current; if (!n) return; const k = 320 / canvas.current!.getBoundingClientRect().width / S; up(n.id, { ax: n.ax + (e.clientX - n.x) * k, ay: n.ay + (e.clientY - n.y) * k }); };

  async function save() {
    const good = drafts.filter((d) => d.slot && cuts.has(d.id)); if (!good.length) return say('Tag at least one piece with a body part first', true); if (!base && !good.some((d) => d.slot === 'head')) return say('Tag one piece as the head first', true); setBusy(true);
    try {
      const parts: PackPart[] = []; for (const d of good) { const c = cuts.get(d.id)!, a = await addAsset(await c.convertToBlob({ type: 'image/png' }), `${name} ${SLOT_NAMES[d.slot as Slot]}`, 'part'), [ax, ay] = place(d); parts.push({ id: d.id, slot: d.slot as Slot, view: d.view, ...(d.slot === 'head' ? { face: d.face } : {}), asset: a.id, px: d.u * c.width, py: d.v * c.height, ax, ay, size: scaleOf(d, drafts), sheet: d.sheet, rect: d.rect, label: d.label, turn: d.turn }); }
      const p: Pack = { id: from?.id ?? 'pack-' + uid(), name: name.trim() || 'My cat', base, sheets: sheets.map(({ asset, gap, knock }) => ({ asset, gap, knock })), parts }; await savePack(p); swapCat(p.id); const face = head && good.find((d) => d.slot === 'head')?.face, cat = activeCat(get().project, get().sel); if (face && face in FACE_NAMES && cat) edit((q) => { catIn(q, cat.id).face = face as Face; }); /* show the new head straight away */ say(`Saved ${p.name}`); onClose();
    } catch (e) { say(e instanceof Error ? e.message : 'That didn’t save', true); setBusy(false); }
  }
  const have = (v: View) => drafts.some((d) => d.view === v && d.slot), dup = async () => { if (!from) return; const p: Pack = { ...structuredClone(from), id: 'pack-' + uid(), name: from.name + ' copy' }; await savePack(p); say(`Made ${p.name}`); onClose(); };

  return (
    <Dialog wide title={from ? `Edit ${from.name}` : head ? 'Import another head' : 'Import your own cat art'} onClose={() => (!drafts.length || from || confirm('Close without saving this cat?')) && onClose()}>
      {!sheets.length ? (
        <div className="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); guard(bring([...e.dataTransfer.files].filter((f) => f.type.startsWith('image/')))); }}>
          <p>Drop a PNG with {head ? 'the new head' : 'all the cat’s parts spread out, or one PNG per part'}. Pieces are found by the gaps between them.</p><button type="button" className="primary" onClick={() => guard(pickFiles('image/*', true).then(bring))}>Choose pictures</button></div>
      ) : (
        <div className="pack">
          <section className="pack-sheet">
            <div className="row wrap">{sheets.map((s, i) => <button key={s.asset} type="button" aria-pressed={i === now} onClick={() => { setNow(i); setOn(null); }}>{s.name}</button>)}<button type="button" onClick={() => guard(pickFiles('image/*', true).then(bring))}>Add pictures</button></div>
            <div className="sheet"><SheetPicture art={sheet.knocked} /><svg ref={svg} viewBox={`0 0 ${sheet.art.width} ${sheet.art.height}`} onPointerDown={down} onPointerMove={moveBox} onPointerUp={upBox}>{mine.map((d) => { const [x, y, w, h] = d.rect, r = Math.max(sheet.art.width, sheet.art.height) / 90; return <g key={d.id} className={`${d.id === on ? 'on' : ''}${d.slot ? ' tagged' : ''}`}><rect data-id={d.id} x={x} y={y} width={w} height={h} vectorEffect="non-scaling-stroke" /><text x={x + r * 0.6} y={y + r * 2.4} fontSize={r * 2.2}>{d.slot ? SLOT_NAMES[d.slot] : '?'}</text>{d.id === on && [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map((p, i) => <circle key={i} data-id={d.id} data-corner={i} cx={p[0]} cy={p[1]} r={r} />)}</g>; })}</svg></div>
            <Slider label="Join pieces closer than" value={sheet.gap} min={1} max={60} step={1} show={(v) => `${v} px`} onChange={(v) => resplit(v)} />
            {(sheet.solid || sheet.knock !== undefined) && <div className="row wrap"><p className="note">{sheet.knock === undefined ? 'This picture has no transparency.' : 'Background removed.'}</p>{sheet.knock === undefined ? <button type="button" onClick={() => resplit(sheet.gap, 22)}>Remove plain background</button> : <Slider label="Background tolerance" value={sheet.knock} min={2} max={80} step={1} show={pixels} onChange={(v) => resplit(sheet.gap, v)} />}</div>}
            <p className="note">Click a piece to tag it. Drag its corners to fix the crop, or drag on an empty spot to add a box.</p>
          </section>
          <section className="pack-tags">
            {sel ? <>
              <label className="field"><span>Body part</span><select value={sel.slot} onChange={(e) => tag(e.target.value as Slot | '')}><option value="">Not used</option>{SLOTS.map((s) => <option key={s} value={s}>{SLOT_NAMES[s]}</option>)}</select></label>
              <label className="field"><span>Seen from</span><select value={sel.view} onChange={(e) => { const v = e.target.value as View; up(sel.id, { view: v, ax: undefined, ay: undefined }); setView(v); }}>{(Object.keys(VIEWS) as View[]).map((v) => <option key={v} value={v}>{VIEW_NAMES[v]}</option>)}</select></label>
              {sel.slot === 'head' && <label className="field"><span>Expression</span><select value={sel.face} onChange={(e) => up(sel.id, { face: e.target.value as HeadArt })}>{HEADS.map(([f, n]) => <option key={f} value={f}>{n}</option>)}</select></label>}
              {sel.slot && <>
                <Slider label="Size" value={scaleOf(sel, drafts) * sel.rect[2]} min={20} max={900} step={1} show={pixels} onChange={(v) => up(sel.id, { size: v / sel.rect[2] })} />
                <Slider label="Turn" value={sel.turn} min={-180} max={180} step={1} neutral={0} show={degrees} onChange={(v) => up(sel.id, { turn: v })} />
                <Slider label="Joint, left to right" value={sel.u} min={0} max={1} onChange={(v) => up(sel.id, { u: v })} /><Slider label="Joint, top to bottom" value={sel.v} min={0} max={1} onChange={(v) => up(sel.id, { v })} />
                <p className="note">{kind(sel.slot) === 'tail' ? 'Turn the tail so it points straight up.' : kind(sel.slot) === 'arm' ? 'Turn the arm so the paw points straight down.' : 'The dot is where this part turns.'}</p></>}
              <div className="row"><button type="button" onClick={() => up(sel.id, { ax: undefined, ay: undefined, size: undefined })}>Reset position</button><IconButton icon="trash" label="Delete this box" onClick={() => { setDrafts((l) => l.filter((d) => d.id !== sel.id)); setOn(null); }} /></div>
            </> : <p className="note">{drafts.filter((d) => d.slot).length} of {drafts.length} pieces tagged.</p>}
          </section>
          <section className="pack-view">
            <canvas ref={canvas} aria-label="The assembled cat" onPointerDown={grab} onPointerMove={drift} onPointerUp={() => { nudge.current = null; }} />
            <div className="row wrap">{(Object.keys(VIEWS) as View[]).filter((v) => base || have(v) || v === view).map((v) => <button key={v} type="button" aria-pressed={v === view} onClick={() => setView(v)}>{VIEW_NAMES[v]}</button>)}</div>
            <p className="note">Drag a part to set where it sits on the body.{base && ` Anything you don’t add stays ${catName(base)}’s.`} A missing left or right paw is mirrored from the other.</p>
            <label className="field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
            <div className="row"><button type="button" className="primary" disabled={busy} onClick={() => void save()}>{busy ? 'Saving' : 'Save cat'}</button>{from && <button type="button" onClick={() => guard(dup())}>Duplicate</button>}</div>
          </section>
        </div>
      )}
    </Dialog>
  );
}
function SheetPicture({ art }: { art: Picture }) { const ref = useRef<HTMLCanvasElement>(null); useEffect(() => { const c = ref.current!; c.width = art.width; c.height = art.height; ctxOf(c).drawImage(art, 0, 0); }, [art]); return <canvas ref={ref} className="checks" />; }
