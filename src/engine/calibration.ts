/**
 * Personal calibration.
 *
 * Phase 0 (settling): SmartSpectra needs about 30 s of video before it vouches
 * for the breathing signal, so wait for that instead of failing early.
 * Phase 1 (rest, 15 s): learn the resting breath cycle, breath amplitude and
 * natural blink duration.
 * Phase 2 (prompt, up to 30 s): the person gives slow breaths out until two of
 * them agree. Their direction tells us which way "out" is for this person and
 * camera, and their length how long a slow exhale is.
 *
 * If breathing cannot be read at all, a blink-only profile keeps the switch
 * usable: the screen moves by itself and blinks select.
 */
import type { ExhaleDirection, GatedFrame } from './types';
import { BreathSegmenter, type BreathSegment } from './breathSegmenter';
import { BlinkTracker, type BlinkEvent } from './blinkTracker';

export const SETTLE_TIMEOUT_MS = 75_000;
/** The breathing signal must stay usable this long before rest begins. */
export const SETTLE_HOLD_MS = 3_000;
export const REST_PHASE_MS = 15_000;
export const PROMPT_PHASE_MS = 30_000;
/** A calibration exhale must be this much longer than a resting one. */
const SLOW_FACTOR = 1.6;
/** Two exhales agree when the shorter is at least this share of the longer. */
const AGREE_RATIO = 0.6;

export interface CalibrationProfile {
  version: 1;
  createdAt: number;
  /** Median resting full breath cycle (ms). */
  restingCycleMs: number;
  /** Median resting exhale duration (ms). */
  restingExhaleMs: number;
  /** Median peak-to-trough breath amplitude (trace units). */
  breathAmplitude: number;
  /** Direction of the trace while breathing out. */
  exhaleDirection: ExhaleDirection;
  /** Duration of the prompted slow exhale (ms). */
  slowExhaleMs: number;
  /** Exhale duration that counts as deliberate (ms). */
  deliberateExhaleMs: number;
  /** Median natural blink duration (ms). */
  naturalBlinkMs: number;
  /** Blink duration that counts as a held blink (ms). */
  heldBlinkMs: number;
  restSamples: number;
  blinkSamples: number;
  /** Breathing could not be read: blinks only, and the screen moves by itself. */
  blinkOnly?: boolean;
}

export type CalibrationPhase = 'idle' | 'settling' | 'rest' | 'prompt_slow_exhale' | 'done' | 'failed';

export interface CalibrationStatus {
  phase: CalibrationPhase;
  /** 0..1 progress through the current phase. */
  progress: number;
  message: string;
  profile?: CalibrationProfile;
  failure?: string;
  /** Slow breaths out heard so far in the last step, towards two. */
  slowBreaths?: number;
}

