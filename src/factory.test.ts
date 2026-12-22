import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOISES, RATE, lay } from './audio.ts';
import { Gif, gifDelays, lzw, mp4, palette } from './encode.ts';
import { FACES, type Face, lidded, mouthOf } from './art/cats.ts';
import { type Pixels, applyLiquid, backdrop, blank, combine, grow, liquid, liquify, splitSheet, wand, warp } from './pixels.ts';
import { FIELD, type Group, combo, press, show } from './ui/keys.ts';
import { MOTIONS, type MotionId, POSES, addChange, TEMPLATES, applyPose, around, at, evenGaps, facing, frameAt, inv, lengthOf, lineUp, makeCat, makeProject, makeProp, makeText, mat, mul, newFrame, now, pin, poseFrom, recast, setKey, shotAt, shotDelays, showFrame, snapshot, startOf, turned, tween, upgrade, vary, xf } from './scene.ts';

const box = (img: Pixels, x0: number, y0: number, w: number, h: number, c = [200, 80, 40, 255]) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) img.data.set(c, (y * img.width + x) * 4); return img; };
const alphaSum = (p: Pixels) => { let s = 0; for (let k = 3; k < p.data.length; k += 4) s += p.data[k]; return s; };

test('every motion ends exactly where it starts, at awkward lengths and speeds', () => {
  for (const id of Object.keys(MOTIONS) as MotionId[]) for (const [secs, speed] of [[1, 1], [2.7, 0.35], [10, 2.3]]) {
    const m = [{ id, speed, amount: 1.4 }], a = frameAt(m, 0, secs), b = frameAt(m, secs, secs), c = frameAt(m, secs - 1e-4, secs);
    assert.deepEqual(a, b, id); assert.ok(Math.abs(a.root.y - c.root.y) < 0.5 && Math.abs(a.parts.head.rot - c.parts.head.rot) < 0.5, `${id} jumps at the seam`);
  }
});
test('keyframes hold, ease, and loop back to the first key', () => {
  const o = { ...xf(), keys: [snapshot(xf({ x: 0 }), 0), snapshot(xf({ x: 100 }), 1)] };
  assert.equal(tween(o, 0.5, 2, false).x, 50); assert.equal(tween(o, 1.8, 2, false).x, 100); assert.equal(tween(o, 1.5, 2, true).x, 50); assert.equal(tween(o, 2, 2, true).x, 0);
  setKey(o, snapshot(xf({ x: 40 }), 2)); assert.ok(Math.abs(tween(o, 1.999, 2, true).x) < 1, 'a key on the last frame must not cause a jump'); setKey(o, snapshot(xf({ x: 7 }), 1.01)); assert.equal(o.keys.length, 3);
});
test('changing pose keeps face, proportions and props; held props stay upright', () => {
  const cat = makeCat('mochi', { face: 'angry', body: { bellyW: 1.4 } }), mug = makeProp('mug', cat), before = structuredClone(cat.body), part = cat.parts.find((p) => p.id === mug.attach!.part)!, upright = part.rot + mug.rot;
  for (const p of POSES) { applyPose(cat, p, [mug]); assert.equal(cat.parts.length, 7); assert.ok(Math.abs(part.rot + mug.rot - upright) < 1e-9, p.id); if (!p.face) assert.ok(cat.face); }
  assert.deepEqual(cat.body, before);
});
test('a pose leans the whole cat and leaves the belly free to move alone; old projects convert', () => {
  const cat = makeCat('ginger', { pose: 'lying' }), belly = cat.parts.find((p) => p.slot === 'torso')!; assert.equal(cat.lean.y, 118); assert.deepEqual([belly.x, belly.y, belly.sx], [0, 0, 1]);
  belly.x = 30; const saved = poseFrom(cat, 'mine'), other = makeCat('silver'); applyPose(other, saved); assert.equal(other.lean.y, 118); assert.equal(other.parts.find((p) => p.slot === 'torso')!.x, 30);
  const old = makeProject('', [makeCat('mochi', { pose: 'running' })]), c = old.items[0] as typeof cat, t = c.parts.find((p) => p.slot === 'torso')!, lean = c.lean; Object.assign(t, lean); delete (c as Partial<typeof cat>).lean; upgrade(old); assert.deepEqual(c.lean, lean); assert.equal(t.rot, 0);
});
test('swapping between photo and plush cats adds and removes ears, eyes and muzzle', () => { const c = makeCat('ginger'); assert.equal(c.parts.length, 13); recast(c, 'mochi'); assert.equal(c.parts.length, 7); recast(c, 'tabby'); assert.equal(c.parts.length, 13); assert.equal(new Set(c.parts.map((p) => p.id)).size, 13); });
test('the head turns without the body, and old cats gain a separate nose once', () => {
  const c = makeCat('ginger', { view: 'left' }); c.look = 'front'; assert.equal(facing(c, 'eyeL'), 'front'); assert.equal(facing(c, 'torso'), 'left'); assert.equal(turned(c, 'torso'), c);
  const p = makeProject('', [makeCat('ginger')]), cat = p.items[0] as typeof c; cat.parts = cat.parts.filter((q) => q.slot !== 'nose'); upgrade(p); assert.equal(cat.parts.length, 12); delete p.v; upgrade(p); assert.deepEqual(cat.parts.map((q) => q.slot).slice(-2), ['mouth', 'nose']);
});
test('keys are named the same on every keyboard, and fields keep their own', () => {
  const k = (key: string, o: object = {}) => { const e = { key, code: '', getModifierState: () => false, preventDefault: () => { e.stopped = true; }, stopped: false, target: { matches: () => false, closest: () => null }, ...o }; return e as unknown as KeyboardEvent & { stopped: boolean }; };
  assert.equal(combo(k('z', { metaKey: true, shiftKey: true })), 'Mod+Shift+Z'); assert.equal(combo(k('?', { shiftKey: true })), '?'); assert.equal(combo(k('ArrowUp', { shiftKey: true })), 'Shift+ArrowUp'); assert.equal(combo(k('T')), 'T');
  assert.equal(combo(k('я', { code: 'KeyZ', ctrlKey: true })), 'Mod+Z'); assert.equal(combo(k('[', { ctrlKey: true, altKey: true, getModifierState: () => true })), '[');
  assert.equal(show('Mod+Shift+Z Mod+Y', true), '⇧⌘Z'); assert.equal(show('Mod+Shift+Z', false), 'Ctrl+Shift+Z'); assert.equal(show('+ =', true), '+');
  const ran: string[] = [], table: Group[] = [['', [['R', '', () => ran.push('box')], ['Mod+S', '', () => ran.push('save')], ['ArrowUp', '', () => ran.push('up')], ['Mod+C', '', () => false]]]], field = { matches: (q: string) => q === FIELD, closest: () => null, blur: () => ran.push('left') };
  for (const e of [k('r'), k('r', { repeat: true }), k('r', { target: field }), k('ArrowUp', { repeat: true }), k('s', { ctrlKey: true, target: field }), k('Escape', { target: field })]) press(e, table); assert.deepEqual(ran, ['box', 'up', 'save', 'left']);
  const c = k('c', { metaKey: true }); press(c, table); assert.equal(c.stopped, false);
});
test('frames: the canvas is the frame being edited, each shows for its own time, and the rounding never adds up', () => {
  const p = makeProject('film', [makeCat('ginger')]), [a, b, c] = [newFrame(p, 0.3), newFrame(p, 0.05), newFrame(p, 0.455)]; Object.assign(p, { frames: [a, b, c], frame: b.id, filmed: true }); pin(p); p.items[0].x = 7;
  assert.deepEqual([a, b, c].map((f) => f.items[0].x), [540, 7, 540]); assert.equal(a.items[0].id, b.items[0].id); assert.ok(Math.abs(lengthOf(p) - 0.805) < 1e-9); assert.equal(startOf(p, c.id), 0.35);
  assert.deepEqual([0, 0.29, 0.3, 0.349, 0.35, 0.8, 99].map((t) => [a, b, c].indexOf(shotAt(p, t))), [0, 0, 1, 1, 2, 2, 2]);
  const [q, mo] = now(p, { t: 0.32, res: 1 }); assert.equal(q.items[0].x, 7); assert.ok(mo.still); assert.equal(now(q, mo)[0], q); assert.equal(now(showFrame(p, c), { t: 0, res: 1, still: true })[0].items, c.items);
  assert.equal(shotDelays(Array(30).fill(1 / 30)).reduce((x, y) => x + y), 100); const back = upgrade(JSON.parse(JSON.stringify(p))); assert.equal(back.frames![1].items, back.items); // a file loses the link, opening it puts it back
});
test('timed changes: faces, words and appearing follow the clock and leave the object alone', () => {
  const c = makeCat('ginger', { face: 'blank', eyes: { lid: 0.4, gazeX: 0.5 } }), w = makeText('before'), p = makeProject('punchline', [c, w], { animated: true, duration: 4 }), at = (t: number, calm = true) => now(p, { t, res: 1, calm })[0].items as [typeof c, typeof w];
  addChange(c, 2, { face: 'shocked' }); addChange(c, 3, { look: 'left' }); addChange(w, 1.5, { hidden: false, pop: true }); addChange(w, 1.5, { text: 'after' }); addChange(w, 3, { hidden: true }); const was = JSON.stringify(p);
  assert.deepEqual([0, 1.99, 2, 3.5].map((t) => at(t)[0].face), ['blank', 'blank', 'shocked', 'shocked']); assert.deepEqual([at(1)[0].eyes.lid, at(2)[0].eyes.lid, at(2)[0].eyes.gazeX], [0.4, undefined, 0.5]); assert.deepEqual([at(2)[0].look, at(3)[0].look], [undefined, 'left']);
  assert.deepEqual([0, 1.4, 1.5, 3].map((t) => [at(t)[1].hidden, at(t)[1].text]), [[true, 'before'], [true, 'before'], [false, 'after'], [true, 'after']]); assert.equal(w.changes!.length, 3); assert.equal(at(1.5)[1].sx, 1); // paused, it is all there
  const pop = [0, 0.1, 0.25, 0.4].map((d) => at(1.5 + d, false)[1].sx); assert.ok(pop[0] < 0.01 && pop[1] > 0.4 && Math.max(...pop) > 1.02 && pop[3] === 1, String(pop));
  assert.equal(JSON.stringify(p), was); assert.equal(now(p, { t: 3, res: 1, still: true })[0], p); const again = now(p, { t: 3, res: 1 }); assert.equal(now(...again)[0], again[0]);
});
test('face sliders take over only what they set', () => {
  const e = makeCat('ginger').eyes; for (const f of Object.keys(FACES) as Face[]) { assert.deepEqual(lidded(FACES[f] as { lid?: number }, e), FACES[f]); const m = mouthOf(f, e); assert.ok(m.open >= 0 && m.open <= 1 && Math.abs(m.smile) <= 1); }
  assert.deepEqual([lidded(FACES.happy as { shut?: 'up' | 'down' }, { ...e, lid: 0.3 }).shut, lidded(FACES.blank as { shut?: 'up' | 'down' }, { ...e, lid: 1 }).shut, mouthOf('happy', { ...e, open: 0 }).smile], [undefined, 'down', 1]);
});
test('lining up and even gaps', () => {
  const a: [number, number, number, number] = [10, 10, 30, 20], b: typeof a = [100, 50, 140, 90], c: typeof a = [40, 0, 50, 5], all = around([a, b, c]); assert.deepEqual(all, [10, 0, 140, 90]);
  assert.deepEqual(lineUp(a, all, 'right'), [110, 0]); assert.deepEqual(lineUp(c, all, 'middle'), [0, 42.5]); assert.deepEqual(lineUp(b, all, 'top'), [0, -50]); assert.deepEqual(lineUp(b, all, 'center'), [-45, 0]);
  const d = evenGaps([a, b, c], 0); assert.deepEqual(d, [0, 0, 20]); assert.equal(c[0] + d[2] - a[2], b[0] - (c[2] + d[2])); // 30 | 60..70 | 100
});
test('variations leave the original alone', () => { for (const t of TEMPLATES) for (const w of ['cat', 'expression', 'prop', 'background'] as const) { const p = t.make(), was = JSON.stringify(p), q = vary(p, w, ['mochi', 'biscuit', 'inky']); assert.equal(JSON.stringify(p), was); assert.notEqual(q.id, p.id); assert.notEqual(JSON.stringify(q.items) + JSON.stringify(q.bg), JSON.stringify(p.items) + JSON.stringify(p.bg), `${t.id} ${w}`); } });
test('matrices invert', () => { const m = mul(mat({ x: 5, y: -9, rot: 33, sx: 2, sy: 0.5, flip: true }), mat({ rot: 80, x: 3 })), [x, y] = at(inv(m), ...at(m, 12, 34)); assert.ok(Math.abs(x - 12) < 1e-9 && Math.abs(y - 34) < 1e-9); });

