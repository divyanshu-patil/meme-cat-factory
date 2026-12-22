// Distance-field sculpting: a shape is described once in 3D, then baked to a transparent sprite
// from any angle. Axes: x right, y down, z toward the viewer. 1 unit = 1 canvas px at scale 1.
const { min, max, abs, sin, cos, sqrt, floor, ceil } = Math;
/** Math.hypot guards against overflow and is several times slower; sculpting calls this millions of times. */
export const hypot = (x: number, y: number, z = 0) => sqrt(x * x + y * y + z * z);

export type Vec = [number, number, number];
/** r, g, b, then hair length 0-1 (furry shapes) or opacity 0-1 (smooth shapes) */
export type Colour = [number, number, number, number?];
export type Ctx = CanvasRenderingContext2D;

export interface Shape {
  sdf: (x: number, y: number, z: number) => number;
  col: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => Colour;
  box: [number, number, number, number];
  zr: number;
  /** hair length in units; 0 means a smooth, glossy surface */
  fur?: number;
  dense?: number;
  flow?: (x: number, y: number, z: number) => Vec;
  gloss?: number;
  shine?: number;
  /** pixels where this other shape is in front stay transparent (e.g. glasses arms behind a cheek) */
  hide?: (x: number, y: number, z: number) => number;
}

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const step = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mixc = (a: Colour, b: Colour, t: number): Colour => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const rng = (s: number) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export const ell = (x: number, y: number, z: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) => {
  x -= cx; y -= cy; z -= cz;
  const a = x / rx, b = y / ry, c = z / rz, k = sqrt(a * a + b * b + c * c);
  if (k < 1e-6) return -min(rx, ry, rz);
  return (k * (k - 1)) / sqrt((a * a) / (rx * rx) + (b * b) / (ry * ry) + (c * c) / (rz * rz));
};
export const cone = (x: number, y: number, z: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r1: number, r2 = r1) => {
  const vx = bx - ax, vy = by - ay, vz = bz - az, wx = x - ax, wy = y - ay, wz = z - az;
  const h = clamp((wx * vx + wy * vy + wz * vz) / (vx * vx + vy * vy + vz * vz));
  return hypot(wx - vx * h, wy - vy * h, wz - vz * h) - mix(r1, r2, h);
};
export const box = (x: number, y: number, z: number, cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, r = 4) => {
  const a = abs(x - cx) - hx + r, b = abs(y - cy) - hy + r, c = abs(z - cz) - hz + r;
  return hypot(max(a, 0), max(b, 0), max(c, 0)) + min(max(a, b, c), 0) - r;
};
/** upright cylinder; r1 is the top radius, r2 the bottom */
export const cyl = (x: number, y: number, z: number, cy: number, hy: number, r1: number, r2 = r1, r = 4) => {
  const q = hypot(x, z) - mix(r1, r2, clamp((y - cy) / (2 * hy) + 0.5)) + r, b = abs(y - cy) - hy + r;
  return hypot(max(q, 0), max(b, 0)) + min(max(q, b), 0) - r;
};
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
export const smin = (a: number, b: number, k: number) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };

const hash = (x: number, y: number, z: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2146249079); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const noise = (x: number, y: number, z: number) => {
  const i = floor(x), j = floor(y), k = floor(z); let f = x - i, g = y - j, h = z - k;
  f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); h = h * h * (3 - 2 * h);
  return mix(
    mix(mix(hash(i, j, k), hash(i + 1, j, k), f), mix(hash(i, j + 1, k), hash(i + 1, j + 1, k), f), g),
    mix(mix(hash(i, j, k + 1), hash(i + 1, j, k + 1), f), mix(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), f), g), h);
};

const LIGHT = [-0.42, -0.78, 0.62].map((v) => v / hypot(0.42, 0.78, 0.62));

export interface Baked { canvas: OffscreenCanvas; px: number; py: number; res: number }

