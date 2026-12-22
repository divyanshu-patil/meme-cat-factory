import { type ReactNode, useEffect, useId, useRef } from 'react';
import { type Group, show, withKey } from './keys.ts';

const PATHS = {
  panel: 'M4 5h16v14H4zM10 5v14', keyboard: 'M3 6h18v12H3zM7 10h.01M10.3 10h.01M13.7 10h.01M17 10h.01M8 14h8',
  pixels: 'M4 20v-5h5v-5h5V5h6v15z',
  bubble: 'M4 5h16v11h-8l-5 4v-4H4z', arrow: 'M4 19L19 5M10 5h9v9',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20',
  move: 'M5 3l13 8-6 1.5L9 19z', scissors: 'M6 6a2.5 2.5 0 1 0 0 .01M6 18a2.5 2.5 0 1 0 0 .01M8 7.5L20 18M8 16.5L20 6', brush: 'M20 4L10.5 13.5M9 13c-3 0-3 3-3 4s-1 2-2 2c4 2 8 0 8-3 0-2-1-3-3-3z', fur: 'M5 20c0-6 1-10 3-14M10 20c0-7 1-11 4-15M15 20c0-5 1-9 4-12', eraser: 'M14 5l5 5-8 8H7l-3-3zM9 10l5 5', fill: 'M11 4l8 8-7 7-8-8zM19 15c2 3 1 5 0 5s-2-2 0-5M5 11h13',
  clone: 'M12 4a3 3 0 0 1 2 5c-1 1-1 2-1 3h5v4H6v-4h5c0-1 0-2-1-3a3 3 0 0 1 2-5zM6 20h12', smudge: 'M8 21c-3-3-4-6-4-8 1-1 2 0 3 1V5c0-2 3-2 3 0v6l7 1c2 0 3 2 2 5l-1 4', liquify: 'M3 8c3-4 6 4 9 0s6 4 9 0M3 13c3-4 6 4 9 0s6 4 9 0M3 18c3-4 6 4 9 0s6 4 9 0', warp: 'M4 5c5 2 11 2 16 0M4 12c5 2 11 2 16 0M4 19c5 2 11 2 16 0M4 5c2 5 2 9 0 14M12 6.5v14M20 5c-2 5-2 9 0 14',
  rect: 'M4 5h16v14H4z', ellipse: 'M12 5c5 0 9 3 9 7s-4 7-9 7-9-3-9-7 4-7 9-7z', lasso: 'M12 4c5 0 9 2 9 6s-4 6-9 6-8-2-8-5 4-6 8-7M7 15c-2 2-1 4 1 5', wand: 'M4 20L15 9M17 3v4M15 5h4M20 11v3M18.5 12.5h3M10 4v2M9 5h2', blur: 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z', light: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2', shape: 'M4 13h9v7H4zM15 4l6 9h-7', gradient: 'M4 5h16v14H4zM8 5v14M11 5v14M15 5v14', picker: 'M14 6l4 4M12 8l4 4-8 8H4v-4zM15 5l1-1c2-2 6 2 4 4l-1 1', tone: 'M12 4a8 8 0 1 0 0 16zM12 4a8 8 0 0 1 0 16',
  text: 'M5 6V4h14v2M12 4v16M9 20h6', picture: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01', pencil: 'M4 20l1-5L16 4l4 4L9 19z', undo: 'M9 7L4 12l5 5M4 12h10c4 0 6 2 6 6', redo: 'M15 7l5 5-5 5M20 12H10c-4 0-6 2-6 6', flip: 'M12 3v18M9 7L3 18h6zM15 7l6 11h-6z', copy: 'M8 8h12v12H8zM16 8V4H4v12h4', up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', open: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 6.5-2', eye: 'M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', shut: 'M3 9c3 5 6 6 9 6s6-1 9-6M12 15v4M6 13l-2 3M18 13l2 3', play: 'M7 4l13 8-13 8z', pause: 'M8 4v16M16 4v16', star: 'M12 3l2.7 6 6.3.7-4.7 4.3 1.3 6.5-5.6-3.2-5.6 3.2 1.3-6.5L3 9.7 9.3 9z', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6L6 18', more: 'M5 12h.01M12 12h.01M19 12h.01', key: 'M12 4l7 8-7 8-7-8z', reset: 'M5 12a7 7 0 1 0 2-5L4 10M4 4v6h6', fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', alignLeft: 'M4 4v16M8 8h12M8 15h7', alignCenter: 'M12 4v16M5 8h14M8 15h8', alignRight: 'M20 4v16M4 8h12M9 15h7', alignTop: 'M4 4h16M8 8v12M15 8v7', alignMiddle: 'M4 12h16M8 5v14M15 8v8', alignBottom: 'M4 20h16M8 4v12M15 9v7', spreadX: 'M4 4v16M20 4v16M10 8h4v8h-4z', spreadY: 'M4 4h16M4 20h16M8 10h8v4H8z', group: 'M4 4h11v11H4zM9 9h11v11H9z', sound: 'M4 9.5v5h4l5 4v-13l-5 4zM16.5 9c1.6 1.8 1.6 4.2 0 6M19 6.5c3 3.3 3 7.7 0 11', guides: 'M12 3v18M3 12h18M6 6h12v12H6z',
};
export type IconName = keyof typeof PATHS;
export const Icon = ({ name, fill }: { name: IconName; fill?: boolean }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={name === 'more' ? 3.2 : 1.9} strokeLinecap="round" strokeLinejoin="round"><path d={PATHS[name]} /></svg>;

export function IconButton({ icon, label, on, fill, keys, ...rest }: { icon: IconName; label: string; on?: boolean; fill?: boolean; /** its shortcut, for the tooltip */ keys?: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className="icon-btn" title={withKey(label, keys)} aria-label={label} aria-pressed={on} {...rest}><Icon name={icon} fill={fill} /></button>;
}

/** A panel edge to drag, or to move with the arrow keys. `grow` is the direction that makes the panel bigger. */
export function Splitter({ label, grow, size, min, max, onSize }: { label: string; grow: 'right' | 'left' | 'up'; size: number; min: number; max: number; onSize: (n: number) => void }) {
  const from = useRef<{ at: number; size: number } | null>(null), tall = grow === 'up', sign = grow === 'right' ? 1 : -1, to = (n: number) => onSize(Math.round(Math.min(max, Math.max(min, n)))), at = (e: React.PointerEvent) => (tall ? e.clientY : e.clientX), end = () => { from.current = null; };
  return <div className={`splitter ${grow}`} role="separator" tabIndex={0} title={label} aria-label={label} aria-orientation={tall ? 'horizontal' : 'vertical'} aria-valuenow={size} aria-valuemin={min} aria-valuemax={max}
    onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); from.current = { at: at(e), size }; }} onPointerMove={(e) => { if (from.current) to(from.current.size + (at(e) - from.current.at) * sign); }} onPointerUp={end} onPointerCancel={end}
    onKeyDown={(e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); to(size + d * sign * 16); } }} />;
}

