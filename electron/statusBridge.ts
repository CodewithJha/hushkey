/**
 * Local status bridge: a read-only HTTP endpoint bound to 127.0.0.1 that
 * exposes the current engine status and session summary as JSON, for
 * caregiver tools or judges inspecting the running app. It never serves
 * video, frames or raw signals, and it is not reachable from other machines.
 */
import http from 'node:http';
import type { EngineStatus } from '../src/engine/controller';
import type { SessionSummary } from '../src/engine/sessionLogger';

export interface StatusBridgeSource {
  status(): EngineStatus;
  summary(): SessionSummary;
}

export async function startStatusBridge(
  source: StatusBridgeSource,
  port = 47831,
): Promise<{ url: string; close(): Promise<void> } | null> {
  const server = http.createServer((req, res) => {
    if (req.method !== 'GET') {
      res.writeHead(405).end();
      return;
    }
    // A web page that rebinds its own domain to 127.0.0.1 still sends that domain as Host.
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? '')) {
      res.writeHead(403).end();
      return;
    }
    const path = (req.url ?? '/').split('?')[0] ?? '/';
    const body =
      path === '/status' ? source.status() : path === '/summary' ? source.summary() : path === '/health' ? { ok: true } : null;
    if (body === null) {
      res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'not found' }));
      return;
    }
    res
      .writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      })
      .end(JSON.stringify(body));
  });
  return new Promise((resolve) => {
    server.once('error', () => resolve(null));
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address();
      const bound = typeof addr === 'object' && addr ? addr.port : port;
      resolve({
        url: 'http://127.0.0.1:' + bound,
        close: () => new Promise<void>((r) => server.close(() => r())),
      });
    });
  });
}
