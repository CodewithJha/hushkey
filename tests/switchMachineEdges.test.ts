import { describe, expect, it } from 'vitest';
import { MIN_BLINK_MS, SwitchMachine } from '../src/engine/switchMachine';
import type { SwitchEvent } from '../src/engine/types';
import { PROFILE, blinkSamples, gated } from './helpers';

function feedBlink(m: SwitchMachine, startT: number, durationMs: number): SwitchEvent[] {
  const out: SwitchEvent[] = [];
  for (const b of blinkSamples(startT, durationMs)) out.push(...m.push(gated(b.t, { blink: [b] })));
  return out;
}

describe('switchMachine edge cases', () => {
  it('ignores blinks shorter than the noise floor', () => {
    const m = new SwitchMachine();
    m.setProfile(PROFILE);
    expect(MIN_BLINK_MS).toBe(40);
    // Two 33 ms closures close together must not form a double blink.
    feedBlink(m, 1000, 20);
    feedBlink(m, 1200, 20);
    expect(feedBlink(m, 1300, 20)).toEqual([]);
    expect(m.tick(4000)).toEqual([]);
  });

  it('drops a half-finished double blink when the signal goes low', () => {
    const m = new SwitchMachine();
    m.setProfile(PROFILE);
    feedBlink(m, 1000, 150);
    m.push(gated(1300, { readiness: 'low_signal', blinkUsable: false, breathUsable: false }));
    // The blink after the gap is a fresh first blink, not the second of a double.
    expect(feedBlink(m, 1400, 150)).toEqual([]);
  });

  it('drops a half-finished double blink when calibration changes', () => {
    const m = new SwitchMachine();
    m.setProfile(PROFILE);
    feedBlink(m, 1000, 150);
    m.setProfile({ ...PROFILE, createdAt: 1 });
    expect(feedBlink(m, 1400, 150)).toEqual([]);
  });

  it('respects a personal held-blink threshold longer than the minimum', () => {
    const m = new SwitchMachine();
    m.setProfile({ ...PROFILE, heldBlinkMs: 1200 });
    expect(feedBlink(m, 1000, 900)).toEqual([]);
    expect(feedBlink(m, 4000, 1400).map((e) => e.source)).toEqual(['held_blink']);
  });

  it('lets a paused keyboard user resume, and keeps PAUSE/RESUME from the caregiver working', () => {
    const m = new SwitchMachine();
    m.setProfile(PROFILE);
    m.push(gated(500, { readiness: 'paused' }));
    expect(m.fallback({ kind: 'caregiver', action: 'RESUME' }, 1000)).toHaveLength(1);
    m.push(gated(2000, { readiness: 'paused' }));
    expect(m.fallback({ kind: 'keyboard', action: 'RESUME' }, 3000)).toHaveLength(1);
  });

  it('starts a fresh cooldown after a fallback action', () => {
    const m = new SwitchMachine();
    m.setProfile(PROFILE);
    m.fallback({ kind: 'dwell', action: 'NEXT_ITEM' }, 1000);
    expect(feedBlink(m, 1300, 800)).toEqual([]);
    expect(feedBlink(m, 4000, 800)).toHaveLength(1);
  });
});
