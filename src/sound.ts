// The soundtrack in the browser: decoding clips, playing them in step with the canvas, handing them to the encoders.
import { type Channels, NOISES, RATE, lay } from './audio.ts';
import { get, watch } from './editor.ts';
import { artChanged, lib } from './library.ts';
import { type Project, lengthOf } from './scene.ts';

const clips = new Map<string, Channels>(), coming = new Map<string, Promise<Channels>>();
export async function decodeSound(blob: Blob): Promise<Channels> {
  const b = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(await blob.arrayBuffer()).catch(() => { throw new Error('That file isn’t a sound this browser can read. Try an MP3, WAV or M4A.'); });
  return Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, c) => new Float32Array(b.getChannelData(c)));
}
export function clipOf(id: string): Promise<Channels> {
  let p = coming.get(id); if (p) return p; const n = NOISES.find((x) => x.id === id), a = lib.assets.get(id);
  p = n ? Promise.resolve([n.make()]) : a ? decodeSound(a.blob) : Promise.reject(new Error('The sound for this meme is missing. Pick another one.'));
  coming.set(id, p); p.then((c) => { clips.set(id, c); artChanged(); }, () => coming.delete(id)); return p;
}
/** How long a clip is, once it has been read. */
export const clipSecs = (id: string) => { const c = clips.get(id); if (!c) void clipOf(id).catch(() => {}); return c && c[0].length / RATE; };
export const soundtrack = async (p: Project, times = 1): Promise<Channels | undefined> => (p.sound ? lay(await clipOf(p.sound.id), p.sound, lengthOf(p), times) : undefined);

let ctx: AudioContext | undefined;
/** Plays a mix from a point in it. Returns how to stop, and where it has got to. */
async function start(ch: Channels, from: number, loop: boolean) {
  ctx ??= new AudioContext({ sampleRate: RATE }); await ctx.resume(); const b = ctx.createBuffer(ch.length, ch[0].length, RATE), n = ctx.createBufferSource(), t0 = ctx.currentTime; ch.forEach((c, i) => b.copyToChannel(c, i)); n.buffer = b; n.loop = loop; n.connect(ctx.destination); n.start(0, from % b.duration);
  return { stop: () => { n.onended = null; n.stop(); n.disconnect(); }, at: () => (from + ctx!.currentTime - t0) % b.duration, ended: new Promise<void>((ok) => { n.onended = () => ok(); }) };
}
type Playing = Awaited<ReturnType<typeof start>>;
let solo: { stop: () => void } | undefined;
export const hush = () => { solo?.stop(); solo = undefined; };
/** Plays one clip by itself, to hear what it is. */
export async function hear(ch: Channels) { hush(); const p = await start(ch, 0, false); solo = p; await p.ended; }

/** Keeps a soundtrack in step with a picture that has its own clock. Call the result as the clock ticks; call it with null to stop. */
export function follow() {
  let now: Playing | null = null, key = '', turn = 0;
  return (p: Project, t: number | null) => {
    const want = t === null || !p.sound ? '' : JSON.stringify([p.sound, lengthOf(p), p.loop]), long = lengthOf(p), off = now && t !== null ? Math.abs(now.at() - t) : 0, adrift = Math.min(off, long - off) > 0.15;
    if (want === key && !(now && adrift)) return; key = want; now?.stop(); now = null; const mine = ++turn; if (!want) return;
    const asked = performance.now(); void soundtrack(p).then((mix) => (mix && mine === turn ? start(mix, t! + (performance.now() - asked) / 1000, p.loop) : null)).then((s) => { if (mine === turn) now = s; else s?.stop(); }, (e) => console.error(e));
  };
}
/** The editor's own playback. */
export function watchSound() { const go = follow(), off = watch(() => { const s = get(); go(s.project, s.playing ? s.time : null); }); return () => { off(); go(get().project, null); }; }
