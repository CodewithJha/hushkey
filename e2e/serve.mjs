/**
 * Tiny static file server for the built renderer and showcase site.
 * Usage: node e2e/serve.mjs <renderer|site> <port>
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const kind = process.argv[2];
const port = Number(process.argv[3] ?? (kind === 'site' ? 4174 : 4173));

if (kind !== 'renderer' && kind !== 'site') {
  console.error('Usage: node e2e/serve.mjs <renderer|site> <port>');
  process.exit(1);
}

const mounts =
  kind === 'renderer'
    ? [{ prefix: '/', dir: path.join(rootDir, 'dist/renderer') }]
    : [
        { prefix: '/hushkey', dir: path.join(rootDir, 'site/dist') },
        { prefix: '/', dir: path.join(rootDir, 'site/dist') },
      ];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

function safeJoin(dir, rel) {
  const resolved = path.resolve(dir, rel);
  if (!resolved.startsWith(dir)) return null;
  return resolved;
}

function resolveFile(urlPath) {
  const clean = decodeURIComponent(urlPath.split('?')[0] ?? '/');
  for (const mount of mounts) {
    if (mount.prefix !== '/' && clean !== mount.prefix && !clean.startsWith(mount.prefix + '/')) continue;
    const rel = mount.prefix === '/' ? clean.replace(/^\//, '') : clean.slice(mount.prefix.length).replace(/^\//, '');
    const candidate = safeJoin(mount.dir, rel || 'index.html');
    if (!candidate) continue;
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
    const index = safeJoin(mount.dir, path.join(rel, 'index.html'));
    if (index && existsSync(index) && statSync(index).isFile()) return index;
    if (!path.extname(rel)) {
      const spa = safeJoin(mount.dir, 'index.html');
      if (spa && existsSync(spa)) return spa;
    }
  }
  return null;
}

const server = createServer((req, res) => {
  const file = resolveFile(req.url ?? '/');
  if (!file) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  const type = MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  createReadStream(file).pipe(res);
});

server.listen(port, '127.0.0.1', () => {
  console.log(kind + ' static server on http://127.0.0.1:' + port);
});
