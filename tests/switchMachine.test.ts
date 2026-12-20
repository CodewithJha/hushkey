import { beforeEach, describe, expect, it } from 'vitest';
import { SwitchMachine } from '../src/engine/switchMachine';
import type { SwitchEvent, TracePoint } from '../src/engine/types';
import { PROFILE, STEP_MS, blinkSamples, breathTrace, gated } from './helpers';

/** Feeds trace points in packets of 3 samples, as the SDK delivers them. */
function feedTrace(m: SwitchMachine, pts: TracePoint[], extra: Partial<Parameters<typeof gated>[1]> = {}): SwitchEvent[] {
  const out: SwitchEvent[] = [];
  for (let i = 0; i < pts.length; i += 3) {
    const chunk = pts.slice(i, i + 3);
    out.push(...m.push(gated(chunk.at(-1)!.t, { breathTrace: chunk, ...extra })));
  }
  return out;
}

function feedBlink(m: SwitchMachine, startT: number, durationMs: number): SwitchEvent[] {
  const out: SwitchEvent[] = [];
  for (const b of blinkSamples(startT, durationMs)) {
    out.push(...m.push(gated(b.t, { blink: [b] })));
  }
  return out;
}

describe('switchMachine', () => {
  let m: SwitchMachine;
  beforeEach(() => {
    m = new SwitchMachine();
    m.setProfile(PROFILE);
  });

  it('does not advance on normal resting breaths', () => {
    const events = feedTrace(m, breathTrace(0, 16_000, { noise: 0.15 }));
    expect(events).toEqual([]);
  });

  it('emits NEXT_ITEM on a deliberate slow exhale', () => {
    feedTrace(m, breathTrace(0, 8000, { noise: 0.15 }));
    const slow = breathTrace(8000, 8000, { inhaleMs: 1500, exhaleMs: 5500, noise: 0.15 });
    const events = feedTrace(m, slow);
    expect(events.map((e) => [e.action, e.source])).toEqual([['NEXT_ITEM', 'slow_exhale']]);
  });

  it('uses the calibrated exhale direction', () => {
    m.setProfile({ ...PROFILE, exhaleDirection: 'rising' });
    // With exhale falling in the trace, a long falling segment is an inhale here.
    const events = feedTrace(m, breathTrace(0, 9000, { inhaleMs: 1500, exhaleMs: 5500 }));
    expect(events.filter((e) => e.source === 'slow_exhale').length).toBeLessThanOrEqual(1);
    const rising = feedTrace(m, breathTrace(9000, 14_000, { inhaleMs: 5500, exhaleMs: 1500 }));
    expect(rising.some((e) => e.action === 'NEXT_ITEM' && e.source === 'slow_exhale')).toBe(true);
  });

  it('emits SELECT on a held blink', () => {
    const events = feedBlink(m, 1000, 800);
    expect(events.map((e) => [e.action, e.source])).toEqual([['SELECT', 'held_blink']]);
  });

  it('emits SELECT on a double blink within 700 ms', () => {
    expect(feedBlink(m, 1000, 150)).toEqual([]);
    const second = feedBlink(m, 1000 + 450, 150);
    expect(second.map((e) => [e.action, e.source])).toEqual([['SELECT', 'double_blink']]);
  });

  it('ignores a single natural blink and two blinks far apart', () => {
    expect(feedBlink(m, 1000, 150)).toEqual([]);
    expect(m.tick(3000)).toEqual([]);
    expect(feedBlink(m, 4000, 150)).toEqual([]);
    expect(feedBlink(m, 5200, 150)).toEqual([]);
  });

  it('suppresses gestures while talking', () => {
    const held = feedBlink(m, 1000, 900).length;
    expect(held).toBe(1);
    const m2 = new SwitchMachine();
    m2.setProfile(PROFILE);
    const out: SwitchEvent[] = [];
    for (const b of blinkSamples(5000, 900)) {
      out.push(...m2.push(gated(b.t, { blink: [b], talking: true, blinkUsable: false, breathUsable: false, reason: 'talking' })));
    }
    expect(out).toEqual([]);
  });

  it('drops gestures when the signal is low', () => {
    const out: SwitchEvent[] = [];
    for (const b of blinkSamples(1000, 900)) {
      out.push(...m.push(gated(b.t, { blink: [], readiness: 'low_signal', blinkUsable: false, breathUsable: false })));
    }
    expect(out).toEqual([]);
  });

  it('applies a cooldown so one gesture cannot fire twice quickly', () => {
    expect(feedBlink(m, 1000, 800)).toHaveLength(1);
    expect(feedBlink(m, 2100, 800)).toHaveLength(0);
    expect(m.suppressed.some((s) => s.reason === 'cooldown')).toBe(true);
    expect(feedBlink(m, 4000, 800)).toHaveLength(1);
  });

  it('supports dwell, keyboard and caregiver fallbacks', () => {
    expect(m.fallback({ kind: 'dwell', action: 'SELECT' }, 1000)).toEqual([{ action: 'SELECT', source: 'dwell', at: 1000 }]);
    expect(m.fallback({ kind: 'keyboard', action: 'NEXT_ITEM' }, 2000)).toEqual([
      { action: 'NEXT_ITEM', source: 'keyboard', at: 2000 },
    ]);
    expect(m.fallback({ kind: 'caregiver', action: 'BACK' }, 3000)).toEqual([{ action: 'BACK', source: 'caregiver', at: 3000 }]);
  });

  it('debounces repeated fallback input but never blocks the caregiver', () => {
    m.fallback({ kind: 'keyboard', action: 'NEXT_ITEM' }, 1000);
    expect(m.fallback({ kind: 'keyboard', action: 'NEXT_ITEM' }, 1100)).toEqual([]);
    expect(m.fallback({ kind: 'caregiver', action: 'SELECT' }, 1150)).toHaveLength(1);
  });

  it('lets fallbacks work during low signal', () => {
    m.push(gated(500, { readiness: 'low_signal', breathUsable: false, blinkUsable: false }));
    expect(m.fallback({ kind: 'dwell', action: 'SELECT' }, 1000)).toHaveLength(1);
  });

  it('blocks non-caregiver fallbacks while paused', () => {
    m.push(gated(500, { readiness: 'paused' }));
    expect(m.fallback({ kind: 'keyboard', action: 'NEXT_ITEM' }, 1000)).toEqual([]);
    expect(m.fallback({ kind: 'caregiver', action: 'NEXT_ITEM' }, 2000)).toHaveLength(1);
  });

  it('does nothing from gestures before calibration', () => {
    const fresh = new SwitchMachine();
    const events = feedTrace(fresh, breathTrace(0, 8000, { inhaleMs: 1500, exhaleMs: 5500 }));
    expect(events).toEqual([]);
    expect(STEP_MS).toBeGreaterThan(0);
  });
});
