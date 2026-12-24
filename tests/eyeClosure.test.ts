import { describe, expect, it } from 'vitest';
import { HushkeyController } from '../src/engine/controller';
import { frame, PROFILE, STEP_MS } from './helpers';

const OPEN = 0.3;
const SHUT = 0.12;

/**
 * Runs [openness, durationMs] spans through a calibrated controller and returns what fired.
 * `breath` adds what the live SDK sends while its breathing verdict is still unstable:
 * unstable trace samples, and packets that carry only breathing. `lag` is the delay
 * between a sample's SDK timestamp and its arrival.
 */
function run(spans: [number, number][], { breath = false, lag = 0 } = {}) {
  let now = 1000;
  const c = new HushkeyController(() => now + lag);
  c.start();
  c.setProfile(PROFILE);
  const fired: string[] = [];
  let i = 0;
  for (const [value, ms] of spans) {
    // The SDK flag only marks the start of a closure, however long the eyes stay shut.
    for (let held = 0; held < ms; held += STEP_MS, now += STEP_MS, i++) {
      const flag = { t: now, detected: value === SHUT && held < 150, stable: true };
      const breathTrace = breath ? [{ t: now, value: 1, stable: false }] : [];
      const packets = [frame(now + lag, { blink: [flag], eyes: [{ t: now, value, stable: true }], breathTrace })];
      if (breath && i % 3 === 0) packets.push(frame(now + lag, { breathTrace }));
      for (const p of packets) fired.push(...c.frame(p).events.map((e) => e.source));
    }
  }
  return fired;
}

describe('held blink from eye openness', () => {
  it('goes back, and selects nothing, when the eyes stay shut', () => {
    expect(run([[OPEN, 2000], [SHUT, 4000], [OPEN, 1000]])).toEqual(['long_blink']);
  });

  it('selects when the eyes stay shut, though the SDK flag has already cleared', () => {
    expect(run([[OPEN, 2000], [SHUT, 900], [OPEN, 1000]])).toEqual(['held_blink']);
  });

  it('ignores a natural blink', () => {
    expect(run([[OPEN, 2000], [SHUT, 150], [OPEN, 1500]])).toEqual([]);
  });

  it('keeps one hold through a flickering lid', () => {
    const half = OPEN * 0.75; // above the closing threshold, below the reopening one
    expect(run([[OPEN, 2000], [SHUT, 300], [half, STEP_MS], [SHUT, 600], [OPEN, 1000]])).toEqual(['held_blink']);
  });

  it('selects while the breathing signal is still unstable', () => {
    expect(run([[OPEN, 2000], [SHUT, 900], [OPEN, 1000]], { breath: true })).toEqual(['held_blink']);
  });

  it('times blinks by the samples, not by when they arrive', () => {
    const late = { breath: false, lag: 900 };
    expect(run([[OPEN, 2000], [SHUT, 150], [OPEN, 1500]], late)).toEqual([]);
    expect(run([[OPEN, 2000], [SHUT, 150], [OPEN, 200], [SHUT, 150], [OPEN, 1000]], late)).toEqual(['double_blink']);
  });

  it('ignores late breath-only packets while the eyes are briefly shut', () => {
    expect(run([[OPEN, 2000], [SHUT, 150], [OPEN, 1500]], { breath: true, lag: 900 })).toEqual([]);
  });

  it('still reads a double blink', () => {
    expect(run([[OPEN, 2000], [SHUT, 150], [OPEN, 200], [SHUT, 150], [OPEN, 1000]])).toEqual(['double_blink']);
  });
});
