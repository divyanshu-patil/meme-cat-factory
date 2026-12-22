// Pixel operations behind the retouch tools and the sheet splitter. Plain arrays in, plain arrays out.
export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
export type Rect = [x: number, y: number, w: number, h: number];
/** 0-255 per pixel; how strongly each pixel is selected */
export type Mask = Uint8Array;
const { abs, ceil, cos, floor, hypot, max, min, round, sin, sqrt } = Math;
const smooth = (t: number) => t * t * (3 - 2 * t);

export const blank = (width: number, height: number): Pixels => ({ data: new Uint8ClampedArray(width * height * 4), width, height });

/** Bilinear read with premultiplied alpha, so transparent neighbours never bleed dark edges. */
function sample(src: Pixels, x: number, y: number, out: Uint8ClampedArray, o: number) {
  const { data, width: w, height: h } = src, x0 = floor(x), y0 = floor(y), fx = x - x0, fy = y - y0;
  let r = 0, g = 0, b = 0, a = 0;
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const X = x0 + i, Y = y0 + j; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
    const k = (Y * w + X) * 4, m = (i ? fx : 1 - fx) * (j ? fy : 1 - fy) * data[k + 3];
    r += data[k] * m; g += data[k + 1] * m; b += data[k + 2] * m; a += m;
  }
  out[o] = a ? r / a : 0; out[o + 1] = a ? g / a : 0; out[o + 2] = a ? b / a : 0; out[o + 3] = a;
}

const clip = (cx: number, cy: number, r: number, w: number, h: number): Rect => {
  const x0 = max(0, floor(cx - r)), y0 = max(0, floor(cy - r));
  return [x0, y0, max(0, min(w, ceil(cx + r)) - x0), max(0, min(h, ceil(cy + r)) - y0)];
};

// ---------- liquify ----------
/** Each output pixel remembers how far away it reads from, so repeated strokes stay sharp. */
export interface Liquid { w: number; h: number; dx: Float32Array; dy: Float32Array }
export const liquid = (w: number, h: number): Liquid => ({ w, h, dx: new Float32Array(w * h), dy: new Float32Array(w * h) });
export type LiquifyMode = 'push' | 'bloat' | 'pinch' | 'twirl' | 'restore';

export function liquify(f: Liquid, mode: LiquifyMode, cx: number, cy: number, mx: number, my: number, radius: number, strength: number, keep?: Mask | null): Rect {
  const { w, h } = f, R = clip(cx, cy, radius, w, h), [X, Y, W, H] = R, nx = new Float32Array(W * H), ny = new Float32Array(W * H);
  const read = (a: Float32Array, x: number, y: number) => {
    x = min(w - 1.001, max(0, x)); y = min(h - 1.001, max(0, y));
    const i = floor(x), j = floor(y), u = x - i, v = y - j, k = j * w + i;
    return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + w] * (1 - u) + a[k + w + 1] * u) * v;
  };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = X + i, y = Y + j, px = x - cx, py = y - cy, d = hypot(px, py) / radius, o = j * W + i, k = y * w + x;
    const e = d >= 1 ? 0 : smooth(1 - d) * strength * (keep ? keep[k] / 255 : 1);
    if (mode === 'restore') { nx[o] = f.dx[k] * (1 - e); ny[o] = f.dy[k] * (1 - e); continue; }
    let vx = 0, vy = 0;
    if (mode === 'push') { vx = -mx * e; vy = -my * e; }
    else if (mode === 'twirl') { const a = -e * 0.12, c = cos(a), s = sin(a); vx = px * c - py * s - px; vy = px * s + py * c - py; }
    else { const g = (mode === 'bloat' ? -0.06 : 0.06) * e; vx = px * g; vy = py * g; }
    nx[o] = vx + read(f.dx, x + vx, y + vy); ny[o] = vy + read(f.dy, x + vx, y + vy);
  }
  for (let j = 0; j < H; j++) { f.dx.set(nx.subarray(j * W, (j + 1) * W), (Y + j) * w + X); f.dy.set(ny.subarray(j * W, (j + 1) * W), (Y + j) * w + X); }
  return R;
}
export function applyLiquid(src: Pixels, f: Liquid, out: Pixels, [X, Y, W, H]: Rect = [0, 0, src.width, src.height]) {
  for (let y = Y; y < Y + H; y++) for (let x = X; x < X + W; x++) { const k = y * f.w + x; sample(src, x + f.dx[k], y + f.dy[k], out.data, k * 4); }
}

