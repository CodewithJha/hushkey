import { describe, expect, it } from 'vitest';
import { HushkeyController } from '../src/engine/controller';
import { blinkSamples } from './helpers';
import { PROFILE } from './helpers';

describe('controller', () => {
  it('starts uncalibrated, accepts fallbacks, and logs actions', () => {
    const c = new HushkeyController(() => 1000);
    expect(c.status().readiness).toBe('uncalibrated');
    c.start();
    const out = c.fallback({ kind: 'keyboard', action: 'NEXT_ITEM' });
    expect(out.events).toHaveLength(1);
    expect(c.logger.summary().fallbacks).toBe(1);
  });

  it('pauses and resumes through fallbacks', () => {
    const c = new HushkeyController(() => 1000);
    c.start();
    c.setProfile(PROFILE);
    c.fallback({ kind: 'caregiver', action: 'PAUSE' });
    expect(c.status().readiness).toBe('paused');
    c.fallback({ kind: 'caregiver', action: 'RESUME' });
    expect(c.status().paused).toBe(false);
  });

  it('turns a held blink into SELECT once calibrated', () => {
    let now = 0;
    const c = new HushkeyController(() => now);
    c.start();
    c.setProfile(PROFILE);
    c.setValidation(0);
    const events = [];
    for (const b of blinkSamples(2000, 800)) {
      now = b.t;
      events.push(...c.frame({ receivedAt: b.t, breathConfidence: 80, breathTrace: [], blink: [b], talking: [] }).events);
    }
    expect(events.map((e) => e.source)).toEqual(['held_blink']);
  });

  it('ignores frames while stopped', () => {
    const c = new HushkeyController(() => 0);
    const out = c.frame({ receivedAt: 1, breathTrace: [], blink: [], talking: [] });
    expect(out.gated).toBeNull();
  });

  it('forgets a half-finished eye closure across a stop, so no false Back follows', () => {
    let now = 0;
    const c = new HushkeyController(() => now);
    c.setProfile(PROFILE);
    const push = (t: number, detected: boolean) => {
      now = t;
      return c.frame({ receivedAt: t, breathConfidence: 80, breathTrace: [], blink: [{ t, detected, stable: true }], talking: [] }).events;
    };
    c.start();
    push(1000, false);
    push(1100, true);
    c.stop();
    now = 60_000;
    c.start();
    expect([...push(60_000, false), ...push(60_100, false)]).toEqual([]);
  });
});
