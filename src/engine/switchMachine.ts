/**
 * Deterministic switch-control state machine.
 *
 *   deliberate slow exhale                  -> NEXT_ITEM
 *   held blink (>= heldBlinkMs, >= 600 ms)  -> SELECT, when the eyes open
 *   eyes shut for 2 s or more               -> BACK, while still shut
 *   double blink (two short blinks within
 *     the double-blink window, 700 ms)      -> SELECT
 *   dwell / keyboard / caregiver fallbacks  -> NEXT_ITEM, SELECT, BACK, PAUSE, RESUME
 *
 * Debounce: after any emitted action a cooldown blocks further gesture
 * actions. A held blink selects on release so that a longer closure can mean
 * Back, and so that resting with eyes shut never selects anything.
 */
import type { ActionSource, GatedFrame, SwitchAction, SwitchEvent } from './types';
import type { CalibrationProfile } from './calibration';
import { BreathSegmenter } from './breathSegmenter';
import { BlinkTracker } from './blinkTracker';

export const DOUBLE_BLINK_WINDOW_MS = 700;
export const MIN_HELD_BLINK_MS = 600;
export const BACK_BLINK_MS = 2000;
/** Blinks shorter than this are treated as noise. */
export const MIN_BLINK_MS = 40;

export interface SwitchMachineOptions {
  cooldownMs: number;
  doubleBlinkWindowMs: number;
  /** Minimum dwell activation spacing (ms). */
  fallbackDebounceMs: number;
}

export const DEFAULT_SWITCH_OPTIONS: SwitchMachineOptions = {
  cooldownMs: 1200,
  doubleBlinkWindowMs: DOUBLE_BLINK_WINDOW_MS,
  fallbackDebounceMs: 300,
};

export type FallbackKind = 'dwell' | 'keyboard' | 'caregiver';

export interface FallbackInput {
  kind: FallbackKind;
  action: SwitchAction;
}

export interface SuppressedEvent {
  source: ActionSource;
  reason: 'cooldown' | 'not_ready' | 'talking' | 'debounce' | 'paused';
  at: number;
}

/** Live, privacy-safe gesture progress for the workbench instruments. No raw traces. */
export interface LiveGesture {
  exhaleMs: number;
  exhaleTargetMs: number;
  /** 0..1 progress of the current exhale toward NEXT_ITEM. */
  exhaleProgress: number;
  blinkHeldMs: number;
  blinkTargetMs: number;
  /** 0..1 progress of the current eye closure toward a held-blink SELECT. */
  blinkProgress: number;
  /** Eyes shut this long means Back. */
  backTargetMs: number;
  pendingDouble: boolean;
}

const IDLE_GESTURE: LiveGesture = {
  exhaleMs: 0,
  exhaleTargetMs: 0,
  exhaleProgress: 0,
  blinkHeldMs: 0,
  blinkTargetMs: MIN_HELD_BLINK_MS,
  blinkProgress: 0,
  backTargetMs: BACK_BLINK_MS,
  pendingDouble: false,
};

export class SwitchMachine {
  private readonly opts: SwitchMachineOptions;
  private profile: CalibrationProfile | null = null;
  private segmenter = new BreathSegmenter();
  private blinks = new BlinkTracker();
  private cooldownUntil = Number.NEGATIVE_INFINITY;
  private lastFallbackAt = Number.NEGATIVE_INFINITY;
  /** Start time of a short blink waiting to see if a second one follows. */
  private pendingBlinkAt: number | null = null;
  private backFiredForClosure = false;
  private exhaleFiredForSegment: number | null = null;
  private lastGated: GatedFrame | null = null;
  readonly suppressed: SuppressedEvent[] = [];

  constructor(options: Partial<SwitchMachineOptions> = {}) {
    this.opts = { ...DEFAULT_SWITCH_OPTIONS, ...options };
  }

  setProfile(profile: CalibrationProfile | null): void {
    this.profile = profile;
    this.reset();
  }

  /** Forget half-finished gestures, after a stop or when frames stop arriving. */
  reset(): void {
    this.segmenter = new BreathSegmenter();
    this.blinks.reset();
    this.pendingBlinkAt = null;
    this.backFiredForClosure = false;
    this.lastGated = null;
  }

  getProfile(): CalibrationProfile | null {
    return this.profile;
  }

  /** Current exhale and blink-hold progress, derived from timings only. */
  live(now: number): LiveGesture {
    if (!this.profile) return { ...IDLE_GESTURE, blinkTargetMs: this.heldThreshold(), backTargetMs: this.backThreshold() };
    const cur = this.segmenter.current();
    const exhaling = !!(cur && cur.direction === this.profile.exhaleDirection);
    const target = this.profile.deliberateExhaleMs;
    const amplitudeOk = exhaling && cur!.amplitude >= this.profile.breathAmplitude * 0.6;
    const exhaleMs = amplitudeOk ? cur!.durationMs : 0;
    const held = this.blinks.heldFor(now) ?? 0;
    const blinkTarget = this.heldThreshold();
    return {
      exhaleMs,
      exhaleTargetMs: target,
      exhaleProgress: target > 0 ? Math.min(1, exhaleMs / target) : 0,
      blinkHeldMs: held,
      blinkTargetMs: blinkTarget,
      blinkProgress: blinkTarget > 0 ? Math.min(1, held / blinkTarget) : 0,
      backTargetMs: this.backThreshold(),
      pendingDouble: this.pendingBlinkAt !== null,
    };
  }

