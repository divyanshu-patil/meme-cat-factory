import { useCallback, useEffect, useRef, useState } from 'react';
import { propById } from '../art/props.ts';
import { addPicture, addProp, chosen, edit, endEdit, get, groupOf, guard, itemOf, moment, move, moveAll, open, partOf, playPause, select, set, shown, target, toggle, useArt, useEditor, watch } from '../editor.ts';
import { lib, listProjects, onArt } from '../library.ts';
import { type Box, type Sel, ctxOf, drawFinal, edges, outline, parentFrame, pick } from '../render.ts';
import { type Edges, type Mat, type Project, type Xf, SLOT_NAMES, around, at, inv, isLimb, lengthOf, makeProp, mat, mul } from '../scene.ts';
import { IconButton, typeWords } from './bits.tsx';
import { ghost } from './Frames.tsx';
import { withKey } from './keys.ts';
import { drill } from './Parts.tsx';
const { PI, abs, atan2, hypot, max, min, round } = Math;

interface Camera { z: number; x: number; y: number }
type Grip = 'scale' | 'wide' | 'tall' | 'rotate';
interface Drag { sel: Sel; kind: 'move' | 'limb' | Grip | 'pan' | 'box'; p0: [number, number]; screen: [number, number]; frame: Mat; from: Xf; pivot: [number, number]; box?: Box; m?: Mat; cam: Camera; moved: boolean; tag: string; /** what a click without a drag picks up */ inner?: Sel; /** several layers moving together, and where each one was */ crowd?: { from: Map<string, Xf>; box: Edges } }
const SAFE = 0.06;

