import { describe, expect, it } from 'vitest';
import { Calibration, median } from '../src/engine/calibration';
import { SignalGate } from '../src/engine/signalGate';
import type { SignalFrame } from '../src/engine/types';
import { STEP_MS, blinkSamples, breathTrace } from './helpers';

function run(exhaleRising: boolean) {
  let clock = 0;
  const cal = new Calibration(() => clock);
  const gate = new SignalGate();
  cal.start();

  // Rest: 15 s of normal breathing (1.5 s in, 2.5 s out) with natural blinks.
  const rest = breathTrace(0, 15_000, { exhaleRising, noise: 0.15 });
  const blinks = [...blinkSamples(3000, 150), ...blinkSamples(8000, 170), ...blinkSamples(12_000, 130)];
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

  // Prompt: inhale 1.5 s, then one slow 5 s exhale, then inhale.
  const prompt = breathTrace(15_000, 8_000, { inhaleMs: 1500, exhaleMs: 5000, exhaleRising, noise: 0.15 });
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
  clock = 23_000;
  return cal.tick(23_000);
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

  it('learns the opposite exhale direction when the trace rises while breathing out', () => {
    const s = run(true);
    expect(s.phase).toBe('done');
    expect(s.profile!.exhaleDirection).toBe('rising');
  });

  it('fails honestly when no clear breaths are seen', () => {
    const cal = new Calibration(() => 0);
    cal.start();
    const s = cal.tick(15_000);
    expect(s.phase).toBe('failed');
    expect(s.failure).toMatch(/breaths/);
  });

  it('reports progress during the rest phase', () => {
    let clock = 0;
    const cal = new Calibration(() => clock);
    cal.start();
    clock = 7500;
    const s = cal.tick(7500);
    expect(s.phase).toBe('rest');
    expect(s.progress).toBeCloseTo(0.5, 2);
  });

  it('computes medians', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});
