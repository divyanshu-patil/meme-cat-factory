import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { open } from './editor.ts';
import { lib, listProjects, openLibrary } from './library.ts';
import { TEMPLATES } from './scene.ts';
import './style.css';

const root = createRoot(document.getElementById('root')!);
try {
  await openLibrary();
  const all = await listProjects();
  await open(all.find((p) => p.id === lib.prefs.last) ?? all[0] ?? TEMPLATES[7].make());
  root.render(<App />);
} catch (e) {
  console.error(e);
  root.render(<p className="fatal">Your browser is blocking local storage, so projects can’t be saved. Allow site data for this page, or leave private browsing, then reload.</p>);
}