export function Stage({ guides, onGuides, onLibrary }: { guides: boolean; onGuides: () => void; /** set while the library is closed */ onLibrary?: () => void }) {
  const wrap = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), drag = useRef<Drag | null>(null), space = useRef(false), tapped = useRef(false), fitted = useRef(true);
  const [cam, setCam] = useState<Camera>({ z: 0.5, x: 0, y: 0 }), camRef = useRef(cam); camRef.current = cam;
  const [snap, setSnap] = useState<{ x?: number; y?: number }>({}), [size, setSize] = useState({ w: 0, h: 0 }), [grabbing, setGrabbing] = useState(false), [marquee, setMarquee] = useState<Edges | null>(null), more = useEditor((s) => s.more);
  const project = useEditor((s) => s.project), sel = useEditor((s) => s.sel), playing = useEditor((s) => s.playing), time = useEditor((s) => (s.playing ? 0 : s.time)); useArt();

  const fit = useCallback(() => { const el = wrap.current; if (!el) return; const { w, h } = get().project, W = el.clientWidth, H = el.clientHeight, z = min((W - 90) / w, (H - 130) / h); fitted.current = true; setCam({ z, x: (W - w * z) / 2, y: (H - h * z) / 2 + 6 }); }, []);
  useEffect(() => { const o = new ResizeObserver(() => { setSize({ w: wrap.current!.clientWidth, h: wrap.current!.clientHeight }); if (fitted.current) fit(); }); o.observe(wrap.current!); return () => o.disconnect(); }, [fit]);
  useEffect(fit, [project.id, project.w, project.h, fit]);

  // one paint per frame at most, whatever caused it
  const dirty = useRef(true);
  useEffect(() => { dirty.current = true; }, [cam, size, guides, snap]);
  useEffect(() => {
    const touch = () => { dirty.current = true; }, offs = [watch(touch), onArt(touch)]; let raf = 0, last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop); const s = get(), dt = min(0.1, (now - last) / 1000); last = now;
      if (s.playing) { const t = s.time + dt, d = lengthOf(s.project); if (t < d) set({ time: t }); else if (s.project.loop) set({ time: t % d }); else set({ time: d, playing: false }); }
      if (dirty.current) { dirty.current = false; paint(canvas.current!, camRef.current); }
    };
    raf = requestAnimationFrame(loop); return () => { cancelAnimationFrame(raf); offs.forEach((f) => f()); };
  }, []);

  useEffect(() => { // wheel needs a non-passive listener
    const el = wrap.current!, wheel = (e: WheelEvent) => {
      e.preventDefault(); fitted.current = false; const r = el.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      setCam((c) => { if (!(e.ctrlKey || e.metaKey)) return { ...c, x: c.x - e.deltaX, y: c.y - e.deltaY }; const z = min(6, max(0.08, c.z * Math.exp(-e.deltaY * 0.008))), k = z / c.z; return { z, x: mx - (mx - c.x) * k, y: my - (my - c.y) * k }; });
    };
    const key = (e: KeyboardEvent) => { if (e.code === 'Space' && !(e.target as HTMLElement).closest('input,textarea,select,button') && !document.querySelector('dialog[open]')) { e.preventDefault(); if (e.type === 'keyup' && space.current && tapped.current) playPause(); space.current = e.type === 'keydown'; if (!e.repeat) tapped.current = space.current; } };
    el.addEventListener('wheel', wheel, { passive: false }); addEventListener('keydown', key); addEventListener('keyup', key);
    return () => { el.removeEventListener('wheel', wheel); removeEventListener('keydown', key); removeEventListener('keyup', key); };
  }, []);
  const zoom = (k: number) => { fitted.current = false; setCam((c) => { const z = min(6, max(0.08, c.z * k)), q = z / c.z, mx = size.w / 2, my = size.h / 2; return { z, x: mx - (mx - c.x) * q, y: my - (my - c.y) * q }; }); };

  camera.zoom = zoom; camera.fit = fit; camera.actual = () => zoom(1 / camRef.current.z);

  const point = (e: { clientX: number; clientY: number }): [number, number] => { const r = wrap.current!.getBoundingClientRect(), c = camRef.current; return [(e.clientX - r.left - c.x) / c.z, (e.clientY - r.top - c.y) / c.z]; };

  function down(e: React.PointerEvent) {
    if (e.button === 2) return; let s = get(); (document.activeElement as HTMLElement | null)?.blur?.();
    const p = point(e), grip = (e.target as Element).getAttribute('data-grip') as Grip | null, start = (d: Pick<Drag, 'sel' | 'kind'> & Partial<Drag>) => {
      const o = shown(s.project, d.sel); if (!o && d.kind !== 'pan') return;
      drag.current = { p0: p, screen: [e.clientX, e.clientY], frame: d.kind === 'pan' ? [1, 0, 0, 1, 0, 0] : parentFrame(s.project, d.sel, moment()), from: o ? { ...o } : { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, pivot: [0, 0], cam: camRef.current, moved: false, tag: 'drag' + Date.now(), ...d };
      wrap.current!.setPointerCapture(e.pointerId); setGrabbing(true);
    };
    if (e.button === 1 || space.current) { tapped.current = false; return start({ sel: { item: '' }, kind: 'pan' }); }
    if (s.playing) { set({ playing: false }); s = get(); }
    const near = (id: string) => { const b = edges(s.project, id, moment()); return b ? [b] : []; }, crowd = (ids: string[]) => { const boxes = ids.flatMap(near); return { from: new Map(ids.filter((id) => !s.project.items.find((i) => i.id === id)?.locked).map((id) => [id, { ...shown(s.project, { item: id })! }])), box: boxes.length ? around(boxes) : ([0, 0, 0, 0] as Edges) }; };
    if (grip && s.sel && s.more.length) { start({ sel: s.sel, kind: grip, crowd: crowd(chosen(s)) }); return; }
    if (grip && s.sel) { const o = outline(s.project, s.sel, moment()); if (o) start({ sel: s.sel, kind: grip, pivot: o.pivot, box: o.box, m: o.m }); return; }
    const n = pick(s.project, moment(), ...p); if (!n) { if (!e.shiftKey) set({ sel: null }); drag.current = { sel: { item: '' }, kind: 'box', p0: p, screen: [e.clientX, e.clientY], frame: [1, 0, 0, 1, 0, 0], from: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, pivot: [0, 0], cam: camRef.current, moved: false, tag: '' }; wrap.current!.setPointerCapture(e.pointerId); return; }
    if (e.shiftKey) { toggle(n.item.id); return; }
    const top = n.item.type === 'prop' && n.item.attach ? n.item.attach.cat : n.item.id, many = chosen(s).includes(top) && s.more.length ? chosen(s) : s.sel?.item === top ? [] : groupOf(s.project, top); // a group moves as one until a click picks one thing out of it
    if (many.length > 1) { const had = s.more.length > 0 && chosen(s).includes(top); if (!had) select([top, ...many.filter((x) => x !== top)]); start({ sel: { item: top }, kind: 'move', crowd: crowd(many), inner: had ? { item: top } : undefined }); return; }
    // the belly picks up the whole cat first and itself on a second click; heads, paws, feet and tails pose it
    const belly = n.part?.slot === 'torso' && s.sel?.item === n.item.id && !(n.item.type === 'cat' && n.part.locked), inner = belly && !s.sel!.part ? { item: n.item.id, part: n.part!.id } : undefined;
    const hit = n.part && n.item.type === 'cat' && (n.part.slot !== 'torso' || (belly && s.sel!.part === n.part.id)) ? drill(n.item, n.part) : undefined, part = hit && n.item.type === 'cat' ? n.item.parts.find((q) => q.id === hit) : undefined, next: Sel = part ? { item: n.item.id, part: part.id } : { item: n.item.id }; set({ sel: next });
    const pivot = at(n.m, 0, 0), reach = hypot(p[0] - pivot[0], p[1] - pivot[1]);
    start({ sel: next, kind: part && isLimb(part.slot) && !e.altKey && reach > 30 * hypot(n.m[0], n.m[1]) ? 'limb' : 'move', m: n.m, inner });
  }

  function moveTo(e: React.PointerEvent) {
    const d = drag.current; if (!d) return; const s = get();
    if (!d.moved && hypot(e.clientX - d.screen[0], e.clientY - d.screen[1]) < 3) return; d.moved = true;
    if (d.kind === 'pan') { fitted.current = false; setCam({ ...d.cam, x: d.cam.x + e.clientX - d.screen[0], y: d.cam.y + e.clientY - d.screen[1] }); return; }
    if (d.kind === 'box') { const q = point(e); setMarquee(around([[...d.p0, ...d.p0], [...q, ...q]])); return; }
    if (d.crowd) { crowdTo(d, d.crowd, point(e), e.altKey, e.shiftKey); return; }
    const back = inv(d.frame), a = at(back, ...d.p0), b = at(back, ...point(e)), { from } = d, item = itemOf(s.project, d.sel)!, part = partOf(item, d.sel), tol = 9 / camRef.current.z;
    if (d.kind === 'move') {
      let x = from.x + b[0] - a[0], y = from.y + b[1] - a[1]; const g: typeof snap = {};
      if (!e.altKey) {
        if (part) { if (hypot(x, y) < 16) x = y = 0; } // back onto its joint
        else if (item.type !== 'prop' || !item.attach) {
          const o = outline(s.project, d.sel, moment()), now = shown(s.project, d.sel)!; if (o) {
            const pts = [[0, 1], [2, 1], [2, 3], [0, 3]].map(([i, j]) => at(o.m, o.box[i], o.box[j])), xs = pts.map((q) => q[0] + x - now.x), ys = pts.map((q) => q[1] + y - now.y), { w, h } = s.project;
            const hx = best(min(...xs), max(...xs), w, x, tol), hy = best(min(...ys), max(...ys), h, NaN, tol); if (hx) { x += hx[0]; g.x = hx[1]; } if (hy) { y += hy[0]; g.y = hy[1]; }
          }
        }
      }
      setSnap(g); move(d.sel, { x, y }, d.tag); return;
    }
    if (d.kind === 'limb') {
      // swing toward the pointer, stretch a little, and only come off the joint when pulled hard
      const o = at(back, d.m![4], d.m![5]), g0 = hypot(a[0] - o[0], a[1] - o[1]), v = [b[0] - o[0], b[1] - o[1]], g1 = hypot(v[0], v[1]) || 1;
      let turn = ((atan2(v[1], v[0]) - atan2(a[1] - o[1], a[0] - o[0])) * 180) / PI; turn = ((turn + 540) % 360) - 180;
      const want = (g1 / g0) * from.sy, sy = min(1.55, max(0.7, want)), extra = max(0, g1 - (g0 * sy) / from.sy - 46);
      move(d.sel, { rot: from.rot + turn, sy: abs(want - from.sy) < 0.06 ? from.sy : sy, x: from.x + (want > 1.55 ? (v[0] / g1) * extra : 0), y: from.y + (want > 1.55 ? (v[1] / g1) * extra : 0) }, d.tag); return;
    }
    // handles keep the pivot still
    const piv = at(back, ...at(d.m!, ...d.pivot)), va = [a[0] - piv[0], a[1] - piv[1]], vb = [b[0] - piv[0], b[1] - piv[1]], next: Xf = { ...from };
    if (d.kind === 'rotate') { let r = from.rot + ((atan2(vb[1], vb[0]) - atan2(va[1], va[0])) * 180) / PI; r = ((r + 540) % 360) - 180; next.rot = e.shiftKey ? round(r / 15) * 15 : abs(r) < 2.5 ? 0 : r; }
    else if (d.kind === 'scale') { const k = max(0.05 / min(from.sx, from.sy), hypot(vb[0], vb[1]) / (hypot(va[0], va[1]) || 1)); next.sx = min(12, from.sx * k); next.sy = min(12, from.sy * k); }
    else { const r = (from.rot * PI) / 180, axis = d.kind === 'wide' ? [Math.cos(r), Math.sin(r)] : [-Math.sin(r), Math.cos(r)], pa = va[0] * axis[0] + va[1] * axis[1] || 1, k = min(12, max(0.1, abs((vb[0] * axis[0] + vb[1] * axis[1]) / pa))); if (d.kind === 'wide') next.sx = from.sx * k; else next.sy = from.sy * k; }
    const held = at(mat({ ...from, x: 0, y: 0 }), ...localPivot(d)), after = at(mat({ ...next, x: 0, y: 0 }), ...localPivot(d)); next.x = from.x + held[0] - after[0]; next.y = from.y + held[1] - after[1];
    const { x, y, rot, sx, sy } = next; move(d.sel, { x, y, rot, sx, sy }, d.tag);
  }
  /** Moves, scales or turns several layers about their shared middle. */
  function crowdTo(d: Drag, { from, box }: NonNullable<Drag['crowd']>, q: [number, number], free: boolean, steps: boolean) {
    const { w, h } = get().project, tol = 9 / camRef.current.z, cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2; let dx = 0, dy = 0, k = 1, turn = 0;
    if (d.kind === 'move') { dx = q[0] - d.p0[0]; dy = q[1] - d.p0[1]; const g: typeof snap = {}, hx = free ? undefined : best(box[0] + dx, box[2] + dx, w, NaN, tol), hy = free ? undefined : best(box[1] + dy, box[3] + dy, h, NaN, tol); if (hx) { dx += hx[0]; g.x = hx[1]; } if (hy) { dy += hy[0]; g.y = hy[1]; } setSnap(g); }
    else if (d.kind === 'rotate') { turn = ((atan2(q[1] - cy, q[0] - cx) - atan2(d.p0[1] - cy, d.p0[0] - cx)) * 180) / PI; if (steps) turn = round(turn / 15) * 15; }
    else k = min(12, max(0.05, hypot(q[0] - cx, q[1] - cy) / (hypot(d.p0[0] - cx, d.p0[1] - cy) || 1)));
    const r = (turn * PI) / 180, c = Math.cos(r) * k, s = Math.sin(r) * k; moveAll(new Map([...from].map(([id, o]) => { const x = o.x - cx, y = o.y - cy; return [id, { x: cx + x * c - y * s + dx, y: cy + x * s + y * c + dy, rot: ((o.rot + turn + 540) % 360) - 180, sx: o.sx * k, sy: o.sy * k }]; })), d.tag);
  }
  const localPivot = (d: Drag): [number, number] => d.pivot;
  const up = (e?: React.PointerEvent) => { const d = drag.current; if (d?.kind === 'box' && d.moved && marquee) { const { project: p } = get(), had = e?.shiftKey ? chosen() : [], hit = p.items.filter((i) => i.type !== 'lowres' && !(i.type === 'prop' && i.attach) && !i.hidden && !i.locked).filter((i) => { const b = edges(p, i.id, moment()); return b && b[0] < marquee[2] && b[2] > marquee[0] && b[1] < marquee[3] && b[3] > marquee[1]; }).flatMap((i) => groupOf(p, i.id)); select([...new Set([...hit.reverse(), ...had])]); } setMarquee(null); if (d?.inner && !d.moved) set({ sel: d.inner }); drag.current = null; setGrabbing(false); setSnap({}); endEdit(); };

  function drop(e: React.DragEvent) {
    e.preventDefault(); const p = point(e), files = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
    if (files.length) return guard(Promise.all(files.map((f, i) => addPicture(f, f.name, { x: p[0] + i * 30, y: p[1] + i * 30 }))));
    const id = e.dataTransfer.getData('text/prop'); if (!id) return;
    const s = get(), n = pick(s.project, moment(), ...p, (q) => !!q.part), spec = propById[id];
    if (!n?.part || n.item.type !== 'cat') { addProp(id, spec?.fit ? undefined : { x: p[0], y: p[1] }); return; }
    if (spec?.fit) { set({ sel: { item: n.item.id } }); addProp(id); return; }
    const local = at(inv(n.m), ...p), q = makeProp(id, undefined, { attach: { cat: n.item.id, part: n.part.id }, ...upright(n.m, local) }); edit((o) => o.items.push(q)); set({ sel: { item: q.id } });
  }

  const several = !playing && more.length ? chosen().flatMap((id) => { const b = edges(project, id, moment()); return b ? [b] : []; }) : [], shared = several.length > 1 ? around(several) : null;
  const box = playing || !sel ? null : shared ? { m: [1, 0, 0, 1, 0, 0] as Mat, box: shared } : outline(project, sel, moment()), view: Mat = [cam.z, 0, 0, cam.z, cam.x, cam.y], item = itemOf(project, sel), locked = !!(sel && !shared && target(project, sel)?.locked);
  const quad = box && (() => { const m = mul(view, box.m), b = box.box, c = ([[0, 1], [2, 1], [2, 3], [0, 3]] as const).map(([i, j]) => at(m, b[i], b[j])), mid = (p: number[], q: number[]) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], t = mid(c[0], c[1]), bot = mid(c[2], c[3]), l = hypot(t[0] - bot[0], t[1] - bot[1]) || 1; return { c, right: mid(c[1], c[2]), bottom: bot, knob: [t[0] + ((t[0] - bot[0]) / l) * 34, t[1] + ((t[1] - bot[1]) / l) * 34], top: t, joint: sel?.part ? at(m, 0, 0) : null }; })();
  const empty = !project.items.length, [last, setLast] = useState<Project>(); useEffect(() => { if (empty) guard(listProjects().then((l) => setLast(l.find((p) => p.items.length && p.id !== get().project.id)))); }, [empty]);

  return (
    <div ref={wrap} className={`stage${grabbing ? ' grabbing' : ''}`} onPointerDown={down} onPointerMove={moveTo} onPointerUp={up} onPointerCancel={() => up()} onDragOver={(e) => e.preventDefault()} onDrop={drop} onDoubleClick={typeWords} aria-label="Meme canvas" role="application">
      <canvas ref={canvas} />
      <svg className="overlay" width={size.w} height={size.h} aria-hidden="true">
        {snap.x !== undefined && <line className="snap" x1={cam.x + snap.x * cam.z} x2={cam.x + snap.x * cam.z} y1={cam.y} y2={cam.y + project.h * cam.z} />}
        {snap.y !== undefined && <line className="snap" y1={cam.y + snap.y * cam.z} y2={cam.y + snap.y * cam.z} x1={cam.x} x2={cam.x + project.w * cam.z} />}
        {several.map((b, i) => <rect key={i} className="each" x={cam.x + b[0] * cam.z} y={cam.y + b[1] * cam.z} width={(b[2] - b[0]) * cam.z} height={(b[3] - b[1]) * cam.z} />)}
        {marquee && <rect className="marquee" x={cam.x + marquee[0] * cam.z} y={cam.y + marquee[1] * cam.z} width={(marquee[2] - marquee[0]) * cam.z} height={(marquee[3] - marquee[1]) * cam.z} />}
        {quad && <>
          <polygon className={locked ? 'frame locked' : 'frame'} points={quad.c.map((p) => p.join()).join(' ')} />
          {!locked && <>
            <line className="stem" x1={quad.top[0]} y1={quad.top[1]} x2={quad.knob[0]} y2={quad.knob[1]} />
            {quad.joint && <circle className="joint" cx={quad.joint[0]} cy={quad.joint[1]} r="4.5" />}
            {quad.c.map((p, i) => <circle key={i} className="grip" data-grip="scale" cx={p[0]} cy={p[1]} r="7" style={{ cursor: i % 2 ? 'nesw-resize' : 'nwse-resize' }} />)}
            {item?.type !== 'text' && !shared && <><rect className="grip" data-grip="wide" x={quad.right[0] - 6} y={quad.right[1] - 6} width="12" height="12" rx="3" style={{ cursor: 'ew-resize' }} /><rect className="grip" data-grip="tall" x={quad.bottom[0] - 6} y={quad.bottom[1] - 6} width="12" height="12" rx="3" style={{ cursor: 'ns-resize' }} /></>}
            <g className="knob" transform={`translate(${quad.knob[0]} ${quad.knob[1]})`}><circle data-grip="rotate" r="14" /><path d="M-4.5 3.5a4.5 3.6 0 1 1 9 0c0 2-2 2.6-4.5 2.6s-4.5-.6-4.5-2.6zM-7-1.5a1.8 2.3 0 1 0 .01 0M-2.8-5.5a1.8 2.3 0 1 0 .01 0M2.8-5.5a1.8 2.3 0 1 0 .01 0M7-1.5a1.8 2.3 0 1 0 .01 0" /></g>
          </>}
        </>}
      </svg>
      {empty && <div className="empty"><p>{onLibrary ? 'Drop a picture here, or' : 'Pick a cat on the left, or drop a picture here.'}</p>{onLibrary && <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={onLibrary}>Pick a cat</button>}{last && <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => guard(open(last))}>Continue “{last.name}”</button>}</div>}
      <div className="view-tools" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
        <IconButton icon="guides" label={guides ? 'Hide guides and safe margins' : 'Show guides and safe margins'} keys="G" on={guides} onClick={onGuides} />
        <button type="button" className="icon-btn" aria-label="Zoom out" title={withKey('Zoom out', '-')} onClick={() => zoom(1 / 1.25)}>−</button>
        <button type="button" className="zoom" title={withKey('Actual size', '1')} onClick={camera.actual}>{round(cam.z * 100)}%</button>
        <button type="button" className="icon-btn" aria-label="Zoom in" title={withKey('Zoom in', '+')} onClick={() => zoom(1.25)}>+</button>
        <IconButton icon="fit" label="Fit canvas to window" keys="0" onClick={fit} />
      </div>
      <p className="hint" key={time}>{more.length ? `${more.length + 1} layers selected. Drag to move them together, or click one to pick it out.` : hint(sel)}</p>
    </div>
  );

  function paint(c: HTMLCanvasElement, k: Camera) {
    const dpr = min(devicePixelRatio || 1, 2), W = wrap.current!.clientWidth, H = wrap.current!.clientHeight, { project: p } = get(); if (c.width !== round(W * dpr) || c.height !== round(H * dpr)) { c.width = round(W * dpr); c.height = round(H * dpr); }
    const x = ctxOf(c); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
    const w = p.w * k.z, h = p.h * k.z, e = min(w, h) * 0.11; // the sheet of paper has cat ears; they are not part of the meme
    for (const s of [0, 1]) { x.save(); x.translate(k.x + (s ? w : 0), k.y); x.scale(s ? -1 : 1, 1); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(e * 0.25, 2); x.quadraticCurveTo(e * 0.3, -e * 0.6, e * 0.5, -e * 0.68); x.quadraticCurveTo(e * 1.05, -e * 0.45, e * 1.35, 2); x.fill(); x.fillStyle = '#f9b7c8'; x.beginPath(); x.moveTo(e * 0.46, 2); x.quadraticCurveTo(e * 0.48, -e * 0.4, e * 0.58, -e * 0.44); x.quadraticCurveTo(e * 0.88, -e * 0.3, e * 1.06, 2); x.fill(); x.restore(); }
    x.save(); x.translate(k.x, k.y); x.beginPath(); x.rect(0, 0, w, h); x.clip();
    if (p.bg.type === 'none') { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.fillStyle = '#e6e4ee'; const q = 12; for (let j = 0; j * q < h; j++) for (let i = j % 2; i * q < w; i += 2) x.fillRect(i * q, j * q, q, q); }
    drawFinal(x, p, moment(), w, h);
    if (ghost.on && p.filmed && !get().playing && p.frames!.length > 1) { const l = p.frames!, was = l[(l.findIndex((f) => f.id === p.frame) + l.length - 1) % l.length], g = new OffscreenCanvas(max(1, round(w * dpr)), max(1, round(h * dpr))); drawFinal(ctxOf(g), { ...p, items: was.items, bg: was.bg }, moment(), g.width, g.height, false); x.globalAlpha = 0.28; x.drawImage(g, 0, 0, w, h); }
    x.restore();
    if (guidesRef.current) { x.save(); x.translate(k.x, k.y); x.strokeStyle = 'rgba(201,61,102,.55)'; x.lineWidth = 1; x.setLineDash([5, 5]); x.strokeRect(w * SAFE, h * SAFE, w * (1 - 2 * SAFE), h * (1 - 2 * SAFE)); x.beginPath(); x.moveTo(w / 2, 0); x.lineTo(w / 2, h); x.moveTo(0, h / 2); x.lineTo(w, h / 2); x.stroke(); x.restore(); }
  }
}
/** The nearest line to stick to: the middle of the canvas or its safe margins. */
function best(lo: number, hi: number, len: number, own: number, tol: number) { let hit: [number, number] | undefined; for (const [mine, line] of [[(lo + hi) / 2, len / 2], [own, len / 2], [lo, len * SAFE], [hi, len * (1 - SAFE)]]) { const off = line - mine; if (abs(off) < tol && (!hit || abs(off) < abs(hit[0]))) hit = [off, line]; } return hit; }
// the paint loop outlives renders, so it reads the current setting from here
/** The view controls of the canvas on screen, for the keyboard. */
export const camera = { zoom: (_: number) => {}, fit: () => {}, actual: () => {} };
const guidesRef = { current: false };
export const setGuides = (on: boolean) => { guidesRef.current = on; };

