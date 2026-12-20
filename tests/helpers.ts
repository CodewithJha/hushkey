import type { CalibrationProfile } from '../src/engine/calibration';
import type { GatedFrame, SignalFrame } from '../src/engine/types';

export const STEP_MS = 1000 / 30;

export interface BreathOptions {
  inhaleMs?: number;
  exhaleMs?: number;
  amplitude?: number;
  /** true: trace rises while breathing out. */
  exhaleRising?: boolean;
  noise?: number;
}

/** Deterministic pseudo-random noise in [-1, 1]. */
function noiseAt(i: number): number {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

/**
 * Synthetic chest-trace samples for engine unit tests (piecewise-linear
 * inhale/exhale ramps). Test input only; never used by the app.
 */
export function breathTrace(startT: number, durationMs: number, o: BreathOptions = {}, offset = 0) {
  const inhale = o.inhaleMs ?? 1500;
  const exhale = o.exhaleMs ?? 2500;
  const amp = o.amplitude ?? 10;
  const cycle = inhale + exhale;
  const pts = [];
  let i = 0;
  for (let t = startT; t < startT + durationMs; t += STEP_MS, i++) {
    const phase = (t - startT) % cycle;
    // level 0 at start of inhale, 1 at end of inhale
    const level = phase < inhale ? phase / inhale : 1 - (phase - inhale) / exhale;
    const out = o.exhaleRising ? 1 - level : level;
    pts.push({ t, value: offset + out * amp + (o.noise ?? 0) * noiseAt(i), stable: true });
  }
  return pts;
}

export function frame(receivedAt: number, partial: Partial<SignalFrame> = {}): SignalFrame {
  return { receivedAt, breathConfidence: 80, breathTrace: [], blink: [], talking: [], ...partial };
}

export function gated(receivedAt: number, partial: Partial<GatedFrame> = {}): GatedFrame {
  return {
    receivedAt,
    readiness: 'ready',
    quality: 'good',
    breathUsable: true,
    blinkUsable: true,
    talking: false,
    reason: 'ok',
    breathTrace: [],
    blink: [],
    ...partial,
  };
}

/** Blink detection samples: eyes closed from startT for durationMs. */
export function blinkSamples(startT: number, durationMs: number) {
  const pts = [];
  for (let t = startT; t < startT + durationMs; t += STEP_MS) pts.push({ t, detected: true, stable: true });
  pts.push({ t: startT + durationMs, detected: false, stable: true });
  return pts;
}

export const PROFILE: CalibrationProfile = {
  version: 1,
  createdAt: 0,
  restingCycleMs: 4000,
  restingExhaleMs: 2500,
  breathAmplitude: 10,
  exhaleDirection: 'falling',
  slowExhaleMs: 5000,
  deliberateExhaleMs: 4000,
  naturalBlinkMs: 150,
  heldBlinkMs: 600,
  restSamples: 450,
  blinkSamples: 4,
};
