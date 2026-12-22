// GIF and MP4 writers. The MP4 one wraps the browser's own H.264 encoder in a small container.
import { type Channels, RATE } from './audio.ts';
import type { Pixels } from './pixels.ts';
const { max, min, round, floor } = Math;

// ---------- GIF ----------
type Rgb = [number, number, number];
const bin = (r: number, g: number, b: number) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);

/** Median cut over the colours of a few frames. */
export function palette(frames: Pixels[], size: number): Rgb[] {
  const n = new Float64Array(32768), sum = [new Float64Array(32768), new Float64Array(32768), new Float64Array(32768)];
  for (const { data } of frames) for (let k = 0; k < data.length; k += 4) if (data[k + 3] > 127) { const c = bin(data[k], data[k + 1], data[k + 2]); n[c]++; for (let i = 0; i < 3; i++) sum[i][c] += data[k + i]; }
  type Cell = { ids: number[]; ch: number; score: number };
  const mean = (id: number, i: number) => sum[i][id] / n[id], measure = (ids: number[]): Cell => {
    let ch = 0, best = -1; const w = [0.9, 1.1, 0.7]; let total = 0; for (const id of ids) total += n[id];
    for (let i = 0; i < 3; i++) { let lo = 255, hi = 0; for (const id of ids) { const v = mean(id, i); if (v < lo) lo = v; if (v > hi) hi = v; } if ((hi - lo) * w[i] > best) { best = (hi - lo) * w[i]; ch = i; } }
    return { ids, ch, score: ids.length > 1 ? best * Math.sqrt(total) : -1 }; // busy and varied cells split first
  };
  const cells = [measure([...n.keys()].filter((i) => n[i]))]; if (!cells[0].ids.length) return [[0, 0, 0]];
  while (cells.length < size) {
    const c = cells.reduce((a, b) => (b.score > a.score ? b : a)); if (c.score <= 0) break;
    c.ids.sort((a, b) => mean(a, c.ch) - mean(b, c.ch)); let total = 0, half = 0, i = 0; for (const id of c.ids) total += n[id]; while (i < c.ids.length - 1 && half < total / 2) half += n[c.ids[i++]];
    cells.splice(cells.indexOf(c), 1, measure(c.ids.slice(0, max(1, i))), measure(c.ids.slice(max(1, i))));
  }
  return cells.map(({ ids }) => { let t = 0; const s: Rgb = [0, 0, 0]; for (const id of ids) { t += n[id]; for (let i = 0; i < 3; i++) s[i] += sum[i][id]; } return s.map((v) => round(v / t)) as Rgb; });
}
/** GIF-flavoured LZW. */
export function lzw(px: Uint8Array, bits: number): Uint8Array {
  let out = new Uint8Array(px.length + 64), len = 0, acc = 0, have = 0; const clear = 1 << bits, end = clear + 1;
  let size = bits + 1, next = end + 1, dict = new Map<number, number>();
  const emit = (code: number) => { acc |= code << have; have += size; while (have >= 8) { if (len === out.length) { const b = new Uint8Array(len * 2); b.set(out); out = b; } out[len++] = acc & 255; acc >>>= 8; have -= 8; } };
  emit(clear); let cur = px[0];
  for (let i = 1; i < px.length; i++) {
    const key = (cur << 8) | px[i], hit = dict.get(key); if (hit !== undefined) { cur = hit; continue; }
    emit(cur); if (next === 4096) { emit(clear); size = bits + 1; next = end + 1; dict = new Map(); } else { if (next === 1 << size) size++; dict.set(key, next++); }
    cur = px[i];
  }
  emit(cur); emit(end); if (have) { size = 8; emit(0); } return out.subarray(0, len);
}