const upright = (m: Mat, [x, y]: [number, number]) => ({ x, y, rot: (-atan2(m[1], m[0]) * 180) / PI, sx: 1 / hypot(m[0], m[1]), sy: 1 / hypot(m[2], m[3]) });
/** Moves a prop to another parent without it appearing to jump. */
export function attachTo(id: string, to: { cat: string; part: string } | undefined) {
  const s = get(), o = outline(s.project, { item: id }, moment()); if (!o) return;
  edit((p) => { const q = p.items.find((i) => i.id === id)!; if (q.type !== 'prop') return; q.attach = to; if (propById[q.asset]?.fit) return; const local = mul(inv(parentFrame(p, { item: id }, moment())), o.m), flip = local[0] * local[3] - local[1] * local[2] < 0; Object.assign(q, { x: local[4], y: local[5], flip, rot: (atan2(flip ? -local[1] : local[1], flip ? -local[0] : local[0]) * 180) / PI, sx: hypot(local[0], local[1]), sy: hypot(local[2], local[3]) }); });
}
function hint(sel: Sel | null) {
  const { project } = get(), i = itemOf(project, sel), part = partOf(i, sel); if (!i) return project.items.length ? 'Click anything to edit it. Drag a head, paw or tail to pose it.' : '';
  if (part) return part.slot === 'head' ? 'Drag to move the head. It snaps back to the neck when close.' : part.slot === 'torso' ? 'Only the belly moves now. Click “Whole cat” on the right to move everything again.' : isLimb(part.slot) ? `Drag to swing the ${SLOT_NAMES[part.slot].toLowerCase()}. Hold Option (Alt) to slide it freely.` : '';
  if (i.type === 'cat') return 'Drag the belly to move the cat. Click it again to edit only the belly.';
  if (i.type === 'text' || (i.type === 'shape' && i.kind !== 'line' && i.kind !== 'arrow')) return 'Double-click it or press Enter to change the words.';
  if (i.type === 'prop' && i.attach) return 'Attached to the cat, so it follows every movement.';
  return '';
}
export const nameOfProp = (asset: string, name?: string) => name ?? propById[asset]?.name ?? lib.assets.get(asset)?.name ?? 'Picture';
