import { readFileSync, readdirSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { type Plugin, defineConfig } from 'vite';

/** Writes the offline worker with the list of everything that was built. */
const offline: Plugin = { name: 'offline', apply: 'build', enforce: 'post', generateBundle(_, bundle) {
  const files = [...new Set(['index.html', ...Object.keys(bundle), ...readdirSync('public').filter((f) => !f.startsWith('.'))])].sort();
  this.emitFile({ type: 'asset', fileName: 'sw.js', source: readFileSync('sw.js', 'utf8').replace('= FILES', () => `= ${JSON.stringify(files)}`) });
} };
export default defineConfig({ plugins: [react(), offline], base: './', build: { target: 'es2022' }, worker: { format: 'es' } });
