// Cuts the sprite sheets in src/assets/cats/<cat>/ into one PNG per body part and angle, plus parts.json with where each one joins.
// Run with `pnpm cut` after changing a sheet, or `pnpm cut ginger` for one cat. The sheets themselves are never modified.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
const { abs, atan2, floor, max, min, round } = Math, ROOT = new URL('../src/assets/cats/', import.meta.url);
const VIEWS = ['front', 'front-left', 'front-right', 'left', 'right', 'rear'] as const;
interface Img { w: number; h: number; d: Uint8Array }

// ---------- PNG, 8-bit RGBA only ----------
function readPng(file: URL): Img {
  const b = readFileSync(file), w = b.readUInt32BE(16), h = b.readUInt32BE(20); if (b[24] !== 8 || b[25] !== 6 || b[28]) throw new Error(`${file.pathname}: need an 8-bit RGBA PNG that isn't interlaced`);
  const parts: Buffer[] = []; for (let p = 8; p < b.length; ) { const n = b.readUInt32BE(p); if (b.toString('latin1', p + 4, p + 8) === 'IDAT') parts.push(b.subarray(p + 8, p + 8 + n)); p += n + 12; }
  const raw = inflateSync(Buffer.concat(parts)), s = w * 4, d = new Uint8Array(s * h);
  for (let y = 0; y < h; y++) { const f = raw[y * (s + 1)]; for (let x = 0; x < s; x++) { const k = y * s + x, a = x > 3 ? d[k - 4] : 0, u = y ? d[k - s] : 0, c = x > 3 && y ? d[k - s - 4] : 0, q = a + u - c, pa = abs(q - a), pb = abs(q - u), pc = abs(q - c); d[k] = raw[y * (s + 1) + 1 + x] + (f === 1 ? a : f === 2 ? u : f === 3 ? (a + u) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? u : c) : 0); } }
  return { w, h, d };
}
function writePng(file: URL, { w, h, d }: Img) {
  const s = w * 4, raw = Buffer.alloc((s + 1) * h); for (let y = 0; y < h; y++) { raw[y * (s + 1)] = y ? 2 : 0; for (let x = 0; x < s; x++) raw[y * (s + 1) + 1 + x] = d[y * s + x] - (y ? d[(y - 1) * s + x] : 0); }
  const chunk = (t: string, v: Buffer) => { const o = Buffer.alloc(v.length + 12); o.writeUInt32BE(v.length); o.write(t, 4, 'latin1'); v.copy(o, 8); o.writeUInt32BE(crc32(o.subarray(4, v.length + 8)), v.length + 8); return o; }, head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 6, 0, 0, 0], 8);
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
}

// ---------- finding pieces ----------
interface Blob { id: number; n: number; x0: number; y0: number; x1: number; y1: number; cx: number; cy: number; dark: number }
const SOLID = 110; // whiskers and soft fur edges are fainter than this, so they don't glue neighbours together
function blobs({ w, h, d }: Img, on: (k: number) => boolean) {
  const label = new Int32Array(w * h), out: Blob[] = [];
  for (let s = 0; s < w * h; s++) {
    if (label[s] || !on(s)) continue; const id = out.length + 1, stack = [s], b: Blob = { id, n: 0, x0: w, y0: h, x1: 0, y1: 0, cx: 0, cy: 0, dark: 0 }; label[s] = id;
    while (stack.length) { const k = stack.pop()!, x = k % w, y = floor(k / w); b.n++; b.cx += x; b.cy += y; b.x0 = min(b.x0, x); b.x1 = max(b.x1, x); b.y0 = min(b.y0, y); b.y1 = max(b.y1, y); if (d[k * 4] + d[k * 4 + 1] + d[k * 4 + 2] < 200) b.dark++; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + i, Y = y + j, q = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && !label[q] && on(q)) { label[q] = id; stack.push(q); } } }
    b.cx /= b.n; b.cy /= b.n; out.push(b);
  }
  return { label, list: out };
}
/** Pixels to the nearest edge, for pulling apart paws that touch. */
function depth(w: number, h: number, on: (k: number) => boolean) {
  const z = new Uint16Array(w * h); for (let k = 0; k < z.length; k++) if (on(k)) z[k] = min(k % w ? z[k - 1] : 0, k >= w ? z[k - w] : 0) + 1;
  for (let k = z.length - 1; k >= 0; k--) if (z[k]) z[k] = min(z[k], (k % w < w - 1 ? z[k + 1] : 0) + 1, (k < z.length - w ? z[k + w] : 0) + 1); return z;
}