// ---------- mesh warp ----------
export type Pt = [number, number];
/** Smooth surface through an (n+1) x (n+1) grid of control points. */
export function meshPoint(pts: Pt[], n: number, u: number, v: number): Pt {
  const g = (i: number, j: number): Pt => { // mirror past the edges
    const I = max(0, min(n, i)), J = max(0, min(n, j)), p = pts[J * (n + 1) + I];
    if (I === i && J === j) return p;
    const q = pts[max(0, min(n, 2 * J - j)) * (n + 1) + max(0, min(n, 2 * I - i))];
    return [2 * p[0] - q[0], 2 * p[1] - q[1]];
  };
  const cr = (t: number) => [((-t + 2) * t - 1) * t * 0.5, ((3 * t - 5) * t * t + 2) * 0.5, ((-3 * t + 4) * t + 1) * t * 0.5, (t - 1) * t * t * 0.5];
  const U = min(u * n, n - 1e-6), V = min(v * n, n - 1e-6), i = floor(U), j = floor(V), a = cr(U - i), b = cr(V - j);
  let x = 0, y = 0;
  for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) { const c = g(i + p - 1, j + q - 1), m = a[p] * b[q]; x += c[0] * m; y += c[1] * m; }
  return [x, y];
}
/** Redraws `area` of src through the control grid (points in image pixels). */
export function warp(src: Pixels, pts: Pt[], n: number, [X, Y, W, H]: Rect, out: Pixels) {
  const S = n * 10, vx: Pt[] = [];
  for (let j = 0; j <= S; j++) for (let i = 0; i <= S; i++) vx.push(meshPoint(pts, n, i / S, j / S));
  const tri = (a: number, b: number, c: number) => {
    const uv = (k: number): Pt => [X + ((k % (S + 1)) / S) * W, Y + (floor(k / (S + 1)) / S) * H];
    const [A, B, C] = [vx[a], vx[b], vx[c]], [p, q, r] = [uv(a), uv(b), uv(c)];
    const det = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]); if (abs(det) < 1e-9) return;
    const y0 = max(0, ceil(min(A[1], B[1], C[1]) - 0.5)), y1 = min(out.height - 1, floor(max(A[1], B[1], C[1]) + 0.5));
    const x0 = max(0, ceil(min(A[0], B[0], C[0]) - 0.5)), x1 = min(out.width - 1, floor(max(A[0], B[0], C[0]) + 0.5));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const s = ((x + 0.5 - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (y + 0.5 - A[1])) / det, t = ((B[0] - A[0]) * (y + 0.5 - A[1]) - (x + 0.5 - A[0]) * (B[1] - A[1])) / det;
      if (s < -1e-4 || t < -1e-4 || s + t > 1.0001) continue;
      sample(src, p[0] + (q[0] - p[0]) * s + (r[0] - p[0]) * t - 0.5, p[1] + (q[1] - p[1]) * s + (r[1] - p[1]) * t - 0.5, out.data, (y * out.width + x) * 4);
    }
  };
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const k = j * (S + 1) + i; tri(k, k + 1, k + S + 1); tri(k + 1, k + S + 2, k + S + 1); }
}

