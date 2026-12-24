import { describe, expect, it } from 'vitest';
import { Calibration, SETTLE_TIMEOUT_MS, median } from '../src/engine/calibration';
import { SignalGate } from '../src/engine/signalGate';
import type { SignalFrame } from '../src/engine/types';
import { STEP_MS, blinkSamples, breathTrace, gated } from './helpers';

function run(exhaleRising: boolean, blinkMs = 150) {
  let clock = 0;
  const cal = new Calibration(() => clock);
  const gate = new SignalGate();
  cal.start();

  // Settling: the breathing reading becomes trustworthy.
  for (const t of [-4000, -500]) {
    clock = t;
    cal.push(gate.process({ receivedAt: t, breathConfidence: 85, breathTrace: [{ t, value: 0, stable: true }], blink: [], talking: [] },
      { calibrated: false, calibrating: true, paused: false, validationCode: 0 }));
  }
  clock = 0;
  expect(cal.tick(0).phase).toBe('rest');
  gate.reset();

  // Rest: 15 s of normal breathing (1.5 s in, 2.5 s out) with natural blinks.
  const rest = breathTrace(0, 15_000, { exhaleRising, noise: 0.15 });
  const blinks = [...blinkSamples(3000, blinkMs), ...blinkSamples(8000, blinkMs + 20), ...blinkSamples(12_000, blinkMs - 20)];
  for (let i = 0; i < rest.length; i += 3) {
    const chunk = rest.slice(i, i + 3);
    const t = chunk.at(-1)!.t;
    clock = t;
    const f: SignalFrame = {
      receivedAt: t,
      breathConfidence: 85,
      breathTrace: chunk,
      blink: blinks.filter((b) => b.t > t - 3 * STEP_MS && b.t <= t),
      talking: [],
    };
    cal.push(gate.process(f, { calibrated: false, calibrating: true, paused: false, validationCode: 0 }));
  }
  clock = 15_000;
  const afterRest = cal.tick(15_000);
  expect(afterRest.phase).toBe('prompt_slow_exhale');

  // Prompt: two slow 5 s exhales, each after a 1.5 s breath in.
  const prompt = breathTrace(15_000, 15_000, { inhaleMs: 1500, exhaleMs: 5000, exhaleRising, noise: 0.15 });
  for (let i = 0; i < prompt.length; i += 3) {
    const chunk = prompt.slice(i, i + 3);
    const t = chunk.at(-1)!.t;
    clock = t;
    cal.push(
      gate.process(
        { receivedAt: t, breathConfidence: 85, breathTrace: chunk, blink: [], talking: [] },
        { calibrated: false, calibrating: true, paused: false, validationCode: 0 },
      ),
    );
  }
  clock = 30_000;
  return cal.tick(30_000);
}

describe('calibration', () => {
  it('learns resting cycle, exhale direction and thresholds (exhale = falling trace)', () => {
    const s = run(false);
    expect(s.phase).toBe('done');
    const p = s.profile!;
    expect(p.exhaleDirection).toBe('falling');
    expect(p.restingCycleMs).toBeGreaterThan(3400);
    expect(p.restingCycleMs).toBeLessThan(4600);
    expect(p.restingExhaleMs).toBeGreaterThan(1800);
    expect(p.restingExhaleMs).toBeLessThan(3000);
    expect(p.deliberateExhaleMs).toBeGreaterThan(p.restingExhaleMs);
    expect(p.deliberateExhaleMs).toBeLessThan(5000);
    expect(p.naturalBlinkMs).toBeGreaterThanOrEqual(100);
    expect(p.naturalBlinkMs).toBeLessThanOrEqual(220);
    expect(p.heldBlinkMs).toBeGreaterThanOrEqual(600);
  });

  it('asks for a held blink of 2.5 natural blinks', () => {
    const p = run(false, 300).profile!;
    expect(p.naturalBlinkMs).toBeGreaterThan(250);
    expect(p.heldBlinkMs).toBe(Math.round(p.naturalBlinkMs * 2.5));
  });

  it('learns the opposite exhale direction when the trace rises while breathing out', () => {
    const s = run(true);
    expect(s.phase).toBe('done');
    expect(s.profile!.exhaleDirection).toBe('rising');
  });

  it('waits past 30 s for the breathing reading, then fails honestly', () => {
    const cal = new Calibration(() => 0);
    cal.start();
    expect(cal.tick(40_000).phase).toBe('settling');
    const s = cal.tick(SETTLE_TIMEOUT_MS);
    expect(s.phase).toBe('failed');
    expect(s.failure).toMatch(/breathing could not be read/i);
  });

  it('offers a blink-only profile when breathing cannot be read', () => {
    const cal = new Calibration(() => 1);
    cal.start();
    cal.tick(SETTLE_TIMEOUT_MS + 1);
    const s = cal.blinkOnly();
    expect(s.phase).toBe('done');
    expect(s.profile).toMatchObject({ blinkOnly: true, heldBlinkMs: 600 });
  });

  // From a real session: the breath in between ran a shade longer than the average of the two breaths out.
  it('accepts two matching slow breaths out when the breath in between was long too', () => {
    const cal = new Calibration(() => 0);
    cal.start();
    for (const t of [-4000, -500]) cal.push(gated(t, { breathTrace: [{ t, value: 0, stable: true }] }));
    cal.tick(0);
    cal.push(gated(15_000 - STEP_MS, { breathTrace: breathTrace(0, 15_000, { inhaleMs: 1500, exhaleMs: 1500 }) }));
    cal.tick(15_000);
    let t = 15_000;
    let from = 0;
    for (const [to, ms] of [[10, 1500], [0, 4200], [10, 3500], [0, 2600], [10, 1000]] as const) {
      const points = [];
      for (let e = 0; e < ms; e += STEP_MS) points.push({ t: t + e, value: from + ((to - from) * e) / ms, stable: true });
      t += ms;
      from = to;
      cal.push(gated(t, { breathTrace: points }));
    }
    const s = cal.tick(45_000);
    expect(s.phase).toBe('done');
    expect(s.profile!.exhaleDirection).toBe('falling');
  });

  it('computes medians', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});
