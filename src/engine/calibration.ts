/**
 * Personal calibration.
 *
 * Phase 1 (rest, 15 s): learn the resting breath cycle, breath amplitude and
 * natural blink duration.
 * Phase 2 (prompt, up to 8 s): the person is asked for one deliberate slow
 * breath out. The direction the trace moves during that exhale tells us which
 * way "out" is for this person and camera, and how long their slow exhale is.
 */
import type { ExhaleDirection, GatedFrame } from './types';
import { BreathSegmenter, type BreathSegment } from './breathSegmenter';
import { BlinkTracker, type BlinkEvent } from './blinkTracker';

export const REST_PHASE_MS = 15_000;
export const PROMPT_PHASE_MS = 8_000;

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
}

export type CalibrationPhase = 'idle' | 'rest' | 'prompt_slow_exhale' | 'done' | 'failed';

export interface CalibrationStatus {
  phase: CalibrationPhase;
  /** 0..1 progress through the current phase. */
  progress: number;
  message: string;
  profile?: CalibrationProfile;
  failure?: string;
}

export function median(values: number[]): number {
  if (values.length === 0) return Number.NaN;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export class Calibration {
  private phase: CalibrationPhase = 'idle';
  private startedAt = 0;
  private promptStartedAt = 0;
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
    this.phase = 'rest';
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
    if (profile && this.phase !== 'rest' && this.phase !== 'prompt_slow_exhale') {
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
    if (this.phase === 'rest' || this.phase === 'prompt_slow_exhale' || this.phase === 'failed') {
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
    if (this.phase !== 'rest' && this.phase !== 'prompt_slow_exhale') return this.status();

    if (frame.breathUsable) {
      for (const p of frame.breathTrace) {
        if (this.phase === 'rest') this.restSamples++;
        const seg = this.segmenter.push(p);
        if (seg) this.recordSegment(seg);
      }
    }
    if (frame.blinkUsable) {
      for (const b of frame.blink) {
        const ev = this.blinkTracker.push(b);
        if (ev && this.phase === 'rest') this.blinks.push(ev);
      }
    }
    return this.tick(frame.receivedAt);
  }

  /** Advance time without a frame (e.g. from a timer). */
  tick(now: number): CalibrationStatus {
    this.now = now;
    if (this.phase === 'rest' && now - this.startedAt >= REST_PHASE_MS) {
      const check = this.checkRest();
      if (check) return this.fail(check);
      this.phase = 'prompt_slow_exhale';
      this.promptStartedAt = now;
    } else if (this.phase === 'prompt_slow_exhale' && now - this.promptStartedAt >= PROMPT_PHASE_MS) {
      this.finishPrompt();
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
      case 'rest':
        progress = clamp((this.now - this.startedAt) / REST_PHASE_MS, 0, 1);
        message = 'Breathe normally and blink normally for 15 seconds.';
        break;
      case 'prompt_slow_exhale':
        progress = clamp((this.now - this.promptStartedAt) / PROMPT_PHASE_MS, 0, 1);
        message = 'Now take one slow, deliberate breath out.';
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

  private finishPrompt(): void {
    for (const seg of this.segmenter.flush()) this.promptSegments.push(seg);

    const restAmps = this.restSegments.map((s) => s.amplitude);
    const breathAmplitude = median(restAmps);
    const candidates = this.promptSegments.filter((s) => s.amplitude >= breathAmplitude * 0.6);
    if (candidates.length === 0) {
      this.fail('The slow breath out was not seen clearly. Please calibrate again.');
      return;
    }
    const slow = candidates.reduce((a, b) => (b.durationMs > a.durationMs ? b : a));

    const durations = this.restSegments.map((s) => s.durationMs);
    const restingHalfMs = median(durations);
    const cycles: number[] = [];
    for (let i = 1; i < this.restSegments.length; i++) {
      cycles.push(this.restSegments[i]!.endT - this.restSegments[i - 1]!.endT + this.restSegments[i - 1]!.durationMs);
    }
    const restingCycleMs = cycles.length > 0 ? median(cycles) : restingHalfMs * 2;

    const exhaleDirection: ExhaleDirection = slow.direction;
    const restExhales = this.restSegments.filter((s) => s.direction === exhaleDirection).map((s) => s.durationMs);
    const restingExhaleMs = restExhales.length > 0 ? median(restExhales) : restingHalfMs;

    const naturalBlinks = this.blinks.map((b) => b.durationMs).filter((d) => d >= 40 && d <= 500);
    const naturalBlinkMs = naturalBlinks.length > 0 ? median(naturalBlinks) : 150;

    const deliberateExhaleMs = Math.max(restingExhaleMs * 1.6, Math.min(slow.durationMs * 0.75, restingExhaleMs * 3));
    const heldBlinkMs = Math.max(600, naturalBlinkMs * 3);

    this.profile = {
      version: 1,
      createdAt: this.clock(),
      restingCycleMs: Math.round(restingCycleMs),
      restingExhaleMs: Math.round(restingExhaleMs),
      breathAmplitude,
      exhaleDirection,
      slowExhaleMs: Math.round(slow.durationMs),
      deliberateExhaleMs: Math.round(deliberateExhaleMs),
      naturalBlinkMs: Math.round(naturalBlinkMs),
      heldBlinkMs: Math.round(heldBlinkMs),
      restSamples: this.restSamples,
      blinkSamples: naturalBlinks.length,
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
