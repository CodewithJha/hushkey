// build:renderer step 2 — copies renderer/dist/* into dist/renderer/ without removing
// dist/renderer/smartspectra.js (written by build:core). Stale UI assets from an
// earlier build are removed first; smartspectra.* is always kept.
import { cp, mkdir, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';

const src = path.resolve('renderer/dist');
const dest = path.resolve('dist/renderer');
const keep = (name) => name.startsWith('smartspectra.');

try {
  if (!(await stat(path.join(src, 'index.html'))).isFile()) throw new Error('missing');
} catch {
  console.error('renderer/dist/index.html not found; run the renderer build first.');
  process.exit(1);
}

await mkdir(dest, { recursive: true });
for (const name of await readdir(dest)) {
  if (!keep(name)) await rm(path.join(dest, name), { recursive: true, force: true });
}
for (const name of await readdir(src)) {
  // The UI's own copy of the adapter (from renderer/public) never replaces the core build output.
  if (keep(name) && (await readdir(dest)).includes(name)) continue;
  await cp(path.join(src, name), path.join(dest, name), { recursive: true });
}
console.log('Copied renderer/dist -> dist/renderer (kept ' + (await readdir(dest)).filter(keep).join(', ') + ')');