// ---------- naming ----------
type Row = 'head' | 'ears' | 'face' | 'patch' | 'torso' | 'arms' | 'feet' | 'tail';
const rowOf = (sheet: string, cy: number): Row | null => (sheet === 'head-components' ? (cy < 310 ? 'head' : cy < 500 ? 'ears' : cy < 735 ? 'face' : 'patch') : cy < 270 ? null /* old one-piece heads, replaced by the modular ones */ : cy < 500 ? 'torso' : cy < 660 ? 'arms' : cy < 800 ? 'feet' : 'tail');
const PAIR: Partial<Record<Row, [string, string]>> = { ears: ['earL', 'earR'], arms: ['armL', 'armR'], feet: ['footL', 'footR'] };
/** L and R are the viewer's sides from the front, so in a side view one is the near one and the other the far one. */
function nameAll(row: Row, view: string, list: Blob[]): [Blob, string][] {
  const l = [...list].sort((a, b) => a.cx - b.cx);
  if (row === 'face') { const eyes = l.filter((b) => b.dark / b.n > 0.4), rest = l.filter((b) => !eyes.includes(b)).sort((a, b) => b.n - a.n); return [...eyes.map((b, i): [Blob, string] => [b, eyes.length > 1 ? (i ? 'eyeR' : 'eyeL') : view === 'left' ? 'eyeR' : 'eyeL']), ...rest.slice(0, 1).map((b): [Blob, string] => [b, 'mouth'])]; }
  const pair = PAIR[row]; if (!pair) return [[l.sort((a, b) => b.n - a.n)[0], row]];
  if (row === 'ears' && (view === 'left' || view === 'right')) { const near = l[0].n > l[1].n * 1.03 ? l[0] : l[1]; return l.map((b) => [b, (b === near) === (view === 'left') ? 'earR' : 'earL']); }
  return [[l[0], pair[0]], [l[1], pair[1]]];
}
/** Where a piece turns, and how far it must turn to hang (or stand) straight. */
function hinge(name: string, view: string, b: Blob, px: [number, number][]): { x: number; y: number; turn: number } {
  const w = b.x1 - b.x0, h = b.y1 - b.y0, mid = (b.x0 + b.x1) / 2;
  if (name.startsWith('arm')) {
    let xx = 0, yy = 0, xy = 0; for (const [x, y] of px) { xx += (x - b.cx) ** 2; yy += (y - b.cy) ** 2; xy += (x - b.cx) * (y - b.cy); }
    const a = atan2(2 * xy, yy - xx) / 2, dx = Math.sin(a), dy = Math.cos(a); let top = 0, wide = 0; for (const [x, y] of px) { top = min(top, (x - b.cx) * dx + (y - b.cy) * dy); wide = max(wide, abs((x - b.cx) * dy - (y - b.cy) * dx)); }
    return { x: b.cx + dx * (top + wide * 0.8), y: b.cy + dy * (top + wide * 0.8), turn: (a * 180) / Math.PI };
  }
  if (name.startsWith('foot')) return { x: mid, y: b.y0 + h * 0.22, turn: 0 };
  if (name === 'tail') { const sx = view === 'rear' ? 0 : view.endsWith('right') ? 1 : -1, far = max(...px.map(([x, y]) => x * sx * 0.75 + y)), end = px.filter(([x, y]) => x * sx * 0.75 + y > far - 34); return { x: end.reduce((s, p) => s + p[0], 0) / end.length, y: end.reduce((s, p) => s + p[1], 0) / end.length, turn: 0 }; }
  if (name.startsWith('ear')) { const low = px.filter(([, y]) => y > b.y0 + h * 0.62); return { x: low.reduce((s, p) => s + p[0], 0) / low.length, y: b.y0 + h * 0.74, turn: 0 }; }
  if (name === 'head') return { x: mid, y: b.y1 - h * 0.13, turn: 0 };
  return { x: name === 'mouth' ? b.cx : mid, y: name === 'mouth' ? b.cy : (b.y0 + b.y1) / 2, turn: 0 };
}