// ---------- local brushes ----------
export type LocalMode = 'blur' | 'sharpen' | 'lighten' | 'darken' | 'smudge';
/** One dab. smudge drags the pixels found at (cx - mx, cy - my). */
export function localDab(img: Pixels, mode: LocalMode, cx: number, cy: number, mx: number, my: number, radius: number, strength: number, keep?: Mask | null) {
  const { data, width: w, height: h } = img, pad = ceil(max(abs(mx), abs(my))) + 3, [bx, by, bw, bh] = clip(cx, cy, radius + pad, w, h), copy = blank(bw, bh);
  for (let j = 0; j < bh; j++) copy.data.set(data.subarray(((by + j) * w + bx) * 4, ((by + j) * w + bx + bw) * 4), j * bw * 4);
  const [X, Y, W, H] = clip(cx, cy, radius, w, h), t = new Uint8ClampedArray(4);
  for (let y = Y; y < Y + H; y++) for (let x = X; x < X + W; x++) {
    const d = hypot(x - cx, y - cy) / radius; if (d >= 1) continue;
    const k = (y * w + x) * 4, e = smooth(1 - d) * strength * (keep ? keep[k / 4] / 255 : 1); if (!e) continue;
    if (mode === 'lighten' || mode === 'darken') { for (let c = 0; c < 3; c++) data[k + c] = mode === 'lighten' ? data[k + c] + (255 - data[k + c]) * e * 0.12 : data[k + c] * (1 - e * 0.1); continue; }
    if (mode === 'smudge') sample(copy, x - mx - bx, y - my - by, t, 0);
    else {
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const p = x + i - bx, q = y + j - by; n++; if (p < 0 || q < 0 || p >= bw || q >= bh) continue; const o = (q * bw + p) * 4, m = copy.data[o + 3]; r += copy.data[o] * m; g += copy.data[o + 1] * m; b += copy.data[o + 2] * m; a += m; }
      if (!a) continue; t[0] = r / a; t[1] = g / a; t[2] = b / a; t[3] = a / n;
      if (mode === 'sharpen') { for (let c = 0; c < 3; c++) data[k + c] += (data[k + c] - t[c]) * e * 0.5; continue; }
    }
    // mix premultiplied
    const a0 = data[k + 3] * (1 - e), a1 = t[3] * e, a = a0 + a1;
    if (a) for (let c = 0; c < 3; c++) data[k + c] = (data[k + c] * a0 + t[c] * a1) / a;
    data[k + 3] = a;
  }
}

