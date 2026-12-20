import { describe, expect, it } from 'vitest';
import { HushkeyController } from '../src/engine/controller';
import { PROFILE, blinkSamples } from './helpers';

describe('controller edge cases', () => {
  it('changes mode and reports it in the status', () => {
    const c = new HushkeyController(() => 0);
    for (const mode of ['phrases', 'media', 'help', 'reading'] as const) {
      c.setMode(mode);
      expect(c.status().mode).toBe(mode);
    }
  });

  it('ignores a caregiver pause for gestures but resumes cleanly', () => {
    let now = 0;
    const c = new HushkeyController(() => now);
    c.start();
    c.setProfile(PROFILE);
    c.setValidation(0);
    c.fallback({ kind: 'caregiver', action: 'PAUSE' });
    const paused: string[] = [];
    for (const b of blinkSamples(2000, 800)) {
      now = b.t;
      paused.push(...c.frame({ receivedAt: b.t, breathConfidence: 80, breathTrace: [], blink: [b], talking: [] }).events.map((e) => e.source));
    }
    expect(paused).toEqual([]);
    expect(c.status().paused).toBe(true);
    c.fallback({ kind: 'caregiver', action: 'RESUME' });
    const resumed: string[] = [];
    for (const b of blinkSamples(6000, 800)) {
      now = b.t;
      resumed.push(...c.frame({ receivedAt: b.t, breathConfidence: 80, breathTrace: [], blink: [b], talking: [] }).events.map((e) => e.source));
    }
    expect(resumed).toEqual(['held_blink']);
  });

  it('reports the SDK status it was given, and stop ends the session', () => {
    const c = new HushkeyController(() => 5);
    c.setSdkStatus({ loaded: true, version: '3.5.0', error: null, keyConfigured: false });
    expect(c.status().sdk).toEqual({ loaded: true, version: '3.5.0', error: null, keyConfigured: false });
    c.start();
    expect(c.status().running).toBe(true);
    c.stop();
    expect(c.status().running).toBe(false);
    expect(c.frame({ receivedAt: 6, breathTrace: [], blink: [], talking: [] }).gated).toBeNull();
  });

  it('keeps the stored profile available', () => {
    const c = new HushkeyController(() => 0);
    expect(c.getProfile()).toBeNull();
    c.setProfile(PROFILE);
    expect(c.getProfile()).toEqual(PROFILE);
    expect(c.status().calibrated).toBe(true);
  });
});
