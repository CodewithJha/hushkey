import { describe, expect, it } from 'vitest';
import { SessionLogger } from '../src/engine/sessionLogger';

describe('sessionLogger', () => {
  it('summarises actions, fallbacks and signal episodes', () => {
    const log = new SessionLogger();
    log.record({ kind: 'session_start', at: 1000 });
    log.record({ kind: 'readiness', at: 1100, readiness: 'ready', quality: 'good', reason: 'ok' });
    log.record({ kind: 'action', at: 2000, action: 'NEXT_ITEM', source: 'slow_exhale' });
    log.record({ kind: 'action', at: 3000, action: 'SELECT', source: 'held_blink' });
    log.record({ kind: 'action', at: 4000, action: 'SELECT', source: 'dwell' });
    log.record({ kind: 'suppressed', at: 4100, source: 'double_blink', reason: 'cooldown' });
    log.record({ kind: 'readiness', at: 5000, readiness: 'low_signal', quality: 'low', reason: 'low_confidence' });
    log.record({ kind: 'talking', at: 6000, talking: true });
    log.record({ kind: 'calibration_cancelled', at: 7000 });
    log.record({ kind: 'session_stop', at: 11_000 });
    const s = log.summary();
    expect(s.actions).toBe(3);
    expect(s.fallbacks).toBe(1);
    expect(s.suppressed).toBe(1);
    expect(s.lowSignalEpisodes).toBe(1);
    expect(s.talkingEpisodes).toBe(1);
    expect(s.calibrationsCancelled).toBe(1);
    expect(s.durationMs).toBe(10_000);
    expect(s.bySource).toEqual({ slow_exhale: 1, held_blink: 1, dwell: 1 });
  });

  it('exports JSON and Markdown without raw signals', () => {
    const log = new SessionLogger();
    log.record({ kind: 'session_start', at: 0 });
    log.record({ kind: 'action', at: 1000, action: 'SELECT', source: 'double_blink' });
    const json = log.toJSON(new Date(0));
    expect(json.app).toBe('Hushkey');
    expect(json.privacy).toMatch(/No video/);
    expect(json.events).toHaveLength(2);
    const md = log.toMarkdown(new Date(0));
    expect(md).toContain('# Hushkey session log');
    expect(md).toContain('SELECT via double_blink');
    expect(JSON.stringify(json.events)).not.toMatch(/breathTrace|frame|image|value/i);
  });

  it('caps the number of stored events', () => {
    const log = new SessionLogger(5);
    for (let i = 0; i < 12; i++) log.record({ kind: 'sdk', at: i, status: 'x' });
    expect(log.all()).toHaveLength(5);
    expect(log.all()[0]!.at).toBe(7);
  });
});
