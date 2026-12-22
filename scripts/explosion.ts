// Draws src/assets/scenes/explosion.png: a fireball behind a flat stretch of grey sand. Nothing is photographed; it is a cloud of
// noise marched through from front to back, hot inside and sooty outside. Run with: node scripts/explosion.ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { clamp, mix, noise } from '../src/art/sdf.ts';
const { abs, exp, hypot, max, min, sin } = Math, W = 900, H = 900, HOR = 0.645;

type Rgb = [number, number, number];
const HEAT: [number, Rgb][] = [[0, [46, 22, 14]], [0.2, [120, 42, 12]], [0.38, [214, 88, 18]], [0.55, [250, 150, 40]], [0.72, [255, 206, 92]], [0.9, [255, 240, 178]], [1.1, [255, 254, 244]]];
const glow = (t: number): Rgb => { let i = 1; while (i < HEAT.length - 1 && HEAT[i][0] < t) i++; const [a, b] = [HEAT[i - 1], HEAT[i]], k = clamp((t - a[0]) / (b[0] - a[0])); return a[1].map((v, n) => mix(v, b[1][n], k)) as Rgb; };
/** Rounded lumps with sharp creases between them, like boiling smoke. 0 in a crease, 1 on top of a lump. */
const lumps = (x: number, y: number, z: number, octaves: number) => { let s = 0, a = 0.55, f = 1; for (let i = 0; i < octaves; i++) { const q = x * 0.8 - y * 0.6; y = x * 0.6 + y * 0.8; x = q; const w = y * 0.8 - z * 0.6; z = y * 0.6 + z * 0.8; y = w; /* turned each time, so the grid behind the noise never shows */ s += a * (1 - abs(noise(x * f + i * 17, y * f, z * f) * 2 - 1)); f *= 2.13; a *= 0.53; } return 1 - s; };
// x from -1 to 1 across, y up from the horizon in the same units
const BALLS: [x: number, y: number, z: number, r: number][] = [[0.02, 0.6, 0, 0.5], [-0.42, 0.42, 0.05, 0.42], [0.46, 0.44, 0.02, 0.42], [-0.82, 0.3, 0, 0.36], [0.86, 0.3, 0.02, 0.38], [0, 0.12, 0.2, 0.6], [-1.05, 0.1, 0, 0.4], [1.08, 0.12, 0, 0.42], [-0.6, 0.02, 0.1, 0.42], [0.62, 0.02, 0.1, 0.42]];
function march(x: number, y: number): [Rgb, number] {
  let r = 0, g = 0, b = 0, left = 1; const STEP = 0.022;
  for (let z = 0.95; z > -0.6 && left > 0.02; z -= STEP) {
    let d = 9; for (const [bx, by, bz, br] of BALLS) d = min(d, hypot(x - bx, y - by, z - bz) - br); if (d > 0.2) { z -= max(0, d - 0.24); continue; }
    const wx = noise(x * 3, y * 3, z * 3) * 0.16, l = lumps(x * 3.8 + wx, y * 3.8 - 5, z * 3.8 + wx, 6), deep = -(d - (l - 0.36) * 0.42); if (deep <= 0) continue;
    const core = exp(-(((x - 0.02) / 0.95) ** 2) - (max(0, y - 0.06) / 0.56) ** 2), heat = 0.5 + deep * 1.7 + core * 0.8 - l * 0.72 + (noise(x * 8, y * 8 + 3, z * 8) - 0.5) * 0.34 + (noise(x * 23, y * 23, z * 23) - 0.5) * 0.34, a = 1 - exp(-deep * 60 * STEP * 9), c = glow(heat);
    r += left * a * c[0]; g += left * a * c[1]; b += left * a * c[2]; left *= 1 - a;
  }
  return [[r, g, b], left];
}
const img = new Float32Array(W * H * 3), t0 = Date.now();
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const x = (i / W) * 2 - 1, v = j / H, o = (j * W + i) * 3, grain = (noise(i * 0.9, j * 0.9, 3) - 0.5) * 16; let c: Rgb;
  if (v < HOR) {
    const y = (HOR - v) * 2, near = exp(-hypot(x * 0.75, y - 0.35) * 1.7), sky = 98 + noise(x * 2, y * 3, 1) * 16 + v * 20, [f, left] = march(x, y);
    c = [f[0] + left * (sky + near * 60 + grain), f[1] + left * (sky + near * 38 + grain), f[2] + left * (sky - 2 + near * 14 + grain)];
  } else {
    const down = v - HOR + 0.004, far = 0.05 / down, X = x * far * 9, Z = far * 9, height = (p: number, q: number) => sin(q * 5 + noise(p * 0.6, q * 0.9, 0) * 8 + p * 1.6) * 0.1 * clamp(2 - far * 1.4) + noise(p * 1.4, q * 1.6, 5) * 0.32 + noise(p * 9, q * 9, 2) * 0.16, slope = height(X, Z) - height(X + 0.05, Z + 0.12);
    const lit = exp(-down * 9) * exp(-((x / 0.9) ** 2)), haze = exp(-down * 60), g = 118 + clamp(slope * 190, -34, 34) - down * 70 + (noise(i * 0.7, j * 0.9, 8) - 0.5) * 34 + (noise(i * 0.13, j * 0.3, 4) - 0.5) * 14; c = [g + lit * 74 + haze * 58, g + lit * 52 + haze * 52, g + 5 + lit * 14 + haze * 22];
  }
  img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2];
}
// light spilling out of the brightest part
const soft = Float32Array.from(img, (v) => max(0, v - 205)); const blur = (r: number) => { for (const [n, m, sn, sm] of [[H, W, W, 1], [W, H, 1, W]]) for (let k = 0; k < 3; k++) for (let a = 0; a < n; a++) { const line = new Float32Array(m); let s = 0; const at = (q: number) => soft[(a * sn + clamp(q, 0, m - 1) * sm) * 3 + k]; for (let q = -r; q <= r; q++) s += at(q); for (let q = 0; q < m; q++) { line[q] = s / (2 * r + 1); s += at(q + r + 1) - at(q - r); } for (let q = 0; q < m; q++) soft[(a * sn + q * sm) * 3 + k] = line[q]; } }; blur(26); blur(26); blur(26);
const raw = Buffer.alloc(H * (W * 3 + 1)); for (let j = 0; j < H; j++) for (let i = 0; i < W * 3; i++) raw[j * (W * 3 + 1) + 1 + i] = clamp(img[j * W * 3 + i] + soft[j * W * 3 + i] * (j / H < HOR ? 1.5 : 0.9), 0, 255);
const chunk = (type: string, data: Buffer) => { const b = Buffer.alloc(data.length + 12); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, data.length + 8)), data.length + 8); return b; };
const head = Buffer.alloc(13); head.writeUInt32BE(W, 0); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 2; for (let j = 0; j < H; j++) raw[j * (W * 3 + 1)] = 0;
const dir = new URL('../src/assets/scenes/', import.meta.url); mkdirSync(dir, { recursive: true }); writeFileSync(new URL('explosion.png', dir), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
console.log(`explosion.png in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
