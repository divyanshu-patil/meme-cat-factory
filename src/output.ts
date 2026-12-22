// Turns a meme into a file. The export dialog and the versions grid share this, so both make exactly what they show.
import type { Channels } from './audio.ts';
import { type Progress, type Reel, Gif, bitrate, encodeGif, encodeMp4, encodeWebm, palette } from './encode.ts';
import { FULL, ctxOf, drawFinal, settle } from './render.ts';
import { type Moment, type Project, lengthOf, shotDelays } from './scene.ts';
import { soundtrack } from './sound.ts';

export type Format = 'png' | 'jpg' | 'gif' | 'mp4' | 'webm';
export interface Output { format: Format; width: number; fps: number; quality: number; /** fills in for transparency where the format has none */ matte: string; /** how often a video plays through */ times: number }
export const movingFormat = (f: Format) => f === 'gif' || f === 'mp4' || f === 'webm';
export const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);

/** The numbers behind a file: its real size, and how many pictures it takes. */
export function plan(p: Project, o: Output) {
  const moving = movingFormat(o.format), even = (n: number) => (o.format === 'mp4' ? Math.max(16, Math.round(n / 2) * 2) : Math.max(1, Math.round(n))), shots = p.filmed && p.frames ? p.frames : null;
  const rate = o.format === 'gif' ? Math.min(o.fps, 25) : shots ? 30 : o.fps, delays = shots && o.format === 'gif' ? shotDelays(shots.map((f) => f.secs)) : undefined; // a GIF holds each frame for as long as it lasts
  const once = delays ? delays.length : Math.max(1, Math.round(lengthOf(p) * rate)), clear = (shots ?? [p]).some((f) => f.bg.type === 'none'), times = o.format === 'gif' ? 1 : o.times;
  const when = (i: number) => (delays ? shots!.slice(0, i).reduce((s, f) => s + f.secs, shots![i].secs / 2) : ((i % once) + (shots ? 0.5 : 0)) / rate);
  return { moving, w: even(o.width), h: even((o.width * p.h) / p.w), rate, delays, once, frames: once * times, secs: lengthOf(p) * times, clear, solid: clear && (o.format === 'mp4' || o.format === 'jpg'), when };
}
/** Draws one picture of the file into c. Stills are drawn at `still`. */
export function shoot(p: Project, o: Output, c: OffscreenCanvas, t: number | null, still: Moment = { t: 0, res: FULL, still: true }) {
  const x = ctxOf(c); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); if (plan(p, o).solid) { x.fillStyle = o.matte; x.fillRect(0, 0, c.width, c.height); }
  drawFinal(x, p, t === null ? { ...still, res: FULL } : { t, res: FULL }, c.width, c.height); return c;
}
function reel(p: Project, o: Output, sound?: Channels): Reel { const { w, h, rate, frames, delays, when } = plan(p, o), c = new OffscreenCanvas(w, h); ctxOf(c); return { w, h, fps: rate, frames, delays, draw: (i) => shoot(p, o, c, when(i)), sound }; }
/** Waits for every picture the file needs. */
const gather = (p: Project, o: Output, still?: Moment) => { const { moving, once, when } = plan(p, o), probe = new OffscreenCanvas(64, 64), n = p.filmed ? once : Math.min(once, 24); return settle(() => { if (!moving) shoot(p, o, probe, null, still); else for (let i = 0; i < n; i++) shoot(p, o, probe, when(Math.floor((i / n) * once))); }); };

export async function makeFile(p: Project, o: Output, tell: Progress, stop: AbortSignal, still?: Moment): Promise<Blob> {
  const { moving, w, h, clear } = plan(p, o); await gather(p, o, still);
  if (!moving) return shoot(p, o, new OffscreenCanvas(w, h), null, still).convertToBlob(o.format === 'jpg' ? { type: 'image/jpeg', quality: o.quality } : { type: 'image/png' });
  if (o.format === 'gif') return encodeGif(reel(p, o), clear, p.loop, tell, stop); const sound = await soundtrack(p, o.times);
  return o.format === 'mp4' ? encodeMp4(reel(p, o, sound), tell, stop) : encodeWebm(reel(p, o, sound), tell, stop);
}
/** The size to expect: measured on a few pictures of a GIF, worked out from the bitrate for video. */
export async function guessSize(p: Project, o: Output, still?: Moment): Promise<string> {
  const { moving, w, h, rate, frames, secs, clear } = plan(p, o); if (!moving) return bytes((await makeFile(p, o, () => {}, new AbortController().signal, still)).size);
  if (o.format !== 'gif') return 'up to ' + bytes(((bitrate(w, h, rate) + (p.sound ? 128_000 : 0)) * secs) / 8);
  const r = reel(p, o), grab = (i: number) => r.draw(i).getContext('2d')!.getImageData(0, 0, w, h), g = new Gif(w, h, palette([grab(0)], 255), clear, true), before = g.bytes; g.frame(grab(0), 8); g.frame(grab(Math.floor(frames / 3)), 8); return 'about ' + bytes(before + ((g.bytes - before) / 2) * frames);
}
export const bytes = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