export function median(values: number[]): number {
  if (values.length === 0) return Number.NaN;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** True while calibration is collecting samples. */
export const isCollecting = (phase: CalibrationPhase): boolean =>
  phase === 'settling' || phase === 'rest' || phase === 'prompt_slow_exhale';

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

const mean = (list: BreathSegment[]): number => list.reduce((a, s) => a + s.durationMs, 0) / (list.length || 1);

/** The latest slow breath and an earlier one that lasted about as long. */
function matchingPair(list: BreathSegment[]): [BreathSegment, BreathSegment] | null {
  const last = list.at(-1);
  const match = list
    .slice(0, -1)
    .find((s) => Math.min(s.durationMs, last!.durationMs) >= Math.max(s.durationMs, last!.durationMs) * AGREE_RATIO);
  return last && match ? [match, last] : null;
}

export class Calibration {
  private phase: CalibrationPhase = 'idle';
  private startedAt = 0;
  private promptStartedAt = 0;
  private usableSince: number | null = null;
  private segmenter = new BreathSegmenter();
  private blinkTracker = new BlinkTracker();
  private restSegments: BreathSegment[] = [];
  private promptSegments: BreathSegment[] = [];
  private blinks: BlinkEvent[] = [];
  private restSamples = 0;
  private profile: CalibrationProfile | undefined;
  /** Last successfully completed profile, kept so cancel can restore it. */
  private completed: CalibrationProfile | undefined;
  private failure: string | undefined;
  private now = 0;

  constructor(private readonly clock: () => number = () => Date.now()) {}

  get currentPhase(): CalibrationPhase {
    return this.phase;
  }

  start(): CalibrationStatus {
    this.phase = 'settling';
    this.usableSince = null;
    this.startedAt = this.clock();
    this.now = this.startedAt;
    this.segmenter = new BreathSegmenter();
    this.blinkTracker = new BlinkTracker();
    this.restSegments = [];
    this.promptSegments = [];
    this.blinks = [];
    this.restSamples = 0;
    this.profile = undefined;
    this.failure = undefined;
    return this.status();
  }

  /** Remember a profile loaded from disk so a later cancel can restore it. */
  adopt(profile: CalibrationProfile | null): void {
    this.completed = profile ?? undefined;
    if (profile && !isCollecting(this.phase)) {
      this.profile = profile;
      this.phase = 'done';
      this.failure = undefined;
    }
  }

  /**
   * Stop an in-progress or failed calibration. Restores the last completed
   * profile when one exists, otherwise returns to idle.
   */
  cancel(): CalibrationStatus {
    if (isCollecting(this.phase) || this.phase === 'failed') {
      this.profile = this.completed;
      this.phase = this.completed ? 'done' : 'idle';
      this.failure = undefined;
      this.restSegments = [];
      this.promptSegments = [];
      this.blinks = [];
    }
    return this.status();
  }

  /** Feed a gated frame. Only usable samples are learned from. */
  push(frame: GatedFrame): CalibrationStatus {
    this.now = frame.receivedAt;
    if (!isCollecting(this.phase)) return this.status();

    if (this.phase === 'settling') {
      // Quality is 'none' until the SDK has reported a confidence at all.
      const settled = frame.breathUsable && (frame.quality === 'fair' || frame.quality === 'good');
      this.usableSince = settled ? (this.usableSince ?? frame.receivedAt) : null;
    }
    if (frame.breathUsable && this.phase !== 'settling') {
      for (const p of frame.breathTrace) {
        if (this.phase === 'rest') this.restSamples++;
        const seg = this.segmenter.push(p);
        if (seg) this.recordSegment(seg);
      }
    }
    if (frame.blinkUsable) {
      for (const b of frame.blink) {
        const ev = this.blinkTracker.push(b);
        if (ev && this.phase !== 'prompt_slow_exhale') this.blinks.push(ev);
      }
    }
    return this.tick(frame.receivedAt);
  }

  /** Advance time without a frame (e.g. from a timer). */
  tick(now: number): CalibrationStatus {
    this.now = now;
    if (this.phase === 'settling') {
      if (this.usableSince !== null && now - this.usableSince >= SETTLE_HOLD_MS) {
        this.phase = 'rest';
        this.startedAt = now;
      } else if (now - this.startedAt >= SETTLE_TIMEOUT_MS) {
        return this.fail('Your breathing could not be read. Bring your upper chest into view in good light, or use blinks only.');
      }
    } else if (this.phase === 'rest' && now - this.startedAt >= REST_PHASE_MS) {
      const check = this.checkRest();
      if (check) return this.fail(check);
      this.phase = 'prompt_slow_exhale';
      this.promptStartedAt = now;
    } else if (this.phase === 'prompt_slow_exhale') {
      if (!this.finishPrompt() && now - this.promptStartedAt >= PROMPT_PHASE_MS) {
        for (const seg of this.segmenter.flush()) this.promptSegments.push(seg);
        if (!this.finishPrompt(true)) return this.fail('Two matching slow breaths out were not seen. Please calibrate again.');
      }
    }
    return this.status();
  }

  status(): CalibrationStatus {
    let progress = 0;
    let message = '';
    switch (this.phase) {
      case 'idle':
        message = 'Not calibrated yet.';
        break;
      case 'settling':
        // About half a minute is normal; the bar waits just short of full.
        progress = clamp((this.now - this.startedAt) / 33_000, 0, 0.95);
        message = 'Reading your breathing. This takes about half a minute.';
        break;
      case 'rest':
        progress = clamp((this.now - this.startedAt) / REST_PHASE_MS, 0, 1);
        message = 'Breathe normally and blink normally for 15 seconds.';
        break;
      case 'prompt_slow_exhale':
        progress = clamp((this.now - this.promptStartedAt) / PROMPT_PHASE_MS, 0, 1);
        message = 'Breathe out slowly, breathe in, then breathe out slowly again.';
        break;
      case 'done':
        progress = 1;
        message = 'Calibration complete.';
        break;
      case 'failed':
        message = this.failure ?? 'Calibration failed.';
        break;
    }
    const s: CalibrationStatus = { phase: this.phase, progress, message };
    if (this.profile) s.profile = this.profile;
    if (this.failure) s.failure = this.failure;
    if (this.phase === 'prompt_slow_exhale') s.slowBreaths = Math.min(1, this.slowExhales().exhales.length);
    return s;
  }

  private recordSegment(seg: BreathSegment): void {
    if (this.phase === 'rest') this.restSegments.push(seg);
    else if (this.phase === 'prompt_slow_exhale') this.promptSegments.push(seg);
  }

  private checkRest(): string | null {
    if (this.restSegments.length < 3) {
      return 'Not enough clear breaths were seen. Face the camera in good light and try again.';
    }
    return null;
  }

  /** The breaths out in the last step that were slow and deep enough to count, against the rest step. */
  private slowExhales() {
    const amplitude = median(this.restSegments.map((s) => s.amplitude));
    const restHalf = median(this.restSegments.map((s) => s.durationMs));
    const resting = (dir: ExhaleDirection): number => {
      const same = this.restSegments.filter((s) => s.direction === dir).map((s) => s.durationMs);
      return same.length > 0 ? median(same) : restHalf;
    };
    const slow = this.promptSegments.filter(
      (s) => s.amplitude >= amplitude * 0.6 && s.durationMs >= resting(s.direction) * SLOW_FACTOR,
    );
    // Someone may also breathe in slowly; breathing out is the longer of the two.
    const rising = slow.filter((s) => s.direction === 'rising');
    const falling = slow.filter((s) => s.direction === 'falling');
    const [exhales, others] = mean(rising) > mean(falling) ? [rising, falling] : [falling, rising];
    return { exhales, others, amplitude, restHalf, resting };
  }

  /** Completes calibration once two slow exhales agree. */
  private finishPrompt(timeUp = false): boolean {
    const { exhales, others, amplitude, restHalf, resting } = this.slowExhales();
    // The longer direction is the best guess for "out". If time is up and only the other one repeated, take that.
    const pair = matchingPair(exhales) ?? (timeUp ? matchingPair(others) : null);
    if (!pair) return false;
    const [match, last] = pair;

    const cycles: number[] = [];
    for (let i = 1; i < this.restSegments.length; i++) {
      cycles.push(this.restSegments[i]!.endT - this.restSegments[i - 1]!.endT + this.restSegments[i - 1]!.durationMs);
    }
    const restingExhaleMs = resting(last.direction);
    const shorter = Math.min(last.durationMs, match.durationMs);
    this.complete({
      restingCycleMs: Math.round(cycles.length > 0 ? median(cycles) : restHalf * 2),
      restingExhaleMs: Math.round(restingExhaleMs),
      breathAmplitude: amplitude,
      exhaleDirection: last.direction,
      slowExhaleMs: Math.round(mean([last, match])),
      deliberateExhaleMs: Math.round(Math.max(restingExhaleMs * 1.5, Math.min(shorter * 0.8, restingExhaleMs * 3))),
      restSamples: this.restSamples,
    });
    return true;
  }

  /** Skip breathing altogether and switch with blinks while the screen scans itself. */
  blinkOnly(): CalibrationStatus {
    this.failure = undefined;
    this.complete({
      restingCycleMs: 0,
      restingExhaleMs: 0,
      breathAmplitude: 0,
      exhaleDirection: 'falling',
      slowExhaleMs: 0,
      deliberateExhaleMs: 0,
      restSamples: 0,
      blinkOnly: true,
    });
    return this.status();
  }

  private complete(breath: Omit<CalibrationProfile, 'version' | 'createdAt' | 'naturalBlinkMs' | 'heldBlinkMs' | 'blinkSamples'>): void {
    const natural = this.blinks.map((b) => b.durationMs).filter((d) => d >= 40 && d <= 500);
    const naturalBlinkMs = natural.length > 0 ? median(natural) : 150;
    this.profile = {
      version: 1,
      createdAt: this.clock(),
      ...breath,
      naturalBlinkMs: Math.round(naturalBlinkMs),
      // 2.5x: 3x missed deliberate closures of about 0.8 s; natural blinks in live sessions stayed under 0.6 s.
      heldBlinkMs: Math.round(Math.max(600, naturalBlinkMs * 2.5)),
      blinkSamples: natural.length,
    };
    this.completed = this.profile;
    this.phase = 'done';
  }

  private fail(reason: string): CalibrationStatus {
    this.phase = 'failed';
    this.failure = reason;
    return this.status();
  }
}