test('sprite sheets split at transparent gaps and rejoin when the gap is raised', () => {
  const s = box(box(box(blank(200, 100), 10, 10, 40, 50), 58, 10, 30, 30), 150, 60, 20, 20); s.data.set([0, 0, 0, 255], (95 * 200 + 5) * 4);
  assert.deepEqual(splitSheet(s, 2).pieces.map((p) => p.rect), [[10, 10, 40, 50], [58, 10, 30, 30], [150, 60, 20, 20]]); assert.equal(splitSheet(s, 14).pieces.length, 2);
});
test('selections: wand stops at edges, backdrop finds the background, grow and shrink work', () => {
  const s = box(box(blank(40, 40), 0, 0, 40, 40, [250, 250, 250, 255]), 10, 10, 20, 20), count = (m: Uint8Array) => m.reduce((n, v) => n + (v > 127 ? 1 : 0), 0);
  assert.equal(count(wand(s, 15, 15, 20)), 400); assert.equal(count(backdrop(s, 20)), 1200); assert.equal(count(combine(wand(s, 0, 0, 20), wand(s, 15, 15, 20), 'add')), 1600);
  const w = wand(s, 15, 15, 20); assert.ok(count(grow(w, 40, 40, 3)) > 500 && count(grow(w, 40, 40, -3)) < 320);
});
test('liquify pushes pixels, restore undoes it, frozen areas stay put', () => {
  const s = box(blank(80, 80), 30, 30, 20, 20), f = liquid(80, 80), out = blank(80, 80);
  for (let i = 0; i < 10; i++) liquify(f, 'push', 45 + i, 40, 1.5, 0, 25, 1); applyLiquid(s, f, out); const px = (x: number) => out.data[(40 * 80 + x) * 4 + 3];
  assert.equal(px(55), 255); assert.equal(s.data[(40 * 80 + 55) * 4 + 3], 0);
  for (let i = 0; i < 60; i++) liquify(f, 'restore', 45, 40, 0, 0, 60, 1); applyLiquid(s, f, out); assert.ok(Math.abs(alphaSum(out) - alphaSum(s)) < 255 * 12);
  const g = liquid(80, 80); liquify(g, 'bloat', 40, 40, 0, 0, 30, 1, new Uint8Array(6400)); assert.ok(g.dx.every((v) => v === 0));
});
test('mesh warp: an untouched grid changes nothing, a moved grid moves pixels', () => {
  const s = box(blank(60, 60), 20, 20, 20, 20), grid = (dx: number) => Array.from({ length: 16 }, (_, k): [number, number] => [(k % 4) * 20 + dx, Math.floor(k / 4) * 20]), a = blank(60, 60), b = blank(60, 60);
  warp(s, grid(0), 3, [0, 0, 60, 60], a); assert.ok(a.data.every((v, k) => k % 4 === 3 ? Math.abs(v - s.data[k]) < 3 : true)); warp(s, grid(10), 3, [0, 0, 60, 60], b); assert.equal(b.data[(30 * 60 + 45) * 4 + 3], 255); assert.equal(b.data[(30 * 60 + 22) * 4 + 3], 0);
});