/** Lifts the nose out of a muzzle as its own picture and grows fur over the gap, so either can move without the other. */
function liftNose({ w, h, d }: Img, px: number, py: number, view: string): Img {
  const side = view === 'left' ? -1 : view === 'right' ? 1 : 0, mid = px + (side ? side * 21 : view === 'front-left' ? -12 : view === 'front-right' ? 14 : 0), n = w * h, light = (k: number) => d[k * 4] * 0.3 + d[k * 4 + 1] * 0.59 + d[k * 4 + 2] * 0.11, sat = (k: number) => max(d[k * 4], d[k * 4 + 1], d[k * 4 + 2]) - min(d[k * 4], d[k * 4 + 1], d[k * 4 + 2]);
  const near = (k: number) => abs((k % w) - mid) < (side ? 17 : 25) && floor(k / w) > py - 31 && floor(k / w) < py + 5 && d[k * 4 + 3] > 150, odd = (k: number) => 255 - light(k) + sat(k) * 0.55; // noses are darker and stronger in colour than the fur
  const vals: number[] = []; for (let k = 0; k < n; k++) if (near(k)) vals.push(odd(k)); vals.sort((a, b) => a - b);
  let cut = 0, best = -1; const sum = vals.reduce((a, v) => a + v, 0); let low = 0; vals.forEach((v, i) => { low += v; const a = i + 1, b = vals.length - a; if (!b) return; const gap = low / a - (sum - low) / b, score = a * b * gap * gap; if (score > best) { best = score; cut = v; } });
  const ring = (m: Uint8Array, r: number, grow: boolean) => { let a = m; for (let i = 0; i < r; i++) { const b = a.slice(); for (let k = 0; k < n; k++) if (!!a[k] !== grow) { const x = k % w; for (const q of [x ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) if (q >= 0 && q < n && !!a[q] === grow) { b[k] = grow ? 1 : 0; break; } } a = b; } return a; };
  let m: Uint8Array = Uint8Array.from({ length: n }, (_, k) => (near(k) && odd(k) > cut ? 1 : 0)); m = ring(ring(m, 2, false), 2, true); // drops whiskers and the line down to the lip
  const t = blobs({ w, h, d }, (k) => !!m[k]), it = t.list.sort((a, b) => b.n / (1 + abs(b.cx - mid) * 0.1) - a.n / (1 + abs(a.cx - mid) * 0.1))[0]; m = Uint8Array.from(t.label, (v) => (v === it.id ? 1 : 0)); m = ring(ring(ring(m, 3, true), 3, false), 1, true); // closes the nostrils and takes the dark rim
  const soft = Float32Array.from(m), nose: Img = { w, h, d: d.slice() }; for (let i = 0; i < 2; i++) { const a = soft.slice(); for (let k = w; k < n - w; k++) soft[k] = (a[k] * 2 + a[k - 1] + a[k + 1] + a[k - w] + a[k + w]) / 6; } for (let k = 0; k < n; k++) nose.d[k * 4 + 3] = round(d[k * 4 + 3] * soft[k]);
  const hole = ring(m, 3, true), c = Float32Array.from(d), src = d.slice(), wide = it.x1 - it.x0 + 8; // colour seeps in from the fur around it, then gets the grain of the cheek beside it
  for (let i = 0; i < 260; i++) for (let k = i % 2 ? 0 : n - 1; i % 2 ? k < n : k >= 0; k += i % 2 ? 1 : -1) if (hole[k]) for (let j = 0; j < 3; j++) { let v = 0, z = 0; for (const q of [k - 1, k + 1, k - w, k + w]) if (q >= 0 && q < n && d[q * 4 + 3] > 40) { v += c[q * 4 + j]; z++; } if (z) c[k * 4 + j] = v / z; }
  for (let k = 0; k < n; k++) if (hole[k]) { const x = k % w, y = floor(k / w), q = (min(h - 3, y + 11) * w) + max(2, min(w - 3, x + (side ? -side : x < mid ? -1 : 1) * round(wide * 0.62))); for (let j = 0; j < 3; j++) { let v = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) v += src[(q + b * w + a) * 4 + j]; d[k * 4 + j] = max(0, min(255, c[k * 4 + j] + (src[q * 4 + 3] > 200 ? (src[q * 4 + j] - v / 25) * 0.9 : 0))); } }
  return nose;
}