export class Gif {
  private parts: Uint8Array[] = []; private near = new Int16Array(1 << 18).fill(-1); private exact = new Map<number, number>(); private pal: Rgb[]; private w: number; private h: number; private clear: boolean; bytes = 0;
  constructor(w: number, h: number, pal: Rgb[], clear: boolean, loop: boolean) {
    this.w = w; this.h = h; this.pal = pal.slice(0, clear ? 255 : 256); this.clear = clear; this.pal.forEach((c, i) => this.exact.set((c[0] << 16) | (c[1] << 8) | c[2], i));
    const table = new Uint8Array(768); this.pal.forEach((c, i) => table.set(c, i * 3));
    this.add([71, 73, 70, 56, 57, 97, w & 255, w >> 8, h & 255, h >> 8, 0xf7, 0, 0]); this.add(table);
    if (loop) this.add([0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0]);
  }
  private add(b: ArrayLike<number>) { const u = Uint8Array.from(b); this.parts.push(u); this.bytes += u.length; }
  private closest(r: number, g: number, b: number) {
    const k = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2); if (this.near[k] >= 0) return this.near[k];
    let best = 0, d = 1e9; this.pal.forEach((c, i) => { const e = 2 * (c[0] - r) ** 2 + 4 * (c[1] - g) ** 2 + 3 * (c[2] - b) ** 2; if (e < d) { d = e; best = i; } }); return (this.near[k] = best);
  }
  frame({ data }: Pixels, delay: number) {
    const { w, h } = this, px = new Uint8Array(w * h);
    for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k++) {
      const o = k * 4; if (this.clear && data[o + 3] < 128) { px[k] = 255; continue; }
      const same = this.exact.get((data[o] << 16) | (data[o + 1] << 8) | data[o + 2]); if (same !== undefined) { px[k] = same; continue; } // a white background stays white
      const n = (((x * 5 + y * 3) & 7) - 3.5) * 1.1; // light ordered dither hides banding without flickering between frames
      px[k] = this.closest(min(255, max(0, data[o] + n)), min(255, max(0, data[o + 1] + n)), min(255, max(0, data[o + 2] + n)));
    }
    this.add([0x21, 0xf9, 4, this.clear ? 0x09 : 0x04, delay & 255, delay >> 8, 255, 0, 0x2c, 0, 0, 0, 0, w & 255, w >> 8, h & 255, h >> 8, 0, 8]);
    const z = lzw(px, 8), blocks = new Uint8Array(z.length + Math.ceil(z.length / 255) + 1); let o = 0;
    for (let i = 0; i < z.length; i += 255) { const n = min(255, z.length - i); blocks[o++] = n; blocks.set(z.subarray(i, i + n), o); o += n; }
    this.add(blocks);
  }
  finish() { this.add([0x3b]); return new Blob(this.parts as BlobPart[], { type: 'image/gif' }); }
}
/** GIF time runs in 1/100 s; spread the rounding so the total length stays right. */
export const gifDelays = (n: number, fps: number) => Array.from({ length: n }, (_, i) => round(((i + 1) * 100) / fps) - round((i * 100) / fps));

// ---------- ZIP ----------
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n; });
/** Several files in one, stored as they are: pictures and videos are already packed tight. */
export function zip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const parts: Uint8Array[] = [], index: Uint8Array[] = []; let at = 0; const le = (...f: [value: number, bytes: number][]) => Uint8Array.from(f.flatMap(([v, n]) => Array.from({ length: n }, (_, i) => (v >>> (8 * i)) & 255))), add = (l: Uint8Array[], ...b: Uint8Array[]) => { for (const x of b) l.push(x); };
  for (const { name, data } of files) {
    let c = ~0; for (const b of data) c = CRC[(c ^ b) & 255] ^ (c >>> 8); const n = new TextEncoder().encode(name), meta: [number, number][] = [[20, 2], [0x800, 2], [0, 2], [0, 2], [33, 2], [~c >>> 0, 4], [data.length, 4], [data.length, 4], [n.length, 2], [0, 2]]; // names are UTF-8; 33 is 1 January 1980
    add(index, le([0x02014b50, 4], [20, 2], ...meta, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]), n); add(parts, le([0x04034b50, 4], ...meta), n, data); at += 30 + n.length + data.length;
  }
  const size = index.reduce((s, b) => s + b.length, 0), all = [...parts, ...index, le([0x06054b50, 4], [0, 4], [files.length, 2], [files.length, 2], [size, 4], [at, 4], [0, 2])], out = new Uint8Array(at + size + 22); let o = 0; for (const b of all) { out.set(b, o); o += b.length; } return out;
}