interface SliderProps { label: string; value: number; min: number; max: number; step?: number; neutral?: number; show?: (v: number) => string; onChange: (v: number) => void; onDone?: () => void; disabled?: boolean }
/** Double-click the name to go back to the neutral value. */
export function Slider({ label, value, min, max, step = 0.01, neutral, show = (v) => `${Math.round(v * 100)}%`, onChange, onDone, disabled }: SliderProps) {
  const id = useId(), pct = ((Math.min(max, Math.max(min, value)) - min) / (max - min)) * 100;
  return (
    <div className="slider">
      <label htmlFor={id} onDoubleClick={() => neutral !== undefined && onChange(neutral)} title={neutral !== undefined ? 'Double-click to reset' : undefined}>{label}</label>
      <output htmlFor={id}>{show(value)}</output>
      <input id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled} style={{ '--pct': pct + '%' } as React.CSSProperties} onChange={(e) => onChange(+e.target.value)} onPointerUp={onDone} onKeyUp={onDone} />
    </div>
  );
}
export const degrees = (v: number) => `${Math.round(v)}°`;
export const pixels = (v: number) => `${Math.round(v)}`;

export function Color({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <label className="color"><input type="color" value={value} onChange={(e) => onChange(e.target.value)} /><span>{label}</span></label>;
}
export function Toggle({ label, on, onChange, disabled }: { label: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return <label className="toggle"><input type="checkbox" role="switch" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span></label>;
}
export function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const name = useId();
  return <fieldset className="choice"><legend>{label}</legend><div>{options.map(([v, text]) => <label key={v} className={v === value ? 'on' : ''}><input type="radio" name={name} checked={v === value} onChange={() => onChange(v)} />{text}</label>)}</div></fieldset>;
}
export function Section({ title, children, side }: { title: string; children: ReactNode; side?: ReactNode }) {
  return <section className="section"><header><h3>{title}</h3>{side}</header>{children}</section>;
}
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} className={wide ? 'dialog wide' : 'dialog'} aria-label={title} onCancel={(e) => { if (e.target !== ref.current) return; e.preventDefault(); onClose(); }} onPointerDown={(e) => e.target === ref.current && !wide && onClose()}>
      <div className="dialog-body"><header><h2>{title}</h2><IconButton icon="close" label="Close" onClick={onClose} /></header>{children}</div>
    </dialog>
  );
}
export function Shortcuts({ groups, onClose }: { groups: readonly Group[]; onClose: () => void }) {
  return <Dialog title="Keyboard shortcuts" onClose={onClose}><div className="keys">{groups.map(([name, rows]) => <section key={name}><h3>{name}</h3><dl>{rows.filter((r) => r[1]).map(([c, label, , as]) => <div key={label}><dt>{label}</dt><dd><kbd>{as ?? show(c)}</kbd></dd></div>)}</dl></section>)}</div></Dialog>;
}
/** Puts the cursor in the selected layer's words, with all of them selected so typing replaces them. */
export const typeWords = () => { setTimeout(() => { const t = document.querySelector<HTMLTextAreaElement>('.inspector textarea'); t?.focus(); t?.select(); }); };
/** Opens the system file picker. */
export const pickFiles = (accept: string, many = false) => new Promise<File[]>((ok) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = many; i.id = 'file-picker'; i.hidden = true; document.body.append(i); const done = (f: File[]) => { i.remove(); ok(f); }; i.onchange = () => done([...(i.files ?? [])]); i.oncancel = () => done([]); i.click(); });
export function download(blob: Blob, name: string) { const a = document.createElement('a'), url = URL.createObjectURL(blob); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30_000); }