// ---------- selections ----------
/** Magic wand: everything like the pixel at (x, y). Transparent areas count as one colour. */
export function wand({ data, width: w, height: h }: Pixels, x: number, y: number, tolerance: number, connected = true): Mask {
  const out = new Uint8Array(w * h); x = floor(x); y = floor(y); if (x < 0 || y < 0 || x >= w || y >= h) return out;
  const s = (y * w + x) * 4, [r, g, b, a] = data.subarray(s, s + 4), lim = tolerance * 4.4;
  const like = (k: number) => { const q = k * 4, A = data[q + 3]; if (a < 12 || A < 12) return a < 12 && A < 12; return abs(data[q] - r) + abs(data[q + 1] - g) + abs(data[q + 2] - b) + abs(A - a) <= lim; };
  if (!connected) { for (let k = 0; k < out.length; k++) if (like(k)) out[k] = 255; return out; }
  const stack = [y * w + x]; out[stack[0]] = 255;
  while (stack.length) { const k = stack.pop()!, i = k % w; for (const n of [i > 0 ? k - 1 : -1, i < w - 1 ? k + 1 : -1, k - w, k + w]) if (n >= 0 && n < out.length && !out[n] && like(n)) { out[n] = 255; stack.push(n); } }
  return out;
}
/** Plain-background remover: selects everything reachable from the edges that looks like the edge. */
export function backdrop(img: Pixels, tolerance: number): Mask {
  const { width: w, height: h } = img, out = new Uint8Array(w * h);
  for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1], [w >> 1, 0], [0, h >> 1], [w - 1, h >> 1]]) if (!out[y * w + x]) { const m = wand(img, x, y, tolerance); for (let k = 0; k < m.length; k++) if (m[k]) out[k] = 255; }
  return out;
}
export const invert = (m: Mask) => m.map((v) => 255 - v);
export type Combine = 'new' | 'add' | 'subtract';
export const combine = (a: Mask | null, b: Mask, how: Combine): Mask => (!a || how === 'new' ? (how === 'subtract' ? invert(b) : b) : how === 'add' ? a.map((v, k) => max(v, b[k])) : a.map((v, k) => min(v, 255 - b[k])));
/** Box blur run twice: softens a selection edge by about r pixels. */
export function feather(m: Mask, w: number, h: number, r: number): Mask {
  r = round(r / 2); if (r < 1) return m;
  let a = Float32Array.from(m), b = new Float32Array(a.length); const n = 2 * r + 1;
  const pass = (len: number, lines: number, at: (line: number, i: number) => number) => {
    for (let l = 0; l < lines; l++) { let s = 0; for (let i = -r; i <= r; i++) s += a[at(l, min(len - 1, max(0, i)))]; for (let i = 0; i < len; i++) { b[at(l, i)] = s / n; s += a[at(l, min(len - 1, i + r + 1))] - a[at(l, max(0, i - r))]; } }
    [a, b] = [b, a];
  };
  for (let k = 0; k < 2; k++) { pass(w, h, (l, i) => l * w + i); pass(h, w, (l, i) => i * w + l); }
  return Uint8Array.from(a, (v) => round(v));
}
/** Blurs a whole picture. Colours are weighted by opacity so clear edges don't turn dark. */
export function soften({ data, width: w, height: h }: Pixels, r: number) {
  const ch = (f: (k: number) => number) => feather(Uint8Array.from({ length: w * h }, (_, k) => round(f(k * 4))), w, h, r), alpha = ch((k) => data[k + 3]), rgb = [0, 1, 2].map((i) => ch((k) => (data[k + i] * data[k + 3]) / 255));
  for (let k = 0; k < w * h; k++) { const a = alpha[k]; for (let i = 0; i < 3; i++) if (a) data[k * 4 + i] = (rgb[i][k] * 255) / a; data[k * 4 + 3] = a; }
}
/** by > 0 grows the selection, by < 0 shrinks it */
export function grow(m: Mask, w: number, h: number, by: number): Mask {
  const r = abs(by), soft = feather(m, w, h, r * 2), cut = by > 0 ? 12 : 243; return soft.map((v) => (v > cut ? 255 : 0));
}
export function bounds(m: Mask, w: number): Rect | null {
  let x0 = w, x1 = -1, y0 = -1, y1 = -1; for (let k = 0; k < m.length; k++) if (m[k] > 8) { const x = k % w, y = floor(k / w); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y0 < 0) y0 = y; y1 = y; }
  return x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}
export const alphaMask = ({ data }: Pixels): Mask => { const m = new Uint8Array(data.length / 4); for (let k = 0; k < m.length; k++) m[k] = data[k * 4 + 3]; return m; };
/** Multiplies the picture's opacity by the mask (or by its opposite). */
export function applyMask(img: Pixels, m: Mask, erase = false) { for (let k = 0; k < m.length; k++) img.data[k * 4 + 3] *= (erase ? 255 - m[k] : m[k]) / 255; }

