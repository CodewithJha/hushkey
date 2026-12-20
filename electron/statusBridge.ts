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
    const url = req.url ?? '/';
    const body =
      url === '/status' ? source.status() : url === '/summary' ? source.summary() : url === '/health' ? { ok: true } : null;
    if (body === null) {
      res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'not found' }));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body));
  });
  return new Promise((resolve) => {
    server.once('error', () => resolve(null));
    server.listen(port, '127.0.0.1', () => {
      resolve({
        url: 'http://127.0.0.1:' + port,
        close: () => new Promise<void>((r) => server.close(() => r())),
      });
    });
  });
}
