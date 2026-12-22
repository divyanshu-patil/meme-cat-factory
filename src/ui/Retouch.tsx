import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { guard, say, useEditor } from '../editor.ts';
import { type Combine, type Crunch, type Liquid, type LiquifyMode, type LocalMode, type Mask, type Pixels, type Pt, type Rect, type Tone, adjust, alphaMask, applyLiquid, applyMask, backdrop, blank, bounds, combine, crunch, feather, grow, invert, liquid, liquify, localDab, spaced, wand, warp } from '../pixels.ts';
import { type Sel, ctxOf } from '../render.ts';
import { Choice, Color, Icon, IconButton, type IconName, Shortcuts, Slider, Toggle, degrees, pixels } from './bits.tsx';
import { type Group, press, show, withKey } from './keys.ts';
import { type Subject, type SubjectKey, add, choices, load } from './subjects.ts';
const { PI, abs, atan2, ceil, cos, floor, hypot, max, min, random, round, sin } = Math;

const TOOLS = {
  move: ['Move', 'move', 'Drag to move the selection, or the whole picture.', 'V'],
  rect: ['Box select', 'rect', 'Drag a box. Hold Shift to add, Option (Alt) to subtract.', 'M'],
  ellipse: ['Oval select', 'ellipse', 'Drag an oval. Hold Shift to add, Option (Alt) to subtract.', 'O'],
  lasso: ['Lasso cut-out', 'lasso', 'Draw around what you want, or click point by point and finish on the first one. Then choose Cut out.', 'L'],
  wand: ['Magic wand', 'wand', 'Click an area to select everything of a similar colour.', 'W'],
  brush: ['Brush', 'brush', 'Paint.', 'B'],
  fur: ['Fur brush', 'fur', 'Stroke in the direction the hair should lie.', 'F'],
  eraser: ['Eraser', 'eraser', 'Rub out to transparent.', 'E'],
  fill: ['Fill', 'fill', 'Click to pour colour into an area.', 'G'],
  gradient: ['Gradient', 'gradient', 'Drag from where the colour starts to where it fades out.', 'Shift+G'],
  shape: ['Shape', 'shape', 'Drag to draw a box, oval or line.', 'U'],
  picker: ['Pick colour', 'picker', 'Click to copy a colour from the picture.', 'I'],
  clone: ['Clone stamp', 'clone', 'Option-click (Alt-click) the spot to copy from, then paint.', 'S'],
  smudge: ['Smudge', 'smudge', 'Drag to smear pixels.', 'D'],
  local: ['Blur and tone', 'blur', 'Brush over an area to blur, sharpen, lighten or darken it.', 'J'],
  liquify: ['Liquify', 'liquify', 'Push, bulge, pinch or twirl. Restore undoes it where you brush.', 'Y'],
  warp: ['Warp', 'warp', 'Drag the points to bend the picture.', 'Q'],
  adjust: ['Colour', 'tone', 'Change colour and light for the picture or the selection.', 'C'],
  lowres: ['Low-res', 'guides', 'Ruin the quality of this picture on purpose.', 'P'],
} as const satisfies Record<string, readonly [name: string, icon: IconName, tip: string, key: string]>;
export type RetouchTool = keyof typeof TOOLS;
const GROUPS: [string, RetouchTool[]][] = [['Select and cut out', ['move', 'lasso', 'rect', 'ellipse', 'wand']], ['Paint', ['brush', 'fur', 'eraser', 'fill', 'gradient', 'shape', 'picker']], ['Repair', ['clone', 'smudge', 'local']], ['Reshape', ['liquify', 'warp']], ['Look', ['adjust', 'lowres']]];
const brushy = (t: RetouchTool) => ['brush', 'fur', 'eraser', 'clone', 'smudge', 'local', 'liquify'].includes(t);
const NO_TONE: Tone = { brightness: 0, contrast: 0, saturation: 0, hue: 0, warmth: 0 };
const LOW: Crunch = { detail: 0.3, jpeg: 0.4, fry: 0, colors: 0, noise: 0, smooth: true };

interface Shot { img: OffscreenCanvas; sel: Mask | null; flow?: Liquid; from?: OffscreenCanvas }
interface Options { size: number; hard: number; opacity: number; color: string; lock: boolean; matchFur: boolean; strength: number; liquify: LiquifyMode; local: Exclude<LocalMode, 'smudge'>; tolerance: number; connected: boolean; how: Combine; grid: number; shape: 'box' | 'oval' | 'line'; solid: boolean; line: number }
const copyOf = (c: OffscreenCanvas) => { const o = new OffscreenCanvas(c.width, c.height); ctxOf(o).drawImage(c, 0, 0); return o; };
const read = (c: OffscreenCanvas): Pixels => ctxOf(c).getImageData(0, 0, c.width, c.height);
const write = (c: OffscreenCanvas, p: Pixels, r?: Rect) => { const d = p instanceof ImageData ? p : new ImageData(p.data as Uint8ClampedArray<ArrayBuffer>, p.width, p.height); if (r) ctxOf(c).putImageData(d, 0, 0, ...r); else ctxOf(c).putImageData(d, 0, 0); };
const maskCanvas = (m: Mask, w: number, h: number) => { const p = blank(w, h); for (let k = 0; k < m.length; k++) p.data[k * 4 + 3] = m[k]; const c = new OffscreenCanvas(w, h); write(c, p); return c; };

