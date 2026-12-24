import { describe, expect, it } from 'vitest';
import { HushkeyController } from '../src/engine/controller';
import { PROFILE, breathTrace, frame } from './helpers';

describe('controller cancel and stale signal', () => {
  it('cancels calibration and logs the outcome', () => {
    const c = new HushkeyController(() => 1000);
    c.start();
    c.calibrate();
    expect(c.status().calibration.phase).toBe('settling');
    expect(c.status().readiness).toBe('calibrating');
    const s = c.cancelCalibration();
    expect(s.phase).toBe('idle');
    expect(c.status().calibrated).toBe(false);
    expect(c.logger.all().some((e) => e.kind === 'calibration_cancelled')).toBe(true);
  });

  it('restores a previous profile after a cancelled recalibration', () => {
    const c = new HushkeyController(() => 0);
    c.setProfile(PROFILE);
    c.start();
    c.calibrate();
    c.cancelCalibration();
    expect(c.getProfile()).toEqual(PROFILE);
    expect(c.status().calibration.phase).toBe('done');
    expect(c.status().calibrated).toBe(true);
  });

  it('marks the session stale when frames stop arriving', () => {
    let now = 1000;
    const c = new HushkeyController(() => now);
    c.start();
    c.setProfile(PROFILE);
    c.setValidation(0);
    c.frame(frame(1000, { breathTrace: breathTrace(900, 100).slice(0, 3) }));
    expect(c.status().readiness).toBe('ready');
    now = 4000;
    c.tick(now);
    expect(c.status().readiness).toBe('low_signal');
    expect(c.status().reason).toBe('stale');
  });

  it('exposes live gesture timings without raw traces', () => {
    const c = new HushkeyController(() => 0);
    c.setProfile(PROFILE);
    const g = c.status().gesture;
    expect(g.exhaleProgress).toBe(0);
    expect(g.blinkProgress).toBe(0);
    expect(JSON.stringify(g)).not.toMatch(/breathTrace|value/);
  });
});
