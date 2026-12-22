import { memo, useEffect, useRef } from 'react';
import { useArt } from '../editor.ts';
import { SMALL, ctxOf, drawFinal, drawProject, ready } from '../render.ts';
import { type Item, type Project, makeProject } from '../scene.ts';

export type Crop = [x: number, y: number, w: number, h: number];
export const BODY_CROP: Crop = [100, 90, 880, 920], HEAD_CROP: Crop = [215, 85, 650, 680], CHEST_CROP: Crop = [200, 330, 680, 710];
/** A small live rendering. `id` says when the scene has really changed. */
export const Thumb = memo(function Thumb({ make, id, crop, plain = true }: { make: () => Project | Item[]; id: string; crop?: Crop; plain?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null), done = useRef(''), art = useArt();
  useEffect(() => {
    if (done.current === id) return;
    const c = ref.current!, made = make(), p = Array.isArray(made) ? makeProject('', made) : made, [x, y, w, h] = crop ?? [0, 0, p.w, p.h], k = Math.min(devicePixelRatio || 1, 2), W = c.clientWidth * k, H = c.clientHeight * k; if (!W) return;
    c.width = W; c.height = H; const ctx = ctxOf(c), s = Math.min(W / w, H / h);
    if (ready(() => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); ctx.setTransform(s, 0, 0, s, (W - w * s) / 2 - x * s, (H - h * s) / 2 - y * s); if (!plain) { ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); } plain ? drawProject(ctx, p, { t: 0, res: SMALL, still: true }, false) : drawFinal(ctx, p, { t: 0, res: SMALL, still: true }, p.w, p.h); })) done.current = id;
  }, [id, art, make, crop, plain]);
  return <canvas ref={ref} className="thumb" aria-hidden="true" />;
});