/** The open picture and everything in progress on it. Lives outside React because it changes many times a second. */
class Doc {
  img: OffscreenCanvas; sel: Mask | null = null; past: Shot[] = []; future: Shot[] = [];
  // the current stroke or live effect always redraws from `base`
  base: OffscreenCanvas | null = null; ink: OffscreenCanvas | null = null; selArt: OffscreenCanvas | null = null; edge: Uint32Array | null = null;
  flow: Liquid | null = null; from: OffscreenCanvas | null = null; src: Pixels | null = null; out: Pixels | null = null;
  mesh: { pts: Pt[]; n: number; area: Rect; src: Pixels; rest: OffscreenCanvas | null; base: OffscreenCanvas } | null = null; source: Pt | null = null; path: Pt[] = []; /** the lasso is being clicked point by point */ open = false; /** selected, with nothing painted or changed since */ fresh = false;
  constructor(img: OffscreenCanvas) { this.img = img; }
  get w() { return this.img.width; } get h() { return this.img.height; }
  shot(): Shot { return { img: copyOf(this.img), sel: this.sel, flow: this.flow ? { ...this.flow, dx: this.flow.dx.slice(), dy: this.flow.dy.slice() } : undefined, from: this.from ?? undefined }; }
  mark(s: Shot = this.shot()) { this.fresh = false; this.past.push(s); if (this.past.length > 24) this.past.shift(); this.future = []; }
  step(a: Shot[], b: Shot[]) { const s = a.pop(); if (!s) return; b.push(this.shot()); this.img = copyOf(s.img); this.mesh = null; this.path = []; this.open = false; this.src = this.out = null; this.flow = s.flow ?? null; this.from = s.from ?? null; this.select(s.sel); }
  select(m: Mask | null) {
    this.sel = m && bounds(m, this.w) ? m : null; this.selArt = this.sel && maskCanvas(this.sel, this.w, this.h); this.edge = null; this.fresh = !!this.sel; if (!this.sel) return;
    const e: number[] = [], { w, h } = this, s = this.sel; for (let k = 0; k < s.length; k++) if (s[k] > 127) { const x = k % w; if (x === 0 || x === w - 1 || k < w || k >= w * (h - 1) || s[k - 1] < 128 || s[k + 1] < 128 || s[k - w] < 128 || s[k + w] < 128) e.push(k); } this.edge = Uint32Array.from(e);
  }
  /** Leaves liquify and warp, keeping what they did. */
  settle() { this.flow = null; this.from = null; this.src = this.out = null; this.mesh = null; this.base = this.ink = null; this.path = []; this.open = false; }
}

