import { describe, expect, it } from 'vitest';
import { HushkeyController } from '../src/engine/controller';
import { frame, PROFILE, STEP_MS } from './helpers';

const OPEN = 0.3;
const SHUT = 0.12;

/** Runs [openness, durationMs] spans through a calibrated controller and returns what fired. */
function run(spans: [number, number][]) {
  let now = 1000;
  const c = new HushkeyController(() => now);
  c.start();
  c.setProfile(PROFILE);
  const fired: string[] = [];
  for (const [value, ms] of spans) {
    // The SDK flag only marks the start of a closure, however long the eyes stay shut.
    for (let held = 0; held < ms; held += STEP_MS, now += STEP_MS) {
      const flag = { t: now, detected: value === SHUT && held < 150, stable: true };
      const out = c.frame(frame(now, { blink: [flag], eyes: [{ t: now, value, stable: true }] }));
      fired.push(...out.events.map((e) => e.source));
    }
  }
  return fired;
}

describe('held blink from eye openness', () => {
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

  it('still reads a double blink', () => {
    expect(run([[OPEN, 2000], [SHUT, 150], [OPEN, 200], [SHUT, 150], [OPEN, 1000]])).toEqual(['double_blink']);
  });
});
