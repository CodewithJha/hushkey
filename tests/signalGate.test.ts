import { describe, expect, it } from 'vitest';
import { SignalGate, qualityBand } from '../src/engine/signalGate';
import { breathTrace, frame } from './helpers';

const ready = { calibrated: true, calibrating: false, paused: false, validationCode: 0 };

describe('signalGate', () => {
  it('reports ready and passes stable samples for a good frame', () => {
    const g = new SignalGate();
    const out = g.process(frame(1000, { breathTrace: breathTrace(900, 100).slice(0, 3) }), ready);
    expect(out.readiness).toBe('ready');
    expect(out.breathUsable).toBe(true);
    expect(out.quality).toBe('good');
    expect(out.breathTrace).toHaveLength(3);
  });

  it('drops frames with low breathing confidence', () => {
    const g = new SignalGate();
    const out = g.process(frame(1000, { breathConfidence: 30, breathTrace: breathTrace(900, 100) }), ready);
    expect(out.readiness).toBe('low_signal');
    expect(out.reason).toBe('low_confidence');
    expect(out.breathUsable).toBe(false);
    expect(out.breathTrace).toHaveLength(0);
  });

  it('drops unstable trace samples', () => {
    const g = new SignalGate();
    const trace = breathTrace(900, 100).map((p) => ({ ...p, stable: false }));
    const out = g.process(frame(1000, { breathTrace: trace }), ready);
    expect(out.readiness).toBe('low_signal');
    expect(out.reason).toBe('unstable');
  });

  it('rides out a brief dropout but not a lasting one, and never passes bad samples', () => {
    const g = new SignalGate();
    const bad = (t: number) => frame(t, { breathTrace: [{ t, value: 1, stable: false }] });
    g.process(frame(1000, { breathTrace: [{ t: 1000, value: 1, stable: true }] }), ready);
    expect(g.process(bad(1100), ready)).toMatchObject({ readiness: 'ready', breathUsable: true, breathTrace: [] });
    expect(g.process(bad(1700), ready)).toMatchObject({ readiness: 'low_signal', breathUsable: false });
  });

  it('reports low_signal when the camera validation is not ok', () => {
    const g = new SignalGate();
    const out = g.process(frame(1000, { breathTrace: breathTrace(900, 100) }), { ...ready, validationCode: 1 });
    expect(out.readiness).toBe('low_signal');
    expect(out.reason).toBe('camera_not_ready');
  });

  it('keeps blinks when only the chest is out of frame', () => {
    const g = new SignalGate();
    const blink = [{ t: 1000, detected: false, stable: true }];
    const ctx = { ...ready, validationCode: 7 };
    const out = g.process(frame(1000, { breathTrace: breathTrace(900, 100), blink }), ctx);
    expect(out).toMatchObject({ readiness: 'ready', reason: 'camera_not_ready', blinkUsable: true, breathUsable: false });
    expect(g.readinessWithoutFrame(ctx, 1500).readiness).toBe('ready');
  });

  it('suppresses breath and blink gestures while talking, with a hold', () => {
    const g = new SignalGate();
    const blink = [{ t: 1000, detected: true, stable: true }];
    const out = g.process(
      frame(1000, { breathTrace: breathTrace(900, 100), blink, talking: [{ t: 1000, detected: true, stable: true }] }),
      ready,
    );
    expect(out.talking).toBe(true);
    expect(out.reason).toBe('talking');
    expect(out.breathUsable).toBe(false);
    expect(out.blinkUsable).toBe(false);

    const soon = g.process(frame(1500, { breathTrace: breathTrace(1400, 100), blink }), ready);
    expect(soon.talking).toBe(true);
    const later = g.process(frame(2000, { breathTrace: breathTrace(1900, 100), blink }), ready);
    expect(later.talking).toBe(false);
    expect(later.breathUsable).toBe(true);
  });

  it('reports uncalibrated, calibrating and paused honestly', () => {
    const g = new SignalGate();
    const f = () => frame(1000, { breathTrace: breathTrace(900, 100) });
    expect(g.process(f(), { ...ready, calibrated: false }).readiness).toBe('uncalibrated');
    const cal = g.process(f(), { ...ready, calibrated: false, calibrating: true });
    expect(cal.readiness).toBe('calibrating');
    expect(cal.breathUsable).toBe(true);
    expect(g.process(f(), { ...ready, paused: true }).readiness).toBe('paused');
  });

  it('reports stale signal when frames stop arriving', () => {
    const g = new SignalGate();
    g.process(frame(1000, { breathTrace: breathTrace(900, 100) }), ready);
    expect(g.readinessWithoutFrame(ready, 1500).readiness).toBe('ready');
    expect(g.readinessWithoutFrame(ready, 5000)).toEqual({ readiness: 'low_signal', reason: 'stale' });
  });

  it('keeps talking hold across a short gap and ignores unstable talking when required', () => {
    const g = new SignalGate();
    g.process(frame(1000, { breathTrace: breathTrace(900, 100), talking: [{ t: 1000, detected: true, stable: false }] }), ready);
    const unstable = g.process(frame(1100, { breathTrace: breathTrace(1000, 100) }), ready);
    expect(unstable.talking).toBe(false);
    g.process(frame(1200, { breathTrace: breathTrace(1100, 100), talking: [{ t: 1200, detected: true, stable: true }] }), ready);
    expect(g.process(frame(1800, { breathTrace: breathTrace(1700, 100) }), ready).talking).toBe(true);
  });

  it('maps confidence to quality bands', () => {
    expect(qualityBand(undefined)).toBe('none');
    expect(qualityBand(20)).toBe('low');
    expect(qualityBand(50)).toBe('fair');
    expect(qualityBand(90)).toBe('good');
  });
});