// ---------- colour ----------
export interface Tone { brightness: number; contrast: number; saturation: number; hue: number; warmth: number }
export function adjust(src: Pixels, out: Pixels, t: Tone, keep?: Mask | null) {
  const a = (t.hue * Math.PI) / 180, c = cos(a), s = sin(a), sat = 1 + t.saturation / 100, con = 1 + t.contrast / 100, br = t.brightness * 1.4, L = [0.213, 0.715, 0.072];
  // rotate hue around grey, then scale distance from grey
  const M = [[L[0] + c * (1 - L[0]) - s * L[0], L[1] - c * L[1] - s * L[1], L[2] - c * L[2] + s * (1 - L[2])], [L[0] - c * L[0] + s * 0.143, L[1] + c * (1 - L[1]) + s * 0.14, L[2] - c * L[2] - s * 0.283], [L[0] - c * L[0] - s * (1 - L[0]), L[1] - c * L[1] + s * L[1], L[2] + c * (1 - L[2]) + s * L[2]]];
  for (let k = 0; k < src.data.length; k += 4) {
    const p = [src.data[k], src.data[k + 1], src.data[k + 2]], e = keep ? keep[k / 4] / 255 : 1, q = M.map((m) => m[0] * p[0] + m[1] * p[1] + m[2] * p[2]), g = q[0] * L[0] + q[1] * L[1] + q[2] * L[2];
    for (let i = 0; i < 3; i++) { const v = (g + (q[i] - g) * sat - 128) * con + 128 + br + (i === 0 ? t.warmth * 0.5 : i === 2 ? -t.warmth * 0.5 : 0); out.data[k + i] = p[i] + (v - p[i]) * e; }
    out.data[k + 3] = src.data[k + 3];
  }
}

// ---------- sprite sheets ----------
export interface Piece { rect: Rect; label: number }
/** Finds separate pictures on a transparent sheet. Anything closer together than `gap` px counts as one. */
export function splitSheet(img: Pixels, gap: number): { pieces: Piece[]; labels: Int32Array; cell: number; cols: number } {
  const { data, width: w, height: h } = img, cell = max(1, round(gap)), cols = ceil(w / cell), rows = ceil(h / cell), on = new Uint8Array(cols * rows), labels = new Int32Array(cols * rows), found: (Piece & { n: number })[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 24) on[floor(y / cell) * cols + floor(x / cell)] = 1;
  for (let s = 0; s < on.length; s++) {
    if (!on[s] || labels[s]) continue;
    const label = found.length + 1, stack = [s]; labels[s] = label; let x0 = w, y0 = h, x1 = 0, y1 = 0, n = 0;
    while (stack.length) {
      const k = stack.pop()!, i = k % cols, j = floor(k / cols);
      for (let y = j * cell; y < min(h, (j + 1) * cell); y++) for (let x = i * cell; x < min(w, (i + 1) * cell); x++) if (data[(y * w + x) * 4 + 3] > 24) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      for (let b = max(0, j - 1); b <= min(rows - 1, j + 1); b++) for (let a = max(0, i - 1); a <= min(cols - 1, i + 1); a++) { const q = b * cols + a; if (on[q] && !labels[q]) { labels[q] = label; stack.push(q); } }
    }
    found.push({ label, rect: [x0, y0, x1 - x0 + 1, y1 - y0 + 1], n });
  }
  const least = max(16, w * h * 0.00015);
  return { pieces: found.filter((p) => p.n >= least).map(({ label, rect }) => ({ label, rect })), labels, cell, cols };
}
/** Straight-edge distance used by brushes to space their dabs. */
export const spaced = (x0: number, y0: number, x1: number, y1: number, gap: number, each: (x: number, y: number) => void) => { const d = sqrt((x1 - x0) ** 2 + (y1 - y0) ** 2), n = max(1, ceil(d / gap)); for (let i = 1; i <= n; i++) each(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n); };