const only = process.argv.slice(2); let nextId = 1e5;
for (const cat of readdirSync(ROOT).filter((f) => !f.includes('.') && (!only.length || only.includes(f)))) {
  const index: Record<string, Record<string, { w: number; h: number; px: number; py: number; turn: number; sx: number; sy: number; box: number[] }>> = {}; for (const v of VIEWS) { rmSync(new URL(`${cat}/${v}/`, ROOT), { recursive: true, force: true }); mkdirSync(new URL(`${cat}/${v}/`, ROOT), { recursive: true }); index[v] = {}; }
  for (const sheet of ['head-components', 'body-sprites']) {
    const img = readPng(new URL(`${cat}/${sheet}.png`, ROOT)), { w, h, d } = img, A = (k: number) => d[k * 4 + 3];
    let { label, list } = blobs(img, (k) => A(k) > SOLID); const z = depth(w, h, (k) => A(k) > SOLID); const big = list.filter((b) => b.n > 300);
    for (const b of [...big]) { // two paws, or an eye and a muzzle, in one blob: shrink until they part, then let each grow back
      const row = rowOf(sheet, b.cy); if (!row || !(PAIR[row] || row === 'face')) continue; const mates = big.filter((o) => rowOf(sheet, o.cy) === row && VIEWS[floor(o.cx / 256)] === VIEWS[floor(b.cx / 256)]); if (mates.length > 1) continue;
      search: for (const strict of [SOLID, 180, 225]) { const deep = depth(w, h, (k) => label[k] === b.id && A(k) > strict); for (let r = 0; r < 16; r++) {
        const t = blobs(img, (k) => deep[k] > r), two = t.list.filter((o) => o.n > b.n * 0.04).sort((a, c) => c.n - a.n).slice(0, 2); if (two.length < 2) continue;
        for (let k = 0; k < label.length; k++) if (label[k] === b.id) label[k] = 0; big.splice(big.indexOf(b), 1);
        two.forEach((o) => { const id = nextId++; for (let k = 0; k < label.length; k++) if (t.label[k] === o.id) label[k] = id; big.push({ ...o, id }); }); break search;
      } }
    }
    // name the solid pieces, then hand every fainter pixel to whichever piece it touches first
    const owner = new Map<number, { view: string; name: string }>(); for (const row of ['head', 'ears', 'face', 'patch', 'torso', 'arms', 'feet', 'tail'] as Row[]) VIEWS.forEach((view, col) => { const l = big.filter((b) => rowOf(sheet, b.cy) === row && floor(b.cx / 256) === col); if (l.length) for (const [b, name] of nameAll(row, view, l)) if (b) owner.set(b.id, { view, name }); });
    const own = new Int32Array(w * h); let edge: number[] = []; const isEye = (id: number) => !!owner.get(id)?.name.startsWith('eye');
    const spread = (steps = 1e4) => { while (edge.length && steps--) { const next: number[] = []; for (const k of edge) for (const q of [k - 1, k + 1, k - w, k + w]) if (q >= 0 && q < own.length && abs((q % w) - (k % w)) < 2 && !own[q] && A(q) > 5 && rowOf(sheet, floor(q / w))) { own[q] = own[k]; next.push(q); } edge = next; } };
    // eyes take only their rim; every hair beyond it is a whisker and stays with the muzzle
    for (let k = 0; k < own.length; k++) if (isEye(label[k]) && z[k] > 4) { own[k] = label[k]; edge.push(k); } spread(10); edge = [];
    for (let k = 0; k < own.length; k++) if (owner.has(label[k]) && !isEye(label[k])) { own[k] = label[k]; edge.push(k); } spread();
    const loose = blobs(img, (k) => !own[k] && A(k) > 12), home = new Map<number, number>(); // loose whiskers and brow hairs belong with the muzzle
    for (const b of loose.list) if (b.n > 3 && rowOf(sheet, b.cy) === 'face') { const m = [...owner].find(([, o]) => o.name === 'mouth' && o.view === VIEWS[floor(b.cx / 256)])?.[0]; if (m) home.set(b.id, m); }
    for (let k = 0; k < own.length; k++) { const m = home.get(loose.label[k]); if (m) { own[k] = m; edge.push(k); } } spread();
    const pieces = new Map<number, { solid: [number, number][]; x0: number; y0: number; x1: number; y1: number }>();
    for (let k = 0; k < own.length; k++) if (own[k]) { let q = pieces.get(own[k]); if (!q) pieces.set(own[k], (q = { solid: [], x0: w, y0: h, x1: 0, y1: 0 })); const x = k % w, y = floor(k / w); if (A(k) > SOLID && !(owner.get(own[k])!.name === 'mouth' && z[k] < 3)) q.solid.push([x, y]); if (A(k) > 12) { q.x0 = min(q.x0, x); q.x1 = max(q.x1, x); q.y0 = min(q.y0, y); q.y1 = max(q.y1, y); } }
    for (const [id, q] of pieces) {
      const { view, name } = owner.get(id)!, x0 = max(0, q.x0 - 2), y0 = max(0, q.y0 - 2), W = min(w, q.x1 + 3) - x0, H = min(h, q.y1 + 3) - y0, out: Img = { w: W, h: H, d: new Uint8Array(W * H * 4) };
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = (y + y0) * w + x + x0; if (own[k] === id) out.d.set(d.subarray(k * 4, k * 4 + 4), (y * W + x) * 4); }
      const xs = q.solid.map((p) => p[0]), ys = q.solid.map((p) => p[1]), b: Blob = { id, n: q.solid.length, x0: xs.reduce((a, v) => min(a, v)), x1: xs.reduce((a, v) => max(a, v)), y0: ys.reduce((a, v) => min(a, v)), y1: ys.reduce((a, v) => max(a, v)), cx: xs.reduce((a, v) => a + v, 0) / xs.length, cy: ys.reduce((a, v) => a + v, 0) / ys.length, dark: 0 }, j = hinge(name, view, b, q.solid), r1 = (v: number) => round(v * 10) / 10;
      if (name === 'mouth') { // the nose is drawn on the muzzle, but it is a layer of its own here
        const nose = liftNose(out, j.x - x0, j.y - y0, view); let [a, b0, c, e] = [W, H, 0, 0]; for (let k = 0; k < W * H; k++) if (nose.d[k * 4 + 3] > 12) { a = min(a, k % W); c = max(c, k % W); b0 = min(b0, floor(k / W)); e = max(e, floor(k / W)); }
        const nx = max(0, a - 2), ny = max(0, b0 - 2), nw = min(W, c + 3) - nx, nh = min(H, e + 3) - ny, small: Img = { w: nw, h: nh, d: new Uint8Array(nw * nh * 4) }; for (let y = 0; y < nh; y++) small.d.set(nose.d.subarray(((y + ny) * W + nx) * 4, ((y + ny) * W + nx + nw) * 4), y * nw * 4);
        writePng(new URL(`${cat}/${view}/nose.png`, ROOT), small); index[view].nose = { w: nw, h: nh, px: r1((a + c) / 2 - nx), py: r1((b0 + e) / 2 - ny), turn: 0, sx: r1((a + c) / 2 + x0), sy: r1((b0 + e) / 2 + y0), box: [a - nx, b0 - ny, c - nx + 1, e - ny + 1] };
      }
      writePng(new URL(`${cat}/${view}/${name}.png`, ROOT), out); index[view][name] = { w: W, h: H, px: r1(j.x - x0), py: r1(j.y - y0), turn: r1(j.turn), sx: r1(j.x), sy: r1(j.y), box: [b.x0 - x0, b.y0 - y0, b.x1 - x0 + 1, b.y1 - y0 + 1] };
    }
  }
  // paws drawn overlapping can't be separated in a side view, so use the same cat's three-quarter ones, which face the same way
  for (const side of ['left', 'right'] as const) for (const name of ['armL', 'armR', 'footL', 'footR']) { const pair = name.slice(0, -1); if (index[side][pair + 'L'] && index[side][pair + 'R']) continue; for (const n of [pair + 'L', pair + 'R']) { copyFileSync(new URL(`${cat}/front-${side}/${n}.png`, ROOT), new URL(`${cat}/${side}/${n}.png`, ROOT)); const from = index[`front-${side}`][n]; index[side][n] = { ...from, sx: from.sx + 512 /* two columns over */ }; } console.log(`${cat} ${side}: ${pair}s borrowed from front-${side}`); }
  // on two sheets a tail was drawn curling the wrong way for its angle
  const tail = (to: string, from: string) => { const png = readFileSync(new URL(`${cat}/${from}/tail.png`, ROOT)), at = index[from].tail; return () => { writeFileSync(new URL(`${cat}/${to}/tail.png`, ROOT), png); const [b, right] = [at.box, to.endsWith('right')]; index[to].tail = { ...at, px: right ? b[2] - 22 : b[0] + 22, py: b[3] - 20 }; }; };
  if (cat === 'silver') { const a = tail('front-left', 'front-right'), b = tail('front-right', 'front-left'); a(); b(); }
  if (cat === 'tuxedo') tail('right', 'front-right')();
  writeFileSync(new URL(`${cat}/parts.json`, ROOT), JSON.stringify(index).replace(/("[a-zA-Z]+":\{"w")/g, '\n$1') + '\n');
  console.log(cat, VIEWS.map((v) => `${v}: ${Object.keys(index[v]).length}`).join(', '));
}
