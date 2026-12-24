import http from 'node:http';
import { describe, expect, it } from 'vitest';
import { startStatusBridge } from '../electron/statusBridge';
import type { EngineStatus } from '../src/engine/controller';
import type { SessionSummary } from '../src/engine/sessionLogger';

const status = {
  running: true,
  paused: false,
  readiness: 'ready',
  quality: 'good',
  reason: 'ok',
  talking: false,
  mode: 'reading',
  calibration: { phase: 'done', progress: 1, message: 'Calibration complete.' },
  calibrated: true,
  sdk: { loaded: true, version: '3.5.0', error: null, keyConfigured: true },
  gesture: {
    exhaleMs: 0,
    exhaleTargetMs: 4000,
    exhaleProgress: 0,
    blinkHeldMs: 0,
    blinkTargetMs: 600,
    blinkProgress: 0,
    backTargetMs: 2000,
    pendingDouble: false,
  },
} as EngineStatus;

const summary = {
  startedAt: 1,
  endedAt: null,
  durationMs: 10,
  actions: 0,
  bySource: {},
  byAction: {},
  fallbacks: 0,
  suppressed: 0,
  readinessChanges: 0,
  lowSignalEpisodes: 0,
  talkingEpisodes: 0,
  calibrationsCompleted: 0,
  calibrationsFailed: 0,
  calibrationsCancelled: 0,
} as SessionSummary;

describe('statusBridge', () => {
  it('serves health, status and summary on loopback and hides unknown routes', async () => {
    const bridge = await startStatusBridge({ status: () => status, summary: () => summary }, 0);
    expect(bridge).not.toBeNull();
    const base = bridge!.url;
    const health = await fetch(base + '/health');
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true });

    const st = await fetch(base + '/status?from=judge');
    expect(st.status).toBe(200);
    const body = (await st.json()) as EngineStatus;
    expect(body.readiness).toBe('ready');
    expect(JSON.stringify(body)).not.toMatch(/breathTrace|image|video/i);

    const sum = await fetch(base + '/summary');
    expect(sum.status).toBe(200);

    const missing = await fetch(base + '/frames');
    expect(missing.status).toBe(404);

    const post = await fetch(base + '/status', { method: 'POST' });
    expect(post.status).toBe(405);

    const rebound = await new Promise<number>((resolve) => {
      http.get(base + '/status', { headers: { host: 'attacker.example' } }, (res) => resolve(res.statusCode!));
    });
    expect(rebound).toBe(403);

    await bridge!.close();
  });
});
