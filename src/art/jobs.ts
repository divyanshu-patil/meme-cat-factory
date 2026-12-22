// One bake request = one plain object, so the same code runs in a worker or on the main thread.
import { type Slot, type View, VIEWS, catById, partShape } from './cats.ts';
import { hex, propById } from './props.ts';
import { bake } from './sdf.ts';

export type Job =
  | { kind: 'part'; cat: string; slot: Slot; view: View; res: number }
  | { kind: 'wear'; prop: string; cat: string; slot: Slot; view: View; color: string; res: number }
  | { kind: 'object'; prop: string; color: string; res: number };

export function runJob(j: Job) {
  if (j.kind === 'part') return bake(partShape(catById[j.cat], j.slot), j.slot === 'tail' ? 0 : VIEWS[j.view], j.res);
  const p = propById[j.prop], c = hex(j.color);
  return j.kind === 'wear' ? bake(p.fit!(catById[j.cat], j.slot, c), VIEWS[j.view], j.res) : bake(p.shape!(c), p.yaw ?? 0, j.res);
}