// ---------- MP4 ----------
const u8 = (...b: number[]) => b, u16 = (n: number) => [(n >> 8) & 255, n & 255], u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const text = (s: string) => [...s].map((c) => c.charCodeAt(0)), zeros = (n: number) => new Array<number>(n).fill(0);
const atom = (type: string, ...kids: ArrayLike<number>[]) => { const size = 8 + kids.reduce((s, k) => s + k.length, 0), b = new Uint8Array(size); b.set(u32(size)); b.set(text(type), 4); let o = 8; for (const k of kids) { b.set(k, o); o += k.length; } return b; };
export interface Sample { data: Uint8Array; key: boolean }
/** AAC packets of 1024 samples each. `config` is the decoder's own description of them, `lead` how many samples of silence the encoder put in front. */
export interface Track { packets: Uint8Array[]; rate: number; config: Uint8Array; lead: number; length: number }
/** A plain, fast-start H.264 MP4: constant frame rate, no B-frames, and a stereo AAC track when there is sound. */
export function mp4(samples: Sample[], w: number, h: number, fps: number, avcC: Uint8Array, audio?: Track): Uint8Array {
  const scale = fps * 512, tick = 512, dur = samples.length * tick, matrix = [...u32(0x10000), ...zeros(12), ...u32(0x10000), ...zeros(12), ...u32(0x40000000)];
  const ftyp = atom('ftyp', text('isom'), u32(512), text('isomiso2avc1mp41')), many = (rows: number[][]) => { const f = new Uint8Array(rows.length * (rows[0]?.length ?? 0)); let o = 0; for (const r of rows) { f.set(r, o); o += r.length; } return f; };
  // picture and sound lie side by side in the order they play, so a player never has to jump around the file
  const order: [Uint8Array, boolean][] = []; let next = 0; samples.forEach((s, i) => { while (audio && next < audio.packets.length && (next * 1024) / audio.rate <= i / fps) order.push([audio.packets[next++], true]); order.push([s.data, false]); }); while (audio && next < audio.packets.length) order.push([audio.packets[next++], true]);
  const moov = (base: number) => {
    let at = base; const offsets: number[][] = [], heard: number[][] = []; for (const [s, isSound] of order) { (isSound ? heard : offsets).push(u32(at)); at += s.length; }
    const entry = atom('avc1', zeros(6), u16(1), zeros(16), u16(w), u16(h), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(24), u16(0xffff), atom('avcC', avcC), atom('colr', text('nclx'), u16(1), u16(1), u16(1), u8(0)));
    const stbl = atom('stbl', atom('stsd', u32(0), u32(1), entry), atom('stts', u32(0), u32(1), u32(samples.length), u32(tick)), atom('stss', u32(0), u32(samples.filter((s) => s.key).length), many(samples.flatMap((s, i) => (s.key ? [u32(i + 1)] : [])))), atom('stsc', u32(0), u32(1), u32(1), u32(1), u32(1)), atom('stsz', u32(0), u32(0), u32(samples.length), many(samples.map((s) => u32(s.data.length)))), atom('stco', u32(0), u32(samples.length), many(offsets)));
    const minf = atom('minf', atom('vmhd', u32(1), zeros(8)), atom('dinf', atom('dref', u32(0), u32(1), atom('url ', u32(1)))), stbl);
    const mdia = atom('mdia', atom('mdhd', u32(0), u32(0), u32(0), u32(scale), u32(dur), u16(0x55c4), u16(0)), atom('hdlr', u32(0), u32(0), text('vide'), zeros(12), text('Video\0')), minf);
    let sound: Uint8Array | undefined; if (audio) {
      const n = audio.packets.length, desc = (tag: number, ...b: ArrayLike<number>[]) => { const len = b.reduce((s, x) => s + x.length, 0), out = [tag, len]; for (const x of b) out.push(...Array.from(x)); return out; }; // every descriptor here is far shorter than 128 bytes
      const esds = atom('esds', u32(0), desc(3, u16(2), u8(0), desc(4, u8(0x40, 0x15, 0, 0, 0), u32(128_000), u32(128_000), desc(5, audio.config)), desc(6, u8(2)))), mp4a = atom('mp4a', zeros(6), u16(1), zeros(8), u16(2), u16(16), u32(0), u32(audio.rate << 16), esds);
      const table = atom('stbl', atom('stsd', u32(0), u32(1), mp4a), atom('stts', u32(0), u32(1), u32(n), u32(1024)), atom('stsc', u32(0), u32(1), u32(1), u32(1), u32(1)), atom('stsz', u32(0), u32(0), u32(n), many(audio.packets.map((p) => u32(p.length)))), atom('stco', u32(0), u32(n), many(heard))), secs = u32(round((audio.length / audio.rate) * scale));
      sound = atom('trak', atom('tkhd', u32(3), u32(0), u32(0), u32(2), u32(0), secs, zeros(8), u16(0), u16(0), u16(0x100), u16(0), matrix, u32(0), u32(0)), atom('edts', atom('elst', u32(0), u32(1), secs, u32(audio.lead), u32(0x10000))), atom('mdia', atom('mdhd', u32(0), u32(0), u32(0), u32(audio.rate), u32(n * 1024), u16(0x55c4), u16(0)), atom('hdlr', u32(0), u32(0), text('soun'), zeros(12), text('Sound\0')), atom('minf', atom('smhd', u32(0), u32(0)), atom('dinf', atom('dref', u32(0), u32(1), atom('url ', u32(1)))), table)));
    }
    return atom('moov', atom('mvhd', u32(0), u32(0), u32(0), u32(scale), u32(dur), u32(0x10000), u16(0x100), zeros(10), matrix, zeros(24), u32(audio ? 3 : 2)), atom('trak', atom('tkhd', u32(3), u32(0), u32(0), u32(1), u32(0), u32(dur), zeros(8), u16(0), u16(0), u16(0), u16(0), matrix, u32(w << 16), u32(h << 16)), mdia), ...(sound ? [sound] : []));
  };
  const head = ftyp.length + moov(0).length + 8, m = moov(head), body = order.reduce((s, [x]) => s + x.length, 0), out = new Uint8Array(head + body);
  out.set(ftyp); out.set(m, ftyp.length); out.set(u32(8 + body), head - 8); out.set(text('mdat'), head - 4); let o = head; for (const [s] of order) { out.set(s, o); o += s.length; } return out;
}
export const bitrate = (w: number, h: number, fps: number) => round(w * h * fps * 0.14 + 400_000);

