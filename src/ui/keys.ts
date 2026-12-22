// What a key press is called, how it is written on screen, and what it runs. The tables themselves live with the screens they drive,
// so the shortcut list, the tooltips and the keys can't disagree.

/** Combos separated by spaces (the first is the one shown), what it does, how, and how to write it when the combo itself won't do. Rows without a run are handled elsewhere. */
export type Row = readonly [combos: string, label: string, run?: () => unknown, as?: string];
export type Group = readonly [name: string, rows: Row[]];
export const FIELD = 'input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=color]),textarea,select';
const MAC = /Mac|iP/.test(globalThis.navigator?.platform ?? ''), NAMES: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc' };

/** "Mod+Shift+Z". Mod is Cmd or Ctrl. Signs are named by what they type, so "?" is "?" on every keyboard. */
export function combo(e: KeyboardEvent): string {
  const sign = e.getModifierState('AltGraph'), key = e.key.length === 1 && e.key > '~' && /^Key/.test(e.code) ? e.code[3] : e.key, letter = /^[a-z]$/i.test(key), name = key === ' ' ? 'Space' : letter ? key.toUpperCase() : key; // letters keep their place on Cyrillic, Greek and other layouts
  return ((e.metaKey || e.ctrlKey) && !sign ? 'Mod+' : '') + (e.altKey && !sign ? 'Alt+' : '') + (e.shiftKey && (letter || name.length > 1) ? 'Shift+' : '') + name;
}
/** ⇧⌘Z on a Mac, Ctrl+Shift+Z elsewhere. */
export function show(combos: string, mac = MAC): string {
  const c = combos.split(' ')[0], key = c.replace(/^(Mod\+)?(Alt\+)?(Shift\+)?/, ''), has = (m: string) => c.includes(m), name = NAMES[key] ?? key;
  return mac ? (has('Alt+') ? '⌥' : '') + (has('Shift+') ? '⇧' : '') + (has('Mod+') ? '⌘' : '') + name : (has('Mod+') ? 'Ctrl+' : '') + (has('Alt+') ? 'Alt+' : '') + (has('Shift+') ? 'Shift+' : '') + name;
}
export const withKey = (label: string, combos?: string) => (combos ? `${label} (${show(combos)})` : label);

/** Runs what a key press is bound to. Typing in a field and keys meant for the focused control are left alone; Esc leaves a field. A run that returns false hands the key back to the browser. */
export function press(e: KeyboardEvent, groups: readonly Group[]) {
  const t = e.target as HTMLElement, c = combo(e); if (e.isComposing) return;
  if (t.matches?.(FIELD) && !/^Mod\+([SEO]|Enter)$/.test(c)) { if (c === 'Escape') { t.blur(); e.preventDefault(); } return; }
  if ((c === 'Enter' && t.closest?.('button,input')) || (/Arrow/.test(c) && t.matches?.('input'))) return;
  const run = groups.flatMap((g) => g[1]).find((r) => r[0].split(' ').includes(c))?.[2]; if (!run) return;
  if (e.repeat && !/Arrow|^Mod\+(Shift\+)?[ZY]$|^[-+=[\]]$/.test(c)) e.preventDefault(); else if (run() !== false) e.preventDefault(); // holding R shouldn't rain boxes
}
