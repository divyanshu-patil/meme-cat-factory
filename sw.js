// Keeps the app working without a connection. `vite build` puts the list of files in place of FILES; see vite.config.ts.
const files = FILES, CACHE = 'meme-cat-factory', PAGE = 'index.html', here = (f) => new URL(f, registration.scope).href;
const known = new Set(files.map(here)), big = (f) => /\.(png|webp|jpe?g)$/.test(f) && f.startsWith('assets/');
const missing = async (c, l) => { const have = new Set((await c.keys()).map((r) => r.url)); return l.map(here).filter((u) => !have.has(u)); };

// File names under assets/ change with their content, so what is there never goes stale. The page goes in last, once everything it needs is there.
addEventListener('install', (e) => e.waitUntil((async () => {
  const c = await caches.open(CACHE); await c.addAll(await missing(c, files.filter((f) => f.startsWith('assets/') && !big(f))));
  await c.addAll(files.filter((f) => !f.startsWith('assets/') && f !== PAGE).map((f) => new Request(here(f), { cache: 'reload' }))); await c.add(new Request(here(PAGE), { cache: 'reload' }));
})()));
// Only this app's own cache is touched, and only files this version no longer uses.
addEventListener('activate', (e) => e.waitUntil((async () => { const c = await caches.open(CACHE); for (const r of await c.keys()) if (!known.has(r.url)) await c.delete(r); await clients.claim(); })()));
// The cat pictures are large, so they come after the app is up and running.
addEventListener('message', (e) => { if (e.data === 'cats') e.waitUntil((async () => { const c = await caches.open(CACHE); for (const u of await missing(c, files.filter(big))) await c.add(u).catch(() => {}); })()); });
addEventListener('fetch', (e) => {
  const { request: r } = e; if (r.method !== 'GET') return;
  if (r.mode === 'navigate') { e.respondWith(fetch(r).catch(async () => (await caches.match(here(PAGE))) ?? Response.error())); return; }
  if (known.has(r.url)) e.respondWith((async () => { const c = await caches.open(CACHE), hit = await c.match(r.url); if (hit) return hit; const got = await fetch(r); if (got.ok) e.waitUntil(c.put(r.url, got.clone())); return got; })());
});