export function Retouch({ sel, first, onClose }: { sel: Sel | null; first: RetouchTool; onClose: () => void }) {
  const list = useMemo(() => choices(sel), [sel]), [which, setWhich] = useState<number>(() => (list[0].key.kind === 'drawing' && first !== 'brush' && first !== 'fur' && first !== 'shape' ? 1 : 0)), [subject, setSubject] = useState<Subject | null>(null);
  const [tool, setTool] = useState<RetouchTool>(first), [o, setO] = useState<Options>({ size: 60, hard: 0.6, opacity: 1, color: '#f4799a', lock: false, matchFur: true, strength: 0.6, liquify: 'push', local: 'blur', tolerance: 18, connected: true, how: 'new', grid: 3, shape: 'box', solid: true, line: 12 }), [tone, setTone] = useState<Tone>(NO_TONE), [low, setLow] = useState<Crunch>(LOW), [soft, setSoft] = useState(0), [, tick] = useState(0), [busy, setBusy] = useState(false), [help, setHelp] = useState(false);
  const note = useEditor((s) => s.note), doc = useRef<Doc | null>(null), wrap = useRef<HTMLDivElement>(null), view = useRef<HTMLCanvasElement>(null), root = useRef<HTMLDialogElement>(null), cam = useRef({ z: 1, x: 0, y: 0 }), dirty = useRef(true), hover = useRef<Pt | null>(null), act = useRef<{ last: Pt; start: Pt; shift: boolean; alt: boolean; pan?: { x: number; y: number }; grab?: number; before?: Shot } | null>(null), space = useRef(false), live = useRef({ tool, o }); live.current = { tool, o };
  const opt = <K extends keyof Options>(k: K, v: Options[K]) => setO((s) => ({ ...s, [k]: v })), redraw = useCallback((ui = false) => { dirty.current = true; if (ui) tick((n) => n + 1); }, []);

  const fit = useCallback(() => { const d = doc.current, e = wrap.current; if (!d || !e) return; const z = min((e.clientWidth - 60) / d.w, (e.clientHeight - 60) / d.h, 3); cam.current = { z, x: (e.clientWidth - d.w * z) / 2, y: (e.clientHeight - d.h * z) / 2 }; redraw(true); }, [redraw]);
  const openMesh = useCallback((n: number) => {
    const d = doc.current!, src = read(d.img); let rest: OffscreenCanvas | null = null, from = src; if (d.sel) { from = read(d.img); applyMask(from, d.sel); const r = read(d.img); applyMask(r, d.sel, true); rest = new OffscreenCanvas(d.w, d.h); write(rest, r); }
    const b = bounds(d.sel ?? alphaMask(src), d.w) ?? [0, 0, d.w, d.h], area: Rect = [b[0], b[1], b[2], b[3]];
    d.mesh = { n, area, src: from, rest, base: copyOf(d.img), pts: Array.from({ length: (n + 1) ** 2 }, (_, k): Pt => [area[0] + ((k % (n + 1)) / n) * area[2], area[1] + (floor(k / (n + 1)) / n) * area[3]]) };
  }, []);
  const choose = useCallback((t: RetouchTool) => { const d = doc.current; d?.settle(); setTool(t); setTone(NO_TONE); setLow(LOW); if (d && t === 'warp') openMesh(live.current.o.grid); redraw(true); }, [openMesh, redraw]);

  useEffect(() => { root.current!.showModal(); root.current!.focus(); }, []); // not the first menu, which would swallow the tool keys
  useEffect(() => { let on = true; setSubject(null); doc.current = null; guard(load(list[which].key as SubjectKey, sel).then((s) => { if (!on) return; doc.current = new Doc(copyOf(s.canvas)); setSubject(s); fit(); if (live.current.tool === 'warp') { openMesh(live.current.o.grid); redraw(); } })); return () => { on = false; }; }, [which, list, sel, fit, openMesh, redraw]);

  // ---------- strokes ----------
  const stamp = useMemo(() => { const r = max(1, o.size / 2), c = new OffscreenCanvas(ceil(r * 2), ceil(r * 2)), x = ctxOf(c), g = x.createRadialGradient(r, r, 0, r, r, r), col = tool === 'eraser' || tool === 'clone' ? '#000000' : o.color; g.addColorStop(0, col); g.addColorStop(min(0.96, o.hard), col); g.addColorStop(1, col + '00'); x.fillStyle = g; x.fillRect(0, 0, r * 2, r * 2); return c; }, [o.size, o.hard, o.color, tool]);
  /** base + this stroke's ink, respecting the selection */
  const lay = (d: Doc, erase = false) => {
    const x = ctxOf(d.img); let ink = d.ink!; if (d.selArt) { ink = copyOf(ink); const i = ctxOf(ink); i.globalCompositeOperation = 'destination-in'; i.drawImage(d.selArt, 0, 0); }
    x.globalCompositeOperation = 'copy'; x.drawImage(d.base!, 0, 0); x.globalCompositeOperation = erase ? 'destination-out' : o.lock ? 'source-atop' : 'source-over'; x.globalAlpha = o.opacity; x.drawImage(ink, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  };
  const furAt = (d: Doc, x: number, y: number, ang: number) => {
    const c = ctxOf(d.ink!), r = o.size / 2, L = max(8, o.size * 0.42), b = d.src!;
    for (let i = 0; i < 5 + r * 0.35; i++) {
      const a = random() * 2 * PI, q = Math.sqrt(random()) * r, X = x + cos(a) * q, Y = y + sin(a) * q, k = (min(d.h - 1, max(0, round(Y))) * d.w + min(d.w - 1, max(0, round(X)))) * 4, m = 0.78 + random() * 0.42, own = o.matchFur && b.data[k + 3] > 60, rgb = own ? [b.data[k], b.data[k + 1], b.data[k + 2]] : [1, 3, 5].map((n) => parseInt(o.color.slice(n, n + 2), 16));
      if (o.matchFur && !own && b.data[k + 3] < 20 && random() < 0.75) continue; const t = ang + (random() - 0.5) * 0.7, l = L * (0.5 + random() * 0.8), w = 0.8 + random() * 0.8, ex = X + cos(t) * l, ey = Y + sin(t) * l, nx = -sin(t) * w, ny = cos(t) * w;
      c.fillStyle = `rgba(${rgb.map((v) => min(255, v * m) | 0)},.85)`; c.beginPath(); c.moveTo(X - nx, Y - ny); c.quadraticCurveTo((X + ex) / 2 - nx * 1.6, (Y + ey) / 2 - ny * 1.6, ex, ey); c.quadraticCurveTo((X + ex) / 2 + nx * 0.4, (Y + ey) / 2 + ny * 0.4, X + nx, Y + ny); c.fill();
    }
  };
  const liquid1 = (d: Doc, x: number, y: number, mx: number, my: number) => {
    if (!d.flow) { d.from = copyOf(d.img); d.flow = liquid(d.w, d.h); } if (!d.src || !d.out) { d.src = read(d.from!); d.out = read(d.img); }
    const back = act.current?.alt, mode = back && o.liquify === 'bloat' ? 'pinch' : back && o.liquify === 'pinch' ? 'bloat' : o.liquify, r = liquify(d.flow, mode, x, y, mx, my, o.size / 2, mode === 'push' ? 0.35 + o.strength * 0.65 : o.strength, d.sel); applyLiquid(d.src, d.flow, d.out, r); write(d.img, d.out, r);
  };
  const strokeTo = (d: Doc, a: Pt, b: Pt) => {
    const r = o.size / 2, ang = atan2(b[1] - a[1], b[0] - a[0]); let last = a;
    if (tool === 'brush' || tool === 'eraser' || tool === 'clone') {
      const c = ctxOf(d.ink!); spaced(...a, ...b, max(1, o.size * 0.09), (x, y) => { if (tool !== 'clone') { c.drawImage(stamp, x - r, y - r); return; } const s = d.source!, st = act.current!.start, t = new OffscreenCanvas(stamp.width, stamp.height), q = ctxOf(t); q.drawImage(stamp, 0, 0); q.globalCompositeOperation = 'source-in'; q.drawImage(d.base!, -(x - r + s[0] - st[0]), -(y - r + s[1] - st[1])); c.drawImage(t, x - r, y - r); });
      lay(d, tool === 'eraser');
    } else if (tool === 'fur') { spaced(...a, ...b, max(3, o.size * 0.16), (x, y) => furAt(d, x, y, ang)); lay(d); }
    else if (tool === 'smudge' || tool === 'local') spaced(...a, ...b, max(1.5, o.size * (tool === 'smudge' ? 0.06 : 0.14)), (x, y) => { localDab(d.out!, tool === 'smudge' ? 'smudge' : o.local, x, y, x - last[0], y - last[1], r, tool === 'smudge' ? 0.5 + o.strength * 0.5 : o.strength, d.sel); write(d.img, d.out!, [floor(x - r), floor(y - r), ceil(r * 2) + 2, ceil(r * 2) + 2]); last = [x, y]; });
    else if (tool === 'liquify' && o.liquify === 'push') spaced(...a, ...b, max(2, o.size * 0.08), (x, y) => { liquid1(d, x, y, x - last[0], y - last[1]); last = [x, y]; });
  };
  const picked = (d: Doc, a: Pt, b: Pt, shape: 'rect' | 'ellipse' | 'path'): Mask => { const c = new OffscreenCanvas(d.w, d.h), x = ctxOf(c); x.beginPath(); if (shape === 'path') d.path.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p))); else if (shape === 'rect') x.rect(min(a[0], b[0]), min(a[1], b[1]), abs(b[0] - a[0]), abs(b[1] - a[1])); else x.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, abs(b[0] - a[0]) / 2, abs(b[1] - a[1]) / 2, 0, 0, 7); x.fill(); return alphaMask(read(c)); };
  const how = (): Combine => (act.current?.shift ? 'add' : act.current?.alt ? 'subtract' : o.how);

  const pt = (e: { clientX: number; clientY: number }): Pt => { const r = wrap.current!.getBoundingClientRect(), c = cam.current; return [(e.clientX - r.left - c.x) / c.z, (e.clientY - r.top - c.y) / c.z]; };
  function down(e: React.PointerEvent) {
    const d = doc.current; if (!d || e.button === 2) return; const p = pt(e); wrap.current!.setPointerCapture(e.pointerId); act.current = { last: p, start: p, shift: e.shiftKey, alt: e.altKey };
    if (e.button === 1 || space.current) { act.current.pan = { x: e.clientX - cam.current.x, y: e.clientY - cam.current.y }; return; }
    const a = act.current;
    if (tool === 'picker') { const q = ctxOf(d.img).getImageData(floor(p[0]), floor(p[1]), 1, 1).data; if (q[3] > 8) opt('color', '#' + [...q.subarray(0, 3)].map((v) => v.toString(16).padStart(2, '0')).join('')); act.current = null; return; }
    if (tool === 'wand') { d.mark(); d.select(combine(d.sel, wand(read(d.img), p[0], p[1], o.tolerance, o.connected), how())); act.current = null; redraw(true); return; }
    if (tool === 'fill') { d.mark(); d.base = copyOf(d.img); const m = wand(read(d.img), p[0], p[1], o.tolerance, o.connected); d.ink = maskCanvas(grow(m, d.w, d.h, 1), d.w, d.h); const x = ctxOf(d.ink); x.globalCompositeOperation = 'source-in'; x.fillStyle = o.color; x.fillRect(0, 0, d.w, d.h); lay(d); d.base = d.ink = null; act.current = null; redraw(true); return; }
    if (tool === 'clone' && (e.altKey || !d.source)) { d.source = p; act.current = null; if (!e.altKey) say('Copying from here. Now paint somewhere else.'); redraw(true); return; }
    if (tool === 'warp') { const m = d.mesh; if (!m) return; const g = m.pts.reduce((b, q, i) => (hypot(q[0] - p[0], q[1] - p[1]) < hypot(m.pts[b][0] - p[0], m.pts[b][1] - p[1]) ? i : b), 0); a.grab = g; a.before = d.shot(); return; }
    if (['rect', 'ellipse', 'lasso'].includes(tool)) { if (d.open) d.path.push(p); else d.path = [p]; return; }
    if (tool === 'adjust' || tool === 'lowres') { act.current = null; return; }
    a.before = d.shot(); d.base = copyOf(d.img); d.ink = new OffscreenCanvas(d.w, d.h); if (tool === 'fur') d.src = read(d.img); if (tool === 'smudge' || tool === 'local') d.out = read(d.img);
    if (brushy(tool)) { strokeTo(d, p, [p[0] + 0.01, p[1]]); redraw(); }
  }
  function moveOn(e: React.PointerEvent) {
    const d = doc.current, a = act.current, p = pt(e); hover.current = p; dirty.current = true; if (!d || !a) return;
    if (a.pan) { cam.current = { ...cam.current, x: e.clientX - a.pan.x, y: e.clientY - a.pan.y }; return; }
    if (a.grab !== undefined && d.mesh) { d.mesh.pts[a.grab] = [d.mesh.pts[a.grab][0] + p[0] - a.last[0], d.mesh.pts[a.grab][1] + p[1] - a.last[1]]; a.last = p; bend(d); return; }
    if (tool === 'lasso') d.path.push(p);
    else if (tool === 'move') { const dx = round(p[0] - a.start[0]), dy = round(p[1] - a.start[1]), x = ctxOf(d.img); x.globalCompositeOperation = 'copy'; if (d.selArt) { const up = copyOf(d.base!), u = ctxOf(up); u.globalCompositeOperation = 'destination-in'; u.drawImage(d.selArt, 0, 0); x.drawImage(d.base!, 0, 0); x.globalCompositeOperation = 'destination-out'; x.drawImage(d.selArt, 0, 0); x.globalCompositeOperation = 'source-over'; x.drawImage(up, dx, dy); } else { x.drawImage(d.base!, dx, dy); x.globalCompositeOperation = 'source-over'; } }
    else if (tool === 'gradient') { const i = ctxOf(d.ink!); i.clearRect(0, 0, d.w, d.h); const g = i.createLinearGradient(...a.start, ...p); g.addColorStop(0, o.color); g.addColorStop(1, o.color + '00'); i.fillStyle = g; i.fillRect(0, 0, d.w, d.h); lay(d); }
    else if (tool === 'shape') { const i = ctxOf(d.ink!), [x, y] = a.start; i.clearRect(0, 0, d.w, d.h); i.strokeStyle = i.fillStyle = o.color; i.lineWidth = o.line; i.lineCap = i.lineJoin = 'round'; i.beginPath(); if (o.shape === 'line') { i.moveTo(x, y); i.lineTo(...p); } else if (o.shape === 'box') i.rect(min(x, p[0]), min(y, p[1]), abs(p[0] - x), abs(p[1] - y)); else i.ellipse((x + p[0]) / 2, (y + p[1]) / 2, abs(p[0] - x) / 2, abs(p[1] - y) / 2, 0, 0, 7); if (o.solid && o.shape !== 'line') i.fill(); else i.stroke(); lay(d); }
    else if (brushy(tool)) { if (hypot(p[0] - a.last[0], p[1] - a.last[1]) < 0.5) return; strokeTo(d, a.last, p); }
    a.last = p;
  }
  function up() {
    const d = doc.current, a = act.current; act.current = null; if (!d || !a || a.pan) return;
    if (tool === 'lasso') {
      const [f, l] = [d.path[0], d.path.at(-1)!], near = hypot(l[0] - f[0], l[1] - f[1]) * cam.current.z < 12, still = !d.path.some((p) => hypot(p[0] - a.start[0], p[1] - a.start[1]) * cam.current.z >= 4);
      if (d.open ? !(near && d.path.length > 3) : still) { d.open = true; redraw(true); return; } loop(a); return;
    }
    if (['rect', 'ellipse'].includes(tool)) { const small = hypot(a.last[0] - a.start[0], a.last[1] - a.start[1]) < 3 && d.path.length < 4; if (small && !d.sel) return; d.mark(); act.current = a; d.select(small ? null : combine(d.sel, picked(d, a.start, a.last, tool as 'rect'), how())); act.current = null; d.path = []; }
    else if (a.before) { d.mark(a.before); if (tool === 'move' && d.sel) { const dx = round(a.last[0] - a.start[0]), dy = round(a.last[1] - a.start[1]), m = new Uint8Array(d.sel.length); for (let k = 0; k < m.length; k++) if (d.sel[k]) { const x = (k % d.w) + dx, y = floor(k / d.w) + dy; if (x >= 0 && y >= 0 && x < d.w && y < d.h) m[y * d.w + x] = d.sel[k]; } d.select(m); d.fresh = false; } }
    d.base = d.ink = null; if (tool !== 'liquify') { d.src = d.out = null; } redraw(true);
  }
  /** Closes the lasso and selects what is inside it. */
  const loop = (a: typeof act.current = null) => { const d = doc.current; if (!d) return; if (d.path.length > 2) { d.mark(); act.current = a; d.select(combine(d.sel, picked(d, d.path[0], d.path[0], 'path'), how())); act.current = null; } d.path = []; d.open = false; redraw(true); };
  const bend = (d: Doc) => { const m = d.mesh!, out = blank(d.w, d.h); warp(m.src, m.pts, m.n, m.area, out); write(d.img, out); if (m.rest) { const x = ctxOf(d.img); x.globalCompositeOperation = 'destination-over'; x.drawImage(m.rest, 0, 0); x.globalCompositeOperation = 'source-over'; } };
  const preset = (f: (u: number, v: number) => Pt) => { const d = doc.current; if (!d) return; d.mark(); if (!d.mesh || d.mesh.n < 4) { d.mesh = null; opt('grid', 5); openMesh(5); } const m = d.mesh!; m.pts = m.pts.map((_, k) => { const u = (k % (m.n + 1)) / m.n, v = floor(k / (m.n + 1)) / m.n, [x, y] = f(u, v); return [m.area[0] + (u + x) * m.area[2], m.area[1] + (v + y) * m.area[3]]; }); bend(d); redraw(true); };
  /** Sliders that recolour the whole picture or selection, always from the untouched version. */
  const look = (f: (src: Pixels, out: Pixels, d: Doc) => void) => { const d = doc.current; if (!d) return; if (!d.base) { d.mark(); d.base = copyOf(d.img); d.src = read(d.img); } const out = blank(d.w, d.h); f(d.src!, out, d); write(d.img, out); redraw(); };
  const setToneTo = (k: keyof Tone, v: number) => { const t = { ...tone, [k]: v }; setTone(t); look((src, out, d) => adjust(src, out, t, d.sel)); };
  const setLowTo = (patch: Partial<Crunch>) => {
    const c = { ...low, ...patch }; setLow(c); look((src, out, d) => {
      const s = new OffscreenCanvas(d.w, d.h); write(s, { ...src, data: src.data.slice() }); const w = max(6, round(d.w * c.detail ** 1.7)), h = max(6, round((w * d.h) / d.w)), t = new OffscreenCanvas(w, h), x = ctxOf(t); x.imageSmoothingQuality = 'high'; x.drawImage(s, 0, 0, w, h); const q = x.getImageData(0, 0, w, h); crunch(q, c); x.putImageData(q, 0, 0);
      const r = new OffscreenCanvas(d.w, d.h), y = ctxOf(r); y.imageSmoothingEnabled = c.smooth; y.drawImage(t, 0, 0, d.w, d.h); const big = read(r); for (let k = 0; k < out.data.length; k++) { const e = d.sel ? d.sel[k >> 2] / 255 : 1; out.data[k] = src.data[k] + (big.data[k] - src.data[k]) * e; }
    });
  };

  // hold still to keep bulging, pinching, twirling or restoring; and paint the view
  useEffect(() => {
    let raf = 0, ants = 0; const loop = (now: number) => {
      raf = requestAnimationFrame(loop); const d = doc.current, { tool: t, o: q } = live.current; if (!d) return;
      if (act.current && !act.current.pan && t === 'liquify' && q.liquify !== 'push' && hover.current) { liquidRef.current(d, ...hover.current, 0, 0); dirty.current = true; }
      if (d.edge && now - ants > 120) { ants = now; dirty.current = true; } if (dirty.current) { dirty.current = false; paintRef.current(d, now); }
    };
    raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf);
  }, []);
  const liquidRef = useRef(liquid1); liquidRef.current = liquid1;
  const paint = (d: Doc, now: number) => {
    const c = view.current!, dpr = min(devicePixelRatio || 1, 2), W = wrap.current!.clientWidth, H = wrap.current!.clientHeight, { z, x: cx, y: cy } = cam.current; if (c.width !== round(W * dpr) || c.height !== round(H * dpr)) { c.width = round(W * dpr); c.height = round(H * dpr); }
    const x = ctxOf(c); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H); x.save(); x.beginPath(); x.rect(cx, cy, d.w * z, d.h * z); x.clip(); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
    if (subject?.under) { x.globalAlpha = 0.55; x.drawImage(subject.under, cx, cy, d.w * z, d.h * z); x.globalAlpha = 1; } else { x.fillStyle = '#e9e7f1'; const s = 11, i0 = floor(max(0, -cx) / s), j0 = floor(max(0, -cy) / s); for (let j = j0; cy + j * s < min(H, cy + d.h * z); j++) for (let i = i0 + ((i0 + j) % 2); cx + i * s < min(W, cx + d.w * z); i += 2) x.fillRect(cx + i * s, cy + j * s, s, s); }
    x.imageSmoothingEnabled = z < 3; x.drawImage(d.img, cx, cy, d.w * z, d.h * z);
    if (d.edge) { const s = max(1, z), f = floor(now / 120); for (const k of d.edge) { const X = k % d.w, Y = floor(k / d.w); x.fillStyle = (X + Y + f) % 8 < 4 ? '#17131f' : '#fff'; x.fillRect(cx + X * z, cy + Y * z, s, s); } }
    x.restore(); const { tool: t, o: q } = live.current, S = (p: Pt): Pt => [cx + p[0] * z, cy + p[1] * z], a = act.current;
    const both = (draw: () => void) => { x.lineWidth = 3; x.strokeStyle = 'rgba(23,19,31,.75)'; draw(); x.lineWidth = 1.4; x.strokeStyle = '#fff'; draw(); };
    if (a && !a.pan && (t === 'rect' || t === 'ellipse')) { const [p, r] = [S(a.start), S(a.last)]; both(() => { x.beginPath(); if (t === 'rect') x.rect(p[0], p[1], r[0] - p[0], r[1] - p[1]); else x.ellipse((p[0] + r[0]) / 2, (p[1] + r[1]) / 2, abs(r[0] - p[0]) / 2, abs(r[1] - p[1]) / 2, 0, 0, 7); x.stroke(); }); }
    if (t === 'lasso' && (d.open || (a && d.path.length > 1))) { both(() => { x.beginPath(); d.path.forEach((p, i) => (i ? x.lineTo(...S(p)) : x.moveTo(...S(p)))); if (d.open && hover.current) x.lineTo(...S(hover.current)); x.stroke(); }); if (d.open) { x.beginPath(); x.arc(...S(d.path[0]), 6.5, 0, 7); x.fillStyle = '#f4799a'; x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 2; x.stroke(); } }
    if (t === 'warp' && d.mesh) { const { pts, n } = d.mesh; both(() => { x.beginPath(); for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const p = S(pts[j * (n + 1) + i]); if (i < n) { x.moveTo(...p); x.lineTo(...S(pts[j * (n + 1) + i + 1])); } if (j < n) { x.moveTo(...p); x.lineTo(...S(pts[(j + 1) * (n + 1) + i])); } } x.stroke(); }); for (const p of pts) { x.beginPath(); x.arc(...S(p), 6.5, 0, 7); x.fillStyle = '#f4799a'; x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 2; x.stroke(); } }
    if (t === 'clone' && d.source) both(() => { const p = S(d.source!); x.beginPath(); x.moveTo(p[0] - 9, p[1]); x.lineTo(p[0] + 9, p[1]); x.moveTo(p[0], p[1] - 9); x.lineTo(p[0], p[1] + 9); x.stroke(); });
    if (brushy(t) && hover.current) both(() => { x.beginPath(); x.arc(...S(hover.current!), max(2, (q.size / 2) * z), 0, 7); x.stroke(); });
  };
  const paintRef = useRef(paint); paintRef.current = paint;

  useEffect(() => {
    const e = wrap.current!, wheel = (w: WheelEvent) => { w.preventDefault(); const r = e.getBoundingClientRect(), mx = w.clientX - r.left, my = w.clientY - r.top, c = cam.current; if (w.ctrlKey || w.metaKey) { const z = min(16, max(0.05, c.z * Math.exp(-w.deltaY * 0.008))), k = z / c.z; cam.current = { z, x: mx - (mx - c.x) * k, y: my - (my - c.y) * k }; } else cam.current = { ...c, x: c.x - w.deltaX, y: c.y - w.deltaY }; dirty.current = true; };
    e.addEventListener('wheel', wheel, { passive: false }); const ro = new ResizeObserver(() => fit()); ro.observe(e); return () => { e.removeEventListener('wheel', wheel); ro.disconnect(); };
  }, [fit]);

  const undo = () => { const d = doc.current; if (d) { d.step(d.past, d.future); d.base = null; setTone(NO_TONE); setLow(LOW); if (tool === 'warp') openMesh(o.grid); redraw(true); } }, redo = () => { const d = doc.current; if (d) { d.step(d.future, d.past); d.base = null; if (tool === 'warp') openMesh(o.grid); redraw(true); } };
  const zoom = (k: number) => { const e = wrap.current!, c = cam.current, z = min(16, max(0.05, c.z * k)), q = z / c.z, mx = e.clientWidth / 2, my = e.clientHeight / 2; cam.current = { z, x: mx - (mx - c.x) * q, y: my - (my - c.y) * q }; dirty.current = true; };
  /** Changes the selection itself. */
  const act1 = (f: (d: Doc) => Mask | null) => { const d = doc.current; if (!d) return; d.mark(); d.select(f(d)); if (tool === 'warp') openMesh(o.grid); redraw(true); };
  const cut = (what: 'keep' | 'erase' | 'lift' | 'copy') => {
    const d = doc.current; if (!d?.sel || !subject) return; const m = feather(d.sel, d.w, d.h, soft), piece = read(d.img); applyMask(piece, m);
    if (what === 'lift' || what === 'copy') { const b = bounds(alphaMask(piece), d.w); if (!b) return say('Nothing is selected there', true); const all = new OffscreenCanvas(d.w, d.h), c = new OffscreenCanvas(b[2], b[3]); write(all, piece); ctxOf(c).drawImage(all, -b[0], -b[1]); const w = subject.place(b[0] + b[2] / 2, b[1] + b[3] / 2); guard(add(c, 'Cut-out', w.x, w.y, w.k, { rot: w.rot }).then(() => say('Added the cut-out as its own layer'))); if (what === 'copy') { d.select(null); redraw(true); return; } }
    d.mark(); d.settle(); if (what === 'keep') write(d.img, piece); else { const rest = read(d.img); applyMask(rest, m, true); write(d.img, rest); } d.select(null); redraw(true);
  };
  async function save() {
    const d = doc.current; if (!d || !subject || busy) return; if (d.open) loop(); const cutting = pending(d); if (cutting) cut('keep'); setBusy(true);
    try { const b = bounds(alphaMask(read(d.img)), d.w); if (!b) throw new Error('The picture is empty, so there is nothing to save.'); const c = new OffscreenCanvas(b[2], b[3]); ctxOf(c).drawImage(d.img, -b[0], -b[1]); await subject.save(c, subject.px - b[0], subject.py - b[1]); say(cutting ? 'Saved the cut-out' : `Saved ${subject.name.toLowerCase()}`); onClose(); } catch (e) { say(e instanceof Error ? e.message : 'That didn’t save', true); setBusy(false); }
  }
  /** Something is selected with a cut-out tool and nothing has been done with it, so saving means cutting it out. */
  const pending = (d: Doc | null) => !!d && (d.fresh || d.open) && ['rect', 'ellipse', 'lasso', 'wand'].includes(tool);
  const rub = () => { const d = doc.current; if (d?.open) { d.path.pop(); d.open = d.path.length > 0; redraw(true); } else cut('erase'); };
  const keys: Group[] = [
    ['Tools', (Object.keys(TOOLS) as RetouchTool[]).map((t) => [TOOLS[t][3], TOOLS[t][0], () => choose(t)])],
    ['Selecting', [['Enter', 'Close the shape, then cut it out', () => { if (doc.current?.open) loop(); else cut('keep'); }], ['Delete Backspace', 'Erase the selection, or take back a point', rub], ['Mod+A', 'Select all', () => act1((d) => new Uint8Array(d.w * d.h).fill(255))], ['Mod+D', 'Deselect', () => act1(() => null)], ['Mod+Shift+I', 'Swap selected and unselected', () => { if (doc.current?.sel) act1((d) => invert(d.sel!)); }], ['', 'Add to the selection', undefined, 'Hold Shift'], ['', 'Take away from the selection', undefined, 'Hold Option (Alt)']]],
    ['Brush and view', [[']', 'Bigger brush', () => opt('size', min(600, ceil(o.size * 1.2)))], ['[', 'Smaller brush', () => opt('size', max(2, floor(o.size / 1.2)))], ['+ =', 'Zoom in', () => zoom(1.25)], ['-', 'Zoom out', () => zoom(1 / 1.25)], ['0', 'Fit to window', fit], ['', 'Move around', undefined, 'Hold Space and drag']]],
    ['Finishing', [['Mod+Z', 'Undo', undo], ['Mod+Shift+Z Mod+Y', 'Redo', redo], ['Mod+Enter Mod+S', 'Save to meme', () => void save()], ['Escape', 'Deselect, then close', () => { if (doc.current?.sel && !doc.current.open) act1(() => null); else leave(); }], ['?', 'This list', () => setHelp(true)]]],
  ];
  const table = useRef(keys); table.current = keys;
  useEffect(() => { // on the window, because clicking the picture leaves nothing in this dialog focused
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('dialog.dialog[open]')) return; if (e.code === 'Space' && !(e.target as HTMLElement).closest('button,input,select,textarea')) { space.current = e.type === 'keydown'; e.preventDefault(); return; }
      if (e.type === 'keydown') press(e, table.current);
    };
    addEventListener('keydown', key); addEventListener('keyup', key); return () => { removeEventListener('keydown', key); removeEventListener('keyup', key); };
  }, []);
  const leave = () => { if (doc.current?.open) { doc.current.path = []; doc.current.open = false; redraw(true); return; } if (!doc.current?.past.length || confirm('Close without saving your retouching?')) onClose(); };
  const d = doc.current, has = !!d?.sel, picks = ['rect', 'ellipse', 'lasso', 'wand', 'move'].includes(tool), T = TOOLS[tool], tn = (k: keyof Tone, label: string, r = 100) => <Slider key={k} label={label} value={tone[k]} min={-r} max={r} step={1} neutral={0} show={k === 'hue' ? degrees : pixels} onChange={(v) => setToneTo(k, v)} />, lw = (k: 'jpeg' | 'fry' | 'noise' | 'colors', label: string) => <Slider key={k} label={label} value={low[k]} min={0} max={1} neutral={0} onChange={(v) => setLowTo({ [k]: v })} />;

  return (
    <dialog ref={root} tabIndex={-1} className="studio" aria-label="Retouch" onCancel={(e) => { e.preventDefault(); if (e.target === root.current) leave(); }}>
      <header className="studio-top"><h2>Retouch</h2>
        <label className="field inline"><span>Editing</span><select value={which} onChange={(e) => { if (!doc.current?.past.length || confirm('Switch without saving your changes to this one?')) setWhich(+e.target.value); }}>{list.map((c, i) => <option key={i} value={i}>{c.name}</option>)}</select></label>
        {subject?.tip && <p>{subject.tip}</p>}<span className="gap" />
        <IconButton icon="undo" label="Undo" keys="Mod+Z" disabled={!d?.past.length} onClick={undo} /><IconButton icon="redo" label="Redo" keys="Mod+Shift+Z" disabled={!d?.future.length} onClick={redo} /><IconButton icon="fit" label="Fit to window" keys="0" onClick={fit} /><IconButton icon="keyboard" label="Keyboard shortcuts" keys="?" onClick={() => setHelp(true)} />
        <button type="button" onClick={leave}>Cancel</button><button type="button" className="primary" disabled={!subject || busy} title={withKey('Save', 'Mod+Enter')} onClick={() => void save()}>{busy ? 'Saving' : pending(d) ? 'Save cut-out' : 'Save to meme'}</button></header>
      <nav className="studio-tools" aria-label="Tools">{GROUPS.map(([name, ts]) => <div key={name} role="group" aria-label={name}><h3>{name}</h3>{ts.map((t) => <button key={t} type="button" aria-pressed={t === tool} onClick={() => choose(t)}><Icon name={TOOLS[t][1]} />{TOOLS[t][0]}<kbd>{show(TOOLS[t][3])}</kbd></button>)}</div>)}</nav>
      <div ref={wrap} className={`studio-view${brushy(tool) ? ' brushy' : ''}`} onPointerDown={down} onPointerMove={moveOn} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => { hover.current = null; dirty.current = true; }}><canvas ref={view} />{!subject && <p className="empty">Opening the picture</p>}
        {picks && (has || d?.open) && <div className="cut-bar" onPointerDown={(e) => e.stopPropagation()}>{d?.open ? <button type="button" className="primary" onClick={() => loop()}>Close the shape</button> : <><button type="button" className="primary" onClick={() => cut('keep')}>Cut out</button><button type="button" onClick={() => cut('erase')}>Erase</button><button type="button" onClick={() => cut('lift')}>Move to its own layer</button><button type="button" onClick={() => act1(() => null)}>Deselect</button></>}</div>}</div>
      <aside className="studio-options">
        <section className="section"><header><h3>{T[0]}</h3></header><p className="note">{T[2]}</p>
          {brushy(tool) && <Slider label="Brush size" value={o.size} min={2} max={tool === 'liquify' ? 600 : 400} step={1} show={pixels} onChange={(v) => opt('size', v)} />}
          {['brush', 'eraser', 'clone'].includes(tool) && <Slider label="Hardness" value={o.hard} min={0} max={1} onChange={(v) => opt('hard', v)} />}
          {['brush', 'eraser', 'clone', 'fur', 'fill', 'gradient', 'shape'].includes(tool) && <Slider label="Opacity" value={o.opacity} min={0.02} max={1} onChange={(v) => opt('opacity', v)} />}
          {tool === 'fur' && <Toggle label="Match the coat underneath" on={o.matchFur} onChange={(v) => opt('matchFur', v)} />}
          {['brush', 'fill', 'gradient', 'shape', 'picker'].includes(tool) || (tool === 'fur' && !o.matchFur) ? <Color label="Colour" value={o.color} onChange={(v) => opt('color', v)} /> : null}
          {['brush', 'fur', 'clone', 'gradient', 'shape'].includes(tool) && <Toggle label="Stay inside the picture" on={o.lock} onChange={(v) => opt('lock', v)} />}
          {tool === 'shape' && <><Choice label="Kind" value={o.shape} options={[['box', 'Box'], ['oval', 'Oval'], ['line', 'Line']]} onChange={(v) => opt('shape', v)} /><Toggle label="Filled" on={o.solid} onChange={(v) => opt('solid', v)} /><Slider label="Line width" value={o.line} min={1} max={80} step={1} show={pixels} onChange={(v) => opt('line', v)} /></>}
          {tool === 'local' && <Choice label="Effect" value={o.local} options={[['blur', 'Blur'], ['sharpen', 'Sharpen'], ['lighten', 'Lighten'], ['darken', 'Darken']]} onChange={(v) => opt('local', v)} />}
          {tool === 'liquify' && <Choice label="Mode" value={o.liquify} options={[['push', 'Push'], ['bloat', 'Bulge'], ['pinch', 'Pinch'], ['twirl', 'Twirl'], ['restore', 'Restore']]} onChange={(v) => opt('liquify', v)} />}
          {['liquify', 'smudge', 'local'].includes(tool) && <Slider label="Strength" value={o.strength} min={0.05} max={1} onChange={(v) => opt('strength', v)} />}
          {tool === 'warp' && <><Choice label="Points" value={o.grid} options={[[1, 'Corners'], [2, '3 × 3'], [3, '4 × 4'], [5, '6 × 6']]} onChange={(v) => { opt('grid', v); doc.current?.settle(); openMesh(v); redraw(true); }} />
            <div className="presets">{([['Bulge', (u, v) => { const x = u - 0.5, y = v - 0.5, f = max(0, 0.5 - hypot(x, y)); return [x * f * 1.5, y * f * 1.5]; }], ['Squeeze', (u, v) => [-(u - 0.5) * 0.7 * sin(v * PI), 0]], ['Fat bottom', (u, v) => [(u - 0.5) * 0.55 * v * v, 0]], ['Big top', (u, v) => [(u - 0.5) * 0.55 * (1 - v) ** 2, 0]], ['Wave', (_u, v) => [sin(v * 2 * PI) * 0.09, 0]], ['Arch', (u) => [0, (2 * u - 1) ** 2 * 0.2 - 0.08]]] as [string, (u: number, v: number) => Pt][]).map(([n, f]) => <button key={n} type="button" onClick={() => preset(f)}>{n}</button>)}</div>
            <button type="button" onClick={() => { const q = doc.current; if (!q?.mesh) return; q.mark(); q.img = copyOf(q.mesh.base); openMesh(o.grid); redraw(true); }}>Reset the grid</button></>}
          {(tool === 'wand' || tool === 'fill') && <><Slider label="Tolerance" value={o.tolerance} min={0} max={100} step={1} show={pixels} onChange={(v) => opt('tolerance', v)} /><Toggle label="Connected areas only" on={o.connected} onChange={(v) => opt('connected', v)} /></>}
          {picks && tool !== 'move' && <Choice label="Each selection" value={o.how} options={[['new', 'Replaces'], ['add', 'Adds'], ['subtract', 'Subtracts']]} onChange={(v) => opt('how', v)} />}
          {tool === 'adjust' && <>{tn('brightness', 'Brightness')}{tn('contrast', 'Contrast')}{tn('saturation', 'Saturation')}{tn('warmth', 'Warmth')}{tn('hue', 'Hue', 180)}</>}
          {tool === 'lowres' && <><Slider label="Detail" value={low.detail} min={0.08} max={1} onChange={(v) => setLowTo({ detail: v })} />{lw('jpeg', 'JPEG crunch')}{lw('fry', 'Deep fry')}{lw('noise', 'Grain')}{lw('colors', 'Fewer colours')}<Choice label="Blow it up" value={low.smooth ? 'blurry' : 'blocky'} options={[['blurry', 'Blurry'], ['blocky', 'Blocky']]} onChange={(v) => setLowTo({ smooth: v === 'blurry' })} /></>}
        </section>
        <section className="section"><header><h3>Selection</h3></header>
          <div className="row wrap"><button type="button" onClick={() => act1((q) => invert(backdrop(read(q.img), o.tolerance)))} title="Selects everything except a plain background">Select subject</button><button type="button" onClick={() => act1((q) => new Uint8Array(q.w * q.h).fill(255))}>All</button><button type="button" disabled={!has} onClick={() => act1((q) => invert(q.sel!))}>Invert</button><button type="button" disabled={!has} onClick={() => act1((q) => grow(q.sel!, q.w, q.h, 3))}>Grow</button><button type="button" disabled={!has} onClick={() => act1((q) => grow(q.sel!, q.w, q.h, -3))}>Shrink</button><button type="button" disabled={!has} onClick={() => act1(() => null)}>Deselect</button></div>
          <Slider label="Soft edge" value={soft} min={0} max={40} step={1} neutral={0} show={pixels} onChange={setSoft} disabled={!has} />
          <div className="stack-buttons"><button type="button" disabled={!has} onClick={() => cut('keep')}>Cut out: keep only this</button><button type="button" disabled={!has} onClick={() => cut('erase')}>Erase this</button><button type="button" disabled={!has} onClick={() => cut('lift')}>Move this to its own layer</button><button type="button" disabled={!has} onClick={() => cut('copy')}>Copy this to its own layer</button></div>
          {!has && <p className="note">Nothing selected, so tools affect the whole picture.</p>}
        </section>
      </aside>
      {note && <p className={`toast${note.bad ? ' bad' : ''}`} role="status">{note.text}</p>}
      {help && <Shortcuts groups={keys} onClose={() => setHelp(false)} />}
    </dialog>
  );
}