  /** Process one gated frame; returns actions emitted by it. */
  push(frame: GatedFrame): SwitchEvent[] {
    const events: SwitchEvent[] = [];
    const now = frame.receivedAt;
    this.lastGated = frame;

    const usable = frame.readiness === 'ready' && !frame.talking;
    if (!usable) {
      // Do not carry half-finished gestures across a gap.
      this.segmenter = new BreathSegmenter();
      this.blinks.reset();
      this.pendingBlinkAt = null;
      this.backFiredForClosure = false;
      return events;
    }

    // An unusable signal must not carry a half-finished gesture across the gap.
    if (!frame.breathUsable) this.segmenter = new BreathSegmenter();
    if (!frame.blinkUsable) {
      this.blinks.reset();
      this.pendingBlinkAt = null;
      this.backFiredForClosure = false;
    }

    if (frame.breathUsable && this.profile && !this.profile.blinkOnly) {
      for (const p of frame.breathTrace) {
        const finished = this.segmenter.push(p);
        if (finished) this.exhaleFiredForSegment = null;
        const cur = this.segmenter.current();
        if (
          cur &&
          cur.direction === this.profile.exhaleDirection &&
          cur.durationMs >= this.profile.deliberateExhaleMs &&
          cur.amplitude >= this.profile.breathAmplitude * 0.6 &&
          this.exhaleFiredForSegment !== cur.startT
        ) {
          this.exhaleFiredForSegment = cur.startT;
          this.emitGesture(events, 'NEXT_ITEM', 'slow_exhale', p.t || now);
        }
      }
    }

    if (frame.blinkUsable) {
      for (const b of frame.blink) {
        const wasClosed = this.blinks.closed;
        const done = this.blinks.push(b);
        if (!wasClosed && this.blinks.closed) this.backFiredForClosure = false;
        if (done) this.onBlinkEnd(events, done.startT, done.durationMs, done.endT);
      }
    }

    // Blink timing uses the samples' own clock: arrival time can lag behind it.
    const sampleT = frame.blink.at(-1)?.t;
    if (sampleT !== undefined) {
      // Back fires while the eyes are still shut, so the person knows when to open them.
      const held = this.blinks.heldFor(sampleT);
      if (held !== null && !this.backFiredForClosure && held >= this.backThreshold()) {
        this.backFiredForClosure = true;
        this.pendingBlinkAt = null;
        this.emitGesture(events, 'BACK', 'long_blink', sampleT);
      }
      this.resolvePendingDouble(events, sampleT);
    }

    return events;
  }

  /** Advance time without a frame so a pending double-blink window can close. */
  tick(now: number): SwitchEvent[] {
    const events: SwitchEvent[] = [];
    this.resolvePendingDouble(events, now);
    return events;
  }

  /** Dwell, keyboard or caregiver input. Fallbacks work even with low signal. */
  fallback(input: FallbackInput, now: number): SwitchEvent[] {
    const paused = this.lastGated?.readiness === 'paused';
    if (input.kind !== 'caregiver') {
      if (paused && input.action !== 'RESUME') {
        this.suppressed.push({ source: input.kind, reason: 'paused', at: now });
        return [];
      }
      if (now - this.lastFallbackAt < this.opts.fallbackDebounceMs) {
        this.suppressed.push({ source: input.kind, reason: 'debounce', at: now });
        return [];
      }
    }
    this.lastFallbackAt = now;
    this.cooldownUntil = now + this.opts.cooldownMs;
    this.pendingBlinkAt = null;
    return [{ action: input.action, source: input.kind, at: now }];
  }

  private heldThreshold(): number {
    return Math.max(MIN_HELD_BLINK_MS, this.profile?.heldBlinkMs ?? MIN_HELD_BLINK_MS);
  }

  private backThreshold(): number {
    return Math.max(BACK_BLINK_MS, this.heldThreshold() + 1000);
  }

  private onBlinkEnd(events: SwitchEvent[], startT: number, durationMs: number, endT: number): void {
    if (this.backFiredForClosure) {
      this.backFiredForClosure = false;
      return;
    }
    if (durationMs >= this.backThreshold()) {
      // Eyes reopened after a long closure without intermediate samples.
      this.pendingBlinkAt = null;
      this.emitGesture(events, 'BACK', 'long_blink', endT);
      return;
    }
    if (durationMs >= this.heldThreshold()) {
      this.pendingBlinkAt = null;
      this.emitGesture(events, 'SELECT', 'held_blink', endT);
      return;
    }
    if (durationMs < MIN_BLINK_MS) return;
    if (this.pendingBlinkAt !== null && startT - this.pendingBlinkAt <= this.opts.doubleBlinkWindowMs) {
      this.pendingBlinkAt = null;
      this.emitGesture(events, 'SELECT', 'double_blink', endT);
      return;
    }
    this.pendingBlinkAt = startT;
  }

  private resolvePendingDouble(events: SwitchEvent[], now: number): void {
    void events;
    if (this.pendingBlinkAt !== null && now - this.pendingBlinkAt > this.opts.doubleBlinkWindowMs) {
      // A single natural blink: intentionally does nothing.
      this.pendingBlinkAt = null;
    }
  }

  private emitGesture(events: SwitchEvent[], action: SwitchAction, source: ActionSource, at: number): void {
    if (at < this.cooldownUntil) {
      this.suppressed.push({ source, reason: 'cooldown', at });
      return;
    }
    this.cooldownUntil = at + this.opts.cooldownMs;
    events.push({ action, source, at });
  }
}