test('GIF: LZW decodes back to the same pixels past the 4096-code limit', () => {
  const px = Uint8Array.from({ length: 60000 }, (_, i) => (Math.imul(i ^ (i >> 3), 2654435761) >>> 24) & (i % 700 < 300 ? 255 : 3)), z = lzw(px, 8), out: number[] = [];
  let bits = 0, n = 0, i = 0, size = 9, dict: number[][] = [], prev: number[] | null = null; const reset = () => { dict = Array.from({ length: 258 }, (_, k) => [k]); size = 9; prev = null; }; reset();
  for (;;) { while (n < size) { bits |= z[i++] << n; n += 8; } const c = bits & ((1 << size) - 1); bits >>>= size; n -= size; if (c === 256) { reset(); continue; } if (c === 257) break; const e: number[] = dict[c] ?? [...prev!, prev![0]]; for (const v of e) out.push(v); if (prev && dict.length < 4096) dict.push([...(prev as number[]), e[0]]); if (dict.length === 1 << size && size < 12) size++; prev = e; }
  assert.equal(out.length, px.length); assert.ok(px.every((v, k) => v === out[k]));
});
test('GIF: palette keeps distinct colours and timing adds up', async () => {
  const s = box(blank(20, 20), 0, 0, 10, 20, [10, 200, 30, 255]); box(s, 10, 0, 5, 20, [250, 10, 10, 255]); assert.equal(palette([s], 16).length, 2);
  const g = new Gif(20, 20, palette([s], 16), true, true); g.frame(s, 4); const b = new Uint8Array(await g.finish().arrayBuffer()); assert.equal(String.fromCharCode(...b.subarray(0, 6)), 'GIF89a'); assert.equal(b.at(-1), 0x3b); assert.equal(gifDelays(36, 12).reduce((a, c) => a + c), 300);
});
test('MP4: box sizes add up and sample offsets point at the data', () => {
  const f = mp4([{ data: Uint8Array.of(1, 2, 3), key: true }, { data: Uint8Array.of(9, 8), key: false }], 64, 48, 30, Uint8Array.of(1)), v = new DataView(f.buffer); let o = 0; const names: string[] = [];
  while (o < f.length) { names.push(String.fromCharCode(...f.subarray(o + 4, o + 8))); o += v.getUint32(o); } assert.equal(o, f.length); assert.deepEqual(names, ['ftyp', 'moov', 'mdat']);
  const k = Buffer.from(f).indexOf('stco'); assert.equal(f[v.getUint32(k + 12)], 1); assert.equal(f[v.getUint32(k + 16)], 9);
});
test('MP4: a sound track sits beside the picture and its offsets point at its packets', () => {
  const frames = Array.from({ length: 6 }, (_, i) => ({ data: Uint8Array.of(200 + i, 1), key: i === 0 })), packets = Array.from({ length: 9 }, (_, i) => Uint8Array.of(100 + i, 2, 3)), f = mp4(frames, 64, 48, 30, Uint8Array.of(1), { packets, rate: 48000, config: Uint8Array.of(0x11, 0x90), lead: 0, length: 9600 }), v = new DataView(f.buffer), b = Buffer.from(f);
  const table = (from: number) => { const k = b.indexOf('stco', from), n = v.getUint32(k + 8); return [k, Array.from({ length: n }, (_, i) => f[v.getUint32(k + 12 + i * 4)])] as const; }, [k, seen] = table(0), [, heard] = table(k + 4);
  assert.deepEqual(seen, [200, 201, 202, 203, 204, 205]); assert.deepEqual(heard, packets.map((p) => p[0])); let o = 0; while (o < f.length) o += v.getUint32(o); assert.equal(o, f.length); assert.ok(b.includes('mp4a') && b.includes('esds'));
});
test('sound: noises are clean and repeatable, and a clip lands where it is put', () => {
  for (const n of NOISES) { const x = n.make(), top = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0); assert.ok(top > 0.8 && top <= 0.861 && x.every(Number.isFinite), n.id); assert.ok(Math.abs(x[0]) < 0.05 && Math.abs(x.at(-1)!) < 0.05, `${n.id} starts and ends quietly`); assert.deepEqual(x, n.make()); }
  const clip = [Float32Array.from({ length: RATE / 2 }, (_, i) => (i + 1) / RATE)], s = { id: '', name: '', at: 0.25, from: 0.1, gain: 1, again: false }, [l, r] = lay(clip, s, 1); assert.equal(l.length, RATE); assert.deepEqual(l, r);
  assert.equal(l[RATE / 4 - 1], 0); assert.ok(Math.abs(l[RATE / 4] - 0.1) < 1e-3); assert.equal(l[Math.round(RATE * 0.66)], 0); assert.ok(lay(clip, { ...s, again: true }, 1)[0][Math.round(RATE * 0.66)] > 0.1); assert.equal(l[RATE - 1], 0);
  const twice = lay(clip, { ...s, gain: 9 }, 1, 2)[0]; assert.equal(twice.length, RATE * 2); assert.equal(twice[RATE * 1.3], twice[RATE * 0.3]); assert.equal(Math.max(...twice.subarray(RATE / 4, RATE / 3)), 1); // never past full
});