export type Progress = (done: number) => void;
export interface Reel { w: number; h: number; fps: number; frames: number; /** how long each picture of a GIF shows, when they differ, in hundredths of a second */ delays?: number[]; draw: (i: number) => OffscreenCanvas; sound?: Channels }
/** Packs sound as AAC, or gives nothing where the browser can't. */
async function aac(ch: Channels, secs: number): Promise<Track | undefined> {
  if (!(await carriesSound('mp4'))) return undefined; const t = await packets(ch); if (!t) return undefined;
  lead ??= await measureLead().catch(() => 0); return { packets: t.packets, rate: RATE, config: t.config, lead, length: min(round(secs * RATE), t.packets.length * 1024 - lead) };
}
let lead: number | undefined;
/** Every AAC encoder puts some silence in front, and how much differs between browsers. Sends a click through and sees where it comes out. */
async function measureLead(): Promise<number> {
  const click = new Float32Array(9600), at = 4800; click[at] = 1; const t = await packets([click, click]); if (!t || typeof AudioDecoder === 'undefined') return 0; let base = 0, top = 0, where = at;
  const dec = new AudioDecoder({ error: () => {}, output: (a) => { const d = new Float32Array(a.numberOfFrames); a.copyTo(d, { planeIndex: 0, format: 'f32-planar' }); d.forEach((v, i) => { if (Math.abs(v) > top) { top = Math.abs(v); where = base + i; } }); base += d.length; a.close(); } });
  dec.configure({ codec: AAC.codec, sampleRate: RATE, numberOfChannels: 2, description: t.config }); t.packets.forEach((data, i) => dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: round((i * 1024e6) / RATE), data }))); await dec.flush(); dec.close(); return max(0, where - at);
}
async function packets(ch: Channels): Promise<{ packets: Uint8Array[]; config: Uint8Array } | undefined> {
  const packets: Uint8Array[] = [], n = ch[0].length; let config: Uint8Array | undefined, failure: Error | undefined;
  const enc = new AudioEncoder({ error: (e) => (failure = e), output: (c, meta) => { const d = new Uint8Array(c.byteLength); c.copyTo(d); packets.push(d); const x = meta?.decoderConfig?.description; if (x && !config) config = new Uint8Array(ArrayBuffer.isView(x) ? x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength) : x.slice(0)); } });
  enc.configure(AAC); for (let i = 0; i < n && !failure; i += 9600) { const len = min(9600, n - i), d = new Float32Array(len * 2); d.set(ch[0].subarray(i, i + len)); d.set(ch[1].subarray(i, i + len), len); const a = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: len, numberOfChannels: 2, timestamp: round((i * 1e6) / RATE), data: d }); enc.encode(a); a.close(); }
  if (!failure) await enc.flush(); if (failure) throw failure; enc.close(); return config && packets.length ? { packets, config } : undefined;
}
const AAC: AudioEncoderConfig = { codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: 2, bitrate: 128_000 };
/** Whether a video file of this kind can carry sound in this browser. */
export const carriesSound = async (format: string) => format === 'webm' || (format === 'mp4' && typeof AudioEncoder !== 'undefined' && !!(await AudioEncoder.isConfigSupported(AAC).catch(() => null))?.supported);
const breathe = () => new Promise((r) => setTimeout(r));