/** px/py locate the shape's origin (its joint) inside the image. */
export function bake(def: Shape, yaw: number, res: number): Baked {
  const cy = cos(yaw), sy = sin(yaw), { sdf, col, zr, hide } = def, [x0, y0, x1, y1] = def.box;
  const fur = def.fur ?? 0, dense = def.dense ?? 0.2, g = fur ? max(2, 1.4 / res) : 1 / res;
  const W = ceil((x1 - x0) / g), H = ceil((y1 - y0) / g);
  const f = (vx: number, vy: number, vz: number) => sdf(vx * cy - vz * sy, vy, vx * sy + vz * cy);
  const STRIDE = 10, buf = new Float32Array(W * H * STRIDE), hits: number[] = [];
  const img = new ImageData(W, H), px = img.data;
  // one probe ray per tile finds the tiles that can't contain the shape
  const T = 8, TW = ceil(W / T), busy = new Uint8Array(TW * ceil(H / T));
  for (let k = 0; k < busy.length; k++) {
    const vx = x0 + ((k % TW) + 0.5) * T * g, vy = y0 + (floor(k / TW) + 0.5) * T * g; let z = zr;
    for (let n = 0; n < 90 && z > -zr; n++) { const d = f(vx, vy, z); if (d < T * g * 0.75) { busy[k] = 1; break; } z -= d * 0.7; }
  }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    if (!busy[floor(j / T) * TW + floor(i / T)]) continue;
    const vx = x0 + (i + 0.5) * g, vy = y0 + (j + 0.5) * g;
    let z = zr, d = 0, near = 1e9, zNear = z;
    for (let n = 0; n < 64; n++) { d = f(vx, vy, z); if (d < near) { near = d; zNear = z; } if (d < 0.4) break; z -= max(d * 0.85, 0.4); if (z < -zr) break; }
    if (d >= 0.4) { if (fur || near > g) continue; z = zNear; }
    if (hide) { let h = zr, e = 0; for (let n = 0; n < 40 && h > z; n++) { e = hide(vx * cy - h * sy, vy, vx * sy + h * cy); if (e < 0.4) break; h -= max(e * 0.9, 0.6); } if (e < 0.4 && h > z) continue; }
    const e = 1, d0 = f(vx, vy, z);
    let nx = f(vx + e, vy, z) - d0, ny = f(vx, vy + e, z) - d0, nz = f(vx, vy, z + e) - d0;
    const l = hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    let ao = 1; for (const h of [8, 22, 46]) ao -= clamp((h - f(vx + nx * h, vy + ny * h, z + nz * h)) / h) * 0.2;
    const c = col(vx * cy - z * sy, vy, vx * sy + z * cy, nx * cy - nz * sy, ny, nx * sy + nz * cy);
    const dif = clamp((nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) * 0.5 + 0.5);
    const sh = (0.5 + 0.62 * dif ** 1.25) * (0.42 + 0.58 * ao) * (0.8 + 0.2 * clamp(nz * 1.6));
    let sp = 0;
    if (!fur) { const hz = LIGHT[2] + 1, hl = hypot(LIGHT[0], LIGHT[1], hz); sp = clamp((nx * LIGHT[0] + ny * LIGHT[1] + nz * hz) / hl) ** (def.shine ?? 40) * (def.gloss ?? 0.45) * 255; }
    // shadows keep a little warmth so white fur still reads on a white canvas
    const r = c[0] * sh + sp, gg = c[1] * (sh - (1 - sh) * 0.035) + sp, b = c[2] * (sh - (1 - sh) * 0.05) + sp;
    const k = j * W + i, o = k * 4, q = k * STRIDE;
    px[o] = r; px[o + 1] = gg; px[o + 2] = b;
    px[o + 3] = fur ? 255 : 255 * clamp(1 - (d < 0.4 ? 0 : near / g)) * clamp((c[3] ?? 1) + sp / 255);
    buf.set([vx, vy, z, nx, ny, nz, r, gg, b, c[3] ?? 1], q);
    hits.push(k);
  }
  const small = new OffscreenCanvas(W, H); small.getContext('2d')!.putImageData(img, 0, 0);
  const canvas = new OffscreenCanvas(ceil((x1 - x0) * res), ceil((y1 - y0) * res)), ctx = canvas.getContext('2d')!;
  ctx.scale(res, res); ctx.translate(-x0, -y0); ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, x0, y0, W * g, H * g);
  if (fur && def.flow) {
    const rnd = rng(7), dres = clamp(res, 0.35, 1.6), per = dense * g * g * dres ** 1.2, list: [number, number][] = [];
    for (const k of hits) for (let n = per; n > 0; n--) if (n >= 1 || rnd() < n) list.push([buf[k * STRIDE + 2] + rnd() * 26, k]);
    list.sort((a, b) => a[0] - b[0]); // far hairs first, so nearer ones overlap them
    const w = 0.95 / sqrt(dres);
    for (const [, k] of list) {
      const q = k * STRIDE, len = buf[q + 9]; if (len <= 0.02) continue;
      const X = buf[q] + (rnd() - 0.5) * g, Y = buf[q + 1] + (rnd() - 0.5) * g, Z = buf[q + 2], nx = buf[q + 3], ny = buf[q + 4], nz = buf[q + 5];
      const o = def.flow(X * cy - Z * sy, Y, X * sy + Z * cy);
      let tx = o[0] * cy + o[2] * sy, ty = o[1], tz = -o[0] * sy + o[2] * cy;
      const tn = tx * nx + ty * ny + tz * nz; tx -= tn * nx; ty -= tn * ny; tz -= tn * nz;
      const tl = hypot(tx, ty, tz) || 1, clump = noise(X * 0.05, Y * 0.05, Z * 0.05 + 9), lift = 0.42 + rnd() * 0.3;
      const ang = (clump - 0.5) * 1.5 + (rnd() - 0.5) * 0.55, ca = cos(ang), sa = sin(ang);
      const dx = (tx * ca - ty * sa) / tl + nx * lift, dy = (tx * sa + ty * ca) / tl + ny * lift;
      const L = fur * len * (0.55 + rnd() * 0.8), ex = X + dx * L, ey = Y + dy * L + L * 0.08;
      const m = 0.86 + rnd() * 0.3 + (clump - 0.5) * 0.16;
      ctx.fillStyle = `rgba(${min(255, buf[q + 6] * m) | 0},${min(255, buf[q + 7] * m) | 0},${min(255, buf[q + 8] * m) | 0},.82)`;
      const il = w / (hypot(ex - X, ey - Y) || 1), wx = -(ey - Y) * il, wy = (ex - X) * il, mx = X + (ex - X) * 0.55 - wx * 1.2, my = Y + (ey - Y) * 0.55 - wy * 1.2;
      ctx.beginPath(); ctx.moveTo(X - wx, Y - wy); ctx.quadraticCurveTo(mx - wx * 0.6, my - wy * 0.6, ex, ey); ctx.quadraticCurveTo(mx + wx * 0.6, my + wy * 0.6, X + wx, Y + wy); ctx.fill();
    }
  }
  return { canvas, px: -x0 * res, py: -y0 * res, res };
}
