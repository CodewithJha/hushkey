import { describe, expect, it } from 'vitest';
import { Calibration } from '../src/engine/calibration';
import { PROFILE } from './helpers';

describe('calibration cancel', () => {
  it('returns to idle when cancelled before any profile exists', () => {
    const cal = new Calibration(() => 0);
    cal.start();
    expect(cal.currentPhase).toBe('settling');
    const s = cal.cancel();
    expect(s.phase).toBe('idle');
    expect(cal.currentPhase).toBe('idle');
  });

  it('restores the last completed profile when a later calibration is cancelled', () => {
    const cal = new Calibration(() => 0);
    cal.adopt(PROFILE);
    expect(cal.status().phase).toBe('done');
    cal.start();
    expect(cal.currentPhase).toBe('settling');
    const s = cal.cancel();
    expect(s.phase).toBe('done');
    expect(s.profile).toEqual(PROFILE);
  });

  it('clears a failed calibration back to idle when nothing was saved', () => {
    const cal = new Calibration(() => 0);
    cal.start();
    const failed = cal.tick(75_000);
    expect(failed.phase).toBe('failed');
    expect(cal.cancel().phase).toBe('idle');
  });

  it('is a no-op when calibration is already idle', () => {
    const cal = new Calibration(() => 0);
    expect(cal.cancel().phase).toBe('idle');
  });
});
