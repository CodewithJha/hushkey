import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Serves ./smartspectra.js during `vite` and `vite preview`.
 * The adapter is produced by the root `build:core` (copied to renderer/public).
 * Before that build it is served as an empty module, so a plain browser never
 * gets a 404; the UI then runs in Keyboard + Dwell Fallback Mode.
 */
function smartSpectraAdapter(): Plugin {
  const serve = (req: { url?: string }, res: { setHeader(k: string, v: string): void; end(b: string): void }, next: () => void) => {
    const url = (req.url ?? '').split('?')[0] ?? '';
    if (!url.endsWith('/smartspectra.js')) return next();
    const candidates = [path.resolve('public/smartspectra.js'), path.resolve('../dist/renderer/smartspectra.js')];
    const file = candidates.find((f) => existsSync(f));
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    res.end(file ? readFileSync(file, 'utf8') : '/* smartspectra.js is produced by "npm run build:core" at the repo root. */\n');
  };
  return {
    name: 'hushkey-smartspectra-adapter',
    configureServer(server) {
      server.middlewares.use(serve);
    },
    configurePreviewServer(server) {
      server.middlewares.use(serve);
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        if (html.includes('src="./smartspectra.js"')) return html;
        return html.replace('</body>', '    <script src="./smartspectra.js"></script>\n  </body>');
      },
    },
  };
}

// Relative base so the built renderer loads from file:// inside Electron
// and from any static path when opened standalone.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), smartSpectraAdapter()],
  build: { outDir: 'dist', sourcemap: false },
});
