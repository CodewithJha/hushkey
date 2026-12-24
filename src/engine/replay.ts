/**
 * Recording format and replay. A recording is one JSON object per line: every
 * input the engine received, with the time it arrived. It holds derived numbers
 * only (chest trace, eye openness, detector flags), never video or images.
 */
import { BlinkTracker } from './blinkTracker';
import { HushkeyController, type EngineInput } from './controller';
import { median } from './calibration';
import type { SwitchEvent } from './types';

export interface ReplayResult {
  events: SwitchEvent[];
  seconds: number;
  frames: number;
  /** Share of frames (0..1) on which each signal could drive gestures. */
  breathUsable: number;
  blinkUsable: number;
  medianConfidence: number | null;
  /** Share of frames (0..1) per gate reason, to see what held the signal back. */
  reasons: Record<string, number>;
  /** Length of every eye closure the engine saw, ms. */
  closuresMs: number[];
  suppressed: string[];
  calibrations: string[];
}

const TICK_MS = 100;

export function parseRecording(text: string): EngineInput[] {
  return text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as EngineInput);
}

/** Runs one input through the controller, as the app did when it arrived. */
export function applyInput(c: HushkeyController, input: EngineInput): SwitchEvent[] {
  switch (input.kind) {
    case 'start':
      c.setProfile(input.profile);
      if (input.validation !== undefined) c.setValidation(input.validation);
      c.start();
      return [];
    case 'stop':
      c.stop();
      return [];
    case 'calibrate':
      c.calibrate(input.blinkOnly);
      return [];
    case 'cancel':
      c.cancelCalibration();
      return [];
    case 'validation':
      c.setValidation(input.code);
      return [];
    case 'fallback':
      return c.fallback(input.input).events;
    case 'frame':
      return c.frame(input.frame).events;
  }
}

export function replay(inputs: EngineInput[]): ReplayResult {
  let now = inputs[0]?.t ?? 0;
  const c = new HushkeyController(() => now);
  const events: SwitchEvent[] = [];
  const closures = new BlinkTracker();
  const closuresMs: number[] = [];
  const confidences: number[] = [];
  const reasons: Record<string, number> = {};
  let frames = 0;
  let breathFrames = 0;
  let blinkFrames = 0;
  let running = false;

  for (const input of inputs) {
    // The app ticks every 100 ms; a pause longer than a minute is a gap between sessions.
    while (running && input.t - now > TICK_MS && input.t - now < 60_000) {
      now += TICK_MS;
      events.push(...c.tick(now).events);
    }
    now = input.t;
    if (input.kind === 'start') running = true;
    if (input.kind === 'stop') running = false;
    if (input.kind !== 'frame') {
      events.push(...applyInput(c, input));
      continue;
    }
    const out = c.frame(input.frame);
    events.push(...out.events);
    frames++;
    if (input.frame.breathConfidence !== undefined) confidences.push(input.frame.breathConfidence);
    if (out.gated) reasons[out.gated.reason] = (reasons[out.gated.reason] ?? 0) + 1;
    if (out.gated?.breathUsable) breathFrames++;
    if (out.gated?.blinkUsable) blinkFrames++;
    for (const sample of out.gated?.blink ?? []) {
      const done = closures.push(sample);
      if (done) closuresMs.push(Math.round(done.durationMs));
    }
  }

  const log = c.logger.all();
  return {
    events,
    seconds: inputs.length > 0 ? (inputs.at(-1)!.t - inputs[0]!.t) / 1000 : 0,
    frames,
    breathUsable: frames > 0 ? breathFrames / frames : 0,
    blinkUsable: frames > 0 ? blinkFrames / frames : 0,
    medianConfidence: confidences.length > 0 ? median(confidences) : null,
    reasons: Object.fromEntries(Object.entries(reasons).map(([reason, n]) => [reason, n / frames])),
    closuresMs,
    suppressed: log.flatMap((e) => (e.kind === 'suppressed' ? [e.source + ' (' + e.reason + ')'] : [])),
    calibrations: log.flatMap((e) =>
      e.kind === 'calibration_done'
        ? ['done: exhale >= ' + e.deliberateExhaleMs + ' ms, held blink >= ' + e.heldBlinkMs + ' ms']
        : e.kind === 'calibration_failed'
          ? ['failed: ' + e.reason]
          : [],
    ),
  };
}
