// The photoreal cats. Every part is its own picture, cut from the sheets by scripts/cut-cats.ts; this says how they fit together.
import { type Slot, type View, VIEWS, onHead } from './cats.ts';
import cream from '../assets/cats/cream/parts.json' with { type: 'json' };
import ginger from '../assets/cats/ginger/parts.json' with { type: 'json' };
import silver from '../assets/cats/silver/parts.json' with { type: 'json' };
import tabby from '../assets/cats/tabby/parts.json' with { type: 'json' };
import tuxedo from '../assets/cats/tuxedo/parts.json' with { type: 'json' };

/** px, py: where it turns, inside the picture. sx, sy: the same point on the sheet. box: its solid area. turn: degrees that straighten it. */
export interface Cut { w: number; h: number; px: number; py: number; turn: number; sx: number; sy: number; box: number[] }
type Cuts = Record<View, Partial<Record<Slot | 'patch', Cut>>>;
const CUTS = { ginger, tabby, tuxedo, cream, silver } as unknown as Record<string, Cuts>;
export const REAL = [{ id: 'ginger', name: 'Ginger', note: 'orange tabby' }, { id: 'tuxedo', name: 'Tuxedo', note: 'black and white' }, { id: 'cream', name: 'Cream', note: 'soft peach' }, { id: 'silver', name: 'Silver', note: 'grey tabby' }, { id: 'tabby', name: 'Tabby', note: 'brown tabby' }];
/** Edited copies of a cat, by the cat they started from. The library keeps this filled in. */
export const BASES = new Map<string, string>();
export const baseOf = (char: string) => BASES.get(char) ?? char;
export const isReal = (char: string) => baseOf(char) in CUTS;
export const cutOf = (cat: string, view: View, slot: Slot | 'patch') => CUTS[cat]?.[view]?.[slot];
export const artId = (cat: string, view: View, slot: Slot | 'patch') => `cats/${cat}/${view}/${slot}`;
export const cutOfArt = (id: string): Cut | undefined => { const [, cat, view, slot] = id.split('/'); return cutOf(cat, view as View, slot as Slot); };
export const PATCH = 'Fur patch';

/** Pictures are loaded at double size, and turned upright so paws bend and swing from straight down. */
export const UP = 2;
export function upright(c: Cut) {
  const a = (c.turn * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a), W = Math.ceil((Math.abs(c.w * co) + Math.abs(c.h * si)) * UP), H = Math.ceil((Math.abs(c.w * si) + Math.abs(c.h * co)) * UP), x = (c.px - c.w / 2) * UP, y = (c.py - c.h / 2) * UP;
  return { a, W, H, px: W / 2 + x * co - y * si, py: H / 2 + x * si + y * co };
}

// ---------- assembly ----------
const wide = (c: Cut) => c.box[2] - c.box[0], tall = (c: Cut) => c.box[3] - c.box[1];
const front = (cat: string, slot: Slot) => CUTS[cat].front[slot]!;
/** Canvas units per sheet pixel. One size for all six angles, so turning a cat never resizes it. */
const headK = (cat: string) => 520 / wide(front(cat, 'head')), bodyK = (cat: string) => 392 / Math.sqrt(wide(front(cat, 'torso')) * tall(front(cat, 'torso')));
export const FLOOR = 284;
const CHIN = 44;
export interface Placed { asset: string; cut: Cut; px: number; py: number; ax: number; ay: number; size: number; lean: number }
const memo = new Map<string, Placed | null>();
/** One part of a real cat, and where its joint sits: on the body, or on the head for ears, eyes and muzzle. `own` is the cat it is being fitted to. */
export function realPart(cat: string, slot: Slot, view: View, own = cat): Placed | null {
  const key = `${cat}|${slot}|${view}|${own}`, hit = memo.get(key); if (hit !== undefined) return hit;
  const c = cutOf(cat, view, slot); if (!c) { memo.set(key, null); return null; }
  const u = upright(c), yaw = VIEWS[view], dir = view === 'rear' ? 0 : Math.sign(yaw), side = view === 'left' || view === 'right', s = slot.endsWith('L') ? -1 : 1; let k = bodyK(cat) * 0.96, ax = 0, ay = 0, lean = 0;
  if (slot === 'head' || onHead(slot)) {
    k = headK(cat); const h = cutOf(cat, view, 'head')!, mine = cutOf(own, view, 'head')!, top = h.sy - h.py + h.box[1], H = tall(h), fit = wide(mine) / wide(h);
    if (slot === 'head') ay = CHIN - H * 0.13 * k;
    else { // the sheet already lines features up with the head left to right; rows only need lifting into place
      ax = (c.sx - h.sx) * fit * headK(own); let y = 0;
      if (slot.startsWith('ear')) {
        const near = view === 'left' ? slot === 'earR' : slot === 'earL', back = near ? 0.61 : 0.4; if (side) k *= near ? 0.84 : 0.76; y = top + H * (side ? (near ? 0.4 : 0.34) : 0.37) - (c.box[3] - c.py) * (side ? 0.8 : 1);
        if (side) ax = (h.box[0] - h.px + wide(h) * (view === 'left' ? back : 1 - back)) * fit * headK(own);
      }
      else { const m = cutOf(cat, view, 'mouth')!; y = top + H * 0.665 + (c.sy - m.sy); if (side) ax += dir * 11 * k; }
      ay = (y - h.sy) * headK(own);
    }
  } else {
    const t = cutOf(cat, view, 'torso')!, W = wide(cutOf(own, view, 'torso')!) * bodyK(own);
    if (slot === 'torso') { k = bodyK(cat); ay = FLOOR - 60 - (tall(c) / 2) * k; }
    else if (slot.startsWith('foot')) { ax = (c.sx - t.sx) * k * (side ? 0.95 : 1.02); ay = FLOOR - (c.box[3] - c.py) * k; if (side && s === (view === 'left' ? -1 : 1)) ay -= 12; }
    else if (slot === 'tail') { k *= 0.9; ax = view === 'rear' ? 0 : -(dir || -1) * W * (side ? 0.36 : 0.3); ay = view === 'rear' ? 190 : 205; if (view === 'front') { ax = Math.max(ax, W / 2 - (c.box[2] - c.px) * k * 0.4); } } // slim tails would hide behind the belly
    else { ax = side ? (c.sx - t.sx) * k * 0.9 : view === 'front' || view === 'rear' ? s * W * 0.33 : (c.sx - t.sx) * k * 1.45; ay = 58; lean = -c.turn * (view === 'front' || view === 'rear' ? 0.55 : 0.8); }
  }
  const out = { asset: artId(cat, view, slot), cut: c, px: u.px, py: u.py, ax, ay, size: k / UP, lean }; memo.set(key, out); return out;
}
