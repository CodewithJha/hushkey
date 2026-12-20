// build:core — bundles Electron main, preload and the SmartSpectra renderer adapter into dist/.
// The React UI (renderer/) is built separately by build:renderer and copied in afterwards.
import { build } from 'esbuild';
import { copyFile, mkdir, rm } from 'node:fs/promises';

const common = { bundle: true, sourcemap: true, logLevel: 'warning', target: 'es2023' };

await rm('dist/electron', { recursive: true, force: true });
await rm('dist/renderer/smartspectra.js', { force: true });
await rm('dist/renderer/smartspectra.js.map', { force: true });

await Promise.all([
  build({
    ...common,
    entryPoints: ['electron/main.ts'],
    outfile: 'dist/electron/main.js',
    platform: 'node',
    format: 'cjs',
    // The native SmartSpectra runtime (koffi + shared libraries) stays in node_modules.
    packages: 'external',
  }),
  build({
    ...common,
    entryPoints: ['electron/preload.ts'],
    outfile: 'dist/electron/preload.js',
    platform: 'node',
    format: 'cjs',
    // A sandboxed preload can only require('electron'); the SDK preload bridge is inlined.
    external: ['electron'],
  }),
  build({
    ...common,
    entryPoints: ['src/renderer/smartspectra.ts'],
    outfile: 'dist/renderer/smartspectra.js',
    platform: 'browser',
    format: 'iife',
  }),
]);

// Make the adapter available to the Vite dev server / preview of renderer/ as ./smartspectra.js.
await mkdir('renderer/public', { recursive: true });
await copyFile('dist/renderer/smartspectra.js', 'renderer/public/smartspectra.js');
