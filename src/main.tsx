import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { HERE, open } from './editor.ts';
import { listProjects, openLibrary } from './library.ts';
import { blankProject } from './scene.ts';
import './style.css';

const root = createRoot(document.getElementById('root')!);
try {
  await openLibrary();
  const all = await listProjects();
  await open(all.find((p) => p.id === sessionStorage.getItem(HERE)) ?? blankProject());
  root.render(<App />);
} catch (e) {
  console.error(e);
  root.render(<p className="fatal">Your browser is blocking local storage, so projects can’t be saved. Allow site data for this page, or leave private browsing, then reload.</p>);
}
// Once built, the app installs itself for offline use. While developing, a stored copy would only get in the way.
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then((r) => { if (!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData) r.active?.postMessage('cats'); }).catch(console.error);
