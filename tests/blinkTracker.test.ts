import { describe, expect, it } from 'vitest';
import { BlinkTracker } from '../src/engine/blinkTracker';

describe('blinkTracker', () => {
  it('emits a blink when the eyes reopen', () => {
    const t = new BlinkTracker();
    expect(t.push({ t: 0, detected: true, stable: true })).toBeNull();
    expect(t.closed).toBe(true);
    expect(t.heldFor(200)).toBe(200);
    const ev = t.push({ t: 180, detected: false, stable: true });
    expect(ev).toEqual({ startT: 0, endT: 180, durationMs: 180 });
    expect(t.closed).toBe(false);
  });

  it('ignores samples that go backwards in time', () => {
    const t = new BlinkTracker();
    t.push({ t: 100, detected: true, stable: true });
    expect(t.push({ t: 50, detected: false, stable: true })).toBeNull();
    expect(t.closed).toBe(true);
  });

  it('reset drops an in-progress closure', () => {
    const t = new BlinkTracker();
    t.push({ t: 0, detected: true, stable: true });
    t.reset();
    expect(t.closed).toBe(false);
    expect(t.heldFor(100)).toBeNull();
  });
});