export async function encodeMp4(r: Reel, tell: Progress, stop: AbortSignal): Promise<Blob> {
  if (typeof VideoEncoder === 'undefined') throw new Error('This browser can’t make MP4 files. Use a current version of Chrome, Edge or Safari, or export a GIF.');
  const samples: Sample[] = []; let avcC: Uint8Array | undefined, failure: Error | undefined, config: VideoEncoderConfig | undefined;
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.640032', 'avc1.42001f']) { const c: VideoEncoderConfig = { codec, width: r.w, height: r.h, framerate: r.fps, bitrate: bitrate(r.w, r.h, r.fps), latencyMode: 'quality', avc: { format: 'avc' } }; if ((await VideoEncoder.isConfigSupported(c).catch(() => null))?.supported) { config = c; break; } }
  if (!config) throw new Error('This browser can’t encode H.264 at this size. Pick 720p or export a GIF.');
  const enc = new VideoEncoder({ error: (e) => (failure = e), output: (chunk, meta) => { const d = new Uint8Array(chunk.byteLength); chunk.copyTo(d); samples.push({ data: d, key: chunk.type === 'key' }); const x = meta?.decoderConfig?.description; if (x && !avcC) avcC = new Uint8Array(ArrayBuffer.isView(x) ? x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength) : x.slice(0)); } });
  enc.configure(config);
  for (let i = 0; i < r.frames && !failure; i++) {
    if (stop.aborted) { enc.close(); throw stop.reason; }
    const f = new VideoFrame(r.draw(i), { timestamp: round((i * 1e6) / r.fps), duration: round(1e6 / r.fps), alpha: 'discard' }); enc.encode(f, { keyFrame: i % (r.fps * 2) === 0 }); f.close(); tell((i + 1) / r.frames);
    do await breathe(); while (enc.encodeQueueSize > 4);
  }
  if (!failure) await enc.flush(); if (failure || !avcC) throw failure ?? new Error('The video encoder returned nothing. Try 720p.');
  enc.close(); return new Blob([mp4(samples, r.w, r.h, r.fps, avcC, r.sound && (await aac(r.sound, r.frames / r.fps))) as BlobPart], { type: 'video/mp4' });
}
export async function encodeGif(r: Reel, clear: boolean, loop: boolean, tell: Progress, stop: AbortSignal): Promise<Blob> {
  const grab = (i: number) => r.draw(i).getContext('2d')!.getImageData(0, 0, r.w, r.h), n = min(6, r.frames);
  const g = new Gif(r.w, r.h, palette(Array.from({ length: n }, (_, i) => grab(floor((i * r.frames) / n))), clear ? 255 : 256), clear, loop), delays = r.delays ?? gifDelays(r.frames, r.fps);
  for (let i = 0; i < r.frames; i++) { if (stop.aborted) throw stop.reason; g.frame(grab(i), delays[i]); tell((i + 1) / r.frames); await breathe(); }
  return g.finish();
}
export const webmType = (sound = false) => (typeof MediaRecorder === 'undefined' ? undefined : ['vp9', 'vp8'].map((v) => `video/webm;codecs=${v}${sound ? ',opus' : ''}`).find((t) => MediaRecorder.isTypeSupported(t)));
/** WebM keeps transparency, but the browser only records it in real time. */
export async function encodeWebm(r: Reel, tell: Progress, stop: AbortSignal): Promise<Blob> {
  const c = document.createElement('canvas'); c.width = r.w; c.height = r.h; const x = c.getContext('2d')!, stream = c.captureStream(0), track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
  let audio: AudioContext | undefined, play: AudioBufferSourceNode | undefined; if (r.sound) { audio = new AudioContext({ sampleRate: RATE }); await audio.resume(); const out = audio.createMediaStreamDestination(), b = audio.createBuffer(2, r.sound[0].length, RATE); r.sound.forEach((ch, i) => b.copyToChannel(ch, i)); play = audio.createBufferSource(); play.buffer = b; play.connect(out); stream.addTrack(out.stream.getAudioTracks()[0]); }
  const rec = new MediaRecorder(stream, { mimeType: webmType(!!r.sound), videoBitsPerSecond: bitrate(r.w, r.h, r.fps) }), got: Blob[] = [];
  rec.ondataavailable = (e) => got.push(e.data); const done = new Promise((ok) => (rec.onstop = ok)); rec.start(); play?.start(); const t0 = performance.now();
  for (let i = 0; i < r.frames; i++) { if (stop.aborted) { rec.stop(); void audio?.close(); throw stop.reason; } x.clearRect(0, 0, r.w, r.h); x.drawImage(r.draw(i), 0, 0); track.requestFrame(); tell((i + 1) / r.frames); await new Promise((ok) => setTimeout(ok, max(0, t0 + ((i + 1) * 1000) / r.fps - performance.now()))); }
  rec.stop(); await done; void audio?.close(); return new Blob(got, { type: 'video/webm' });
}