// ---------- low-res meme look ----------
/** detail: working width in px (applied before this step). Everything else runs 0 to 1. */
export interface Crunch { detail: number; jpeg: number; fry: number; colors: number; noise: number; smooth: boolean }
const COS = Float32Array.from({ length: 64 }, (_, i) => cos(((2 * (i % 8) + 1) * floor(i / 8) * Math.PI) / 16) * (i < 8 ? Math.SQRT1_2 : 1) * 0.5);
const LUMA = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
/** Real JPEG damage: 8x8 blocks through a cosine transform with coarse rounding. Synchronous, so it previews live. */
function jpegDamage({ data, width: w, height: h }: Pixels, amount: number) {
  const q = 1.5 + amount ** 1.6 * 22, a = new Float32Array(64), b = new Float32Array(64), planes = [0, 1, 2].map(() => new Float32Array(w * h));
  for (let k = 0; k < w * h; k++) { const o = k * 4, m = data[o + 3] / 255, r = data[o] * m + 255 * (1 - m), g = data[o + 1] * m + 255 * (1 - m), u = data[o + 2] * m + 255 * (1 - m), y = 0.299 * r + 0.587 * g + 0.114 * u; planes[0][k] = y - 128; planes[1][k] = (u - y) * 0.564; planes[2][k] = (r - y) * 0.713; }
  planes.forEach((p, c) => { for (let by = 0; by < h; by += 8) for (let bx = 0; bx < w; bx += 8) {
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) a[j * 8 + i] = p[min(h - 1, by + j) * w + min(w - 1, bx + i)];
    for (let j = 0; j < 8; j++) for (let u = 0; u < 8; u++) { let s = 0; for (let i = 0; i < 8; i++) s += a[j * 8 + i] * COS[u * 8 + i]; b[j * 8 + u] = s; }
    for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) { let s = 0; for (let j = 0; j < 8; j++) s += b[j * 8 + u] * COS[v * 8 + j]; const step = (c ? 17 + (u + v) * 14 : LUMA[v * 8 + u]) * q * (u + v ? 1 : 0.35) * 0.5; a[v * 8 + u] = round(s / step) * step; }
    for (let v = 0; v < 8; v++) for (let i = 0; i < 8; i++) { let s = 0; for (let u = 0; u < 8; u++) s += a[v * 8 + u] * COS[u * 8 + i]; b[v * 8 + i] = s; }
    for (let j = 0; j < 8 && by + j < h; j++) for (let i = 0; i < 8 && bx + i < w; i++) { let s = 0; for (let v = 0; v < 8; v++) s += b[v * 8 + i] * COS[v * 8 + j]; p[(by + j) * w + bx + i] = s; }
  } });
  for (let k = 0; k < w * h; k++) { const y = planes[0][k] + 128, cb = planes[1][k], cr = planes[2][k], o = k * 4; data[o] = y + 1.402 * cr; data[o + 1] = y - 0.344 * cb - 0.714 * cr; data[o + 2] = y + 1.772 * cb; }
}
export function crunch(img: Pixels, c: Crunch, seed = 0) {
  const { data, width: w, height: h } = img;
  if (c.fry > 0) {
    const src = data.slice(), con = 1 + c.fry * 1.3, sat = 1 + c.fry * 2.4, edge = c.fry * 1.8;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4, near = [max(0, x - 1) + y * w, min(w - 1, x + 1) + y * w, x + max(0, y - 1) * w, x + min(h - 1, y + 1) * w], p = [0, 0, 0];
      for (let i = 0; i < 3; i++) { let s = 0; for (const n of near) s += src[n * 4 + 3] ? src[n * 4 + i] : src[o + i]; p[i] = src[o + i] + (src[o + i] - s / 4) * edge; }
      const g = p[0] * 0.3 + p[1] * 0.59 + p[2] * 0.11; for (let i = 0; i < 3; i++) data[o + i] = (g + (p[i] - g) * sat - 128) * con + 128 + (i === 0 ? 26 : i === 1 ? 8 : -20) * c.fry;
    }
  }
  if (c.noise > 0) for (let k = 0; k < w * h; k++) { let r = Math.imul(k + 1 + seed * 7919, 2654435761); r = Math.imul(r ^ (r >>> 15), 2246822519); const v = (((r ^ (r >>> 13)) >>> 0) / 4294967296 - 0.5) * 150 * c.noise; for (let i = 0; i < 3; i++) data[k * 4 + i] += v; }
  if (c.colors > 0) { const n = round(2 + 30 * (1 - c.colors) ** 2), s = 255 / (n - 1); for (let k = 0; k < data.length; k++) if (k % 4 !== 3) data[k] = round(data[k] / s) * s; }
  if (c.jpeg > 0) jpegDamage(img, c.jpeg);
}
