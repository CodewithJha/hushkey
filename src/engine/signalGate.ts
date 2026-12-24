/**
 * Signal gate: decides, for every SmartSpectra frame, whether breath and blink
 * gestures may be derived from it, and reports an honest readiness state.
 */
import type {
  DetectionPoint,
  GatedFrame,
  GateReason,
  QualityBand,
  Readiness,
  SignalFrame,
  TracePoint,
} from './types';

// A chest out of frame costs only the breathing signal; the face is still readable.
const CHEST_NOT_VISIBLE = 7;
const faceBlocked = (code: number | undefined): boolean =>
  code !== undefined && code !== 0 && code !== CHEST_NOT_VISIBLE;

export interface SignalGateOptions {
  /** Minimum breathing-rate confidence (0-100). SDK marks >= 45 as stable. */
  minBreathConfidence: number;
  /** Talking stays "on" this long after the last detected talking sample (ms). */
  talkingHoldMs: number;
  /** A frame older than this (vs. now) is stale (ms). */
  staleAfterMs: number;
  /** Talking samples marked unstable are ignored unless this is false. */
  requireStableTalking: boolean;
  /** A signal that was good this recently stays usable; its bad samples are still dropped (ms). */
  dropoutGraceMs: number;
}

export const DEFAULT_GATE_OPTIONS: SignalGateOptions = {
  minBreathConfidence: 45,
  talkingHoldMs: 800,
  staleAfterMs: 2500,
  requireStableTalking: true,
  dropoutGraceMs: 500,
};

export interface GateContext {
  calibrated: boolean;
  calibrating: boolean;
  paused: boolean;
  /** Last camera validation code from the SDK; 0 = kOk. Undefined = not reported yet. */
  validationCode?: number;
}

export function qualityBand(confidence: number | undefined): QualityBand {
  if (confidence === undefined) return 'none';
  if (confidence < 45) return 'low';
  if (confidence < 70) return 'fair';
  return 'good';
}

export class SignalGate {
  private readonly opts: SignalGateOptions;
  private lastTalkingAt = Number.NEGATIVE_INFINITY;
  private lastFrameAt = Number.NEGATIVE_INFINITY;
  private lastConfidence: number | undefined;
  // Packets often carry only one signal, so each signal keeps its last verdict.
  private breathOk = false;
  private blinkOk = false;
  private breathGoodAt = Number.NEGATIVE_INFINITY;
  private blinkGoodAt = Number.NEGATIVE_INFINITY;
  private lastReadiness: Readiness = 'uncalibrated';
  private lastReason: GateReason = 'uncalibrated';

  constructor(options: Partial<SignalGateOptions> = {}) {
    this.opts = { ...DEFAULT_GATE_OPTIONS, ...options };
  }

  reset(): void {
    this.lastTalkingAt = Number.NEGATIVE_INFINITY;
    this.lastFrameAt = Number.NEGATIVE_INFINITY;
    this.lastConfidence = undefined;
    this.breathOk = false;
    this.blinkOk = false;
    this.breathGoodAt = Number.NEGATIVE_INFINITY;
    this.blinkGoodAt = Number.NEGATIVE_INFINITY;
  }

  /** Readiness when no new frame has arrived, e.g. on a UI tick. */
  readinessWithoutFrame(ctx: GateContext, now: number): { readiness: Readiness; reason: GateReason } {
    const base = this.baseReadiness(ctx);
    if (base) return base;
    if (faceBlocked(ctx.validationCode)) {
      return { readiness: 'low_signal', reason: 'camera_not_ready' };
    }
    if (now - this.lastFrameAt > this.opts.staleAfterMs) return { readiness: 'low_signal', reason: 'stale' };
    return { readiness: this.lastReadiness, reason: this.lastReason };
  }

  process(frame: SignalFrame, ctx: GateContext): GatedFrame {
    if (frame.receivedAt - this.lastFrameAt > this.opts.staleAfterMs) {
      this.breathOk = false;
      this.blinkOk = false;
    }
    this.lastFrameAt = frame.receivedAt;
    if (frame.breathConfidence !== undefined) this.lastConfidence = frame.breathConfidence;
    const confidence = frame.breathConfidence ?? this.lastConfidence;

    for (const s of frame.talking) {
      if (s.detected && (s.stable || !this.opts.requireStableTalking)) {
        this.lastTalkingAt = Math.max(this.lastTalkingAt, s.t || frame.receivedAt);
      }
    }
    const talking = frame.receivedAt - this.lastTalkingAt <= this.opts.talkingHoldMs;

    const stableTrace: TracePoint[] = frame.breathTrace.filter((p) => p.stable);
    const stableBlink: DetectionPoint[] = frame.blink.filter((p) => p.stable);

    const confidenceOk = confidence === undefined || confidence >= this.opts.minBreathConfidence;
    // At about 30 packets a second, one bad sample must not cancel a gesture in progress.
    const recently = (goodAt: number) => frame.receivedAt - goodAt <= this.opts.dropoutGraceMs;
    if (frame.breathTrace.length > 0) {
      if (confidenceOk && stableTrace.length === frame.breathTrace.length) this.breathGoodAt = frame.receivedAt;
      this.breathOk = recently(this.breathGoodAt);
    }
    if (frame.blink.length > 0) {
      if (stableBlink.length > 0) this.blinkGoodAt = frame.receivedAt;
      this.blinkOk = recently(this.blinkGoodAt);
    }
    const chestHidden = ctx.validationCode === CHEST_NOT_VISIBLE;
    if (chestHidden) this.breathOk = false;

    let readiness: Readiness;
    let reason: GateReason;
    let breathUsable = false;
    let blinkUsable = false;

    const base = this.baseReadiness(ctx);
    if (base) {
      ({ readiness, reason } = base);
    } else if (faceBlocked(ctx.validationCode)) {
      readiness = 'low_signal';
      reason = 'camera_not_ready';
    } else if (!this.breathOk && !this.blinkOk && frame.breathTrace.length === 0 && frame.blink.length === 0) {
      readiness = 'low_signal';
      reason = 'no_signal';
    } else {
      breathUsable = this.breathOk;
      blinkUsable = this.blinkOk;

      // Blinks do not depend on the breathing verdict, which takes a while to settle.
      if (breathUsable || blinkUsable) {
        readiness = 'ready';
        reason = breathUsable ? 'ok' : chestHidden ? 'camera_not_ready' : confidenceOk ? 'unstable' : 'low_confidence';
      } else if (!confidenceOk) {
        readiness = 'low_signal';
        reason = 'low_confidence';
      } else {
        readiness = 'low_signal';
        reason = 'unstable';
      }

      // During calibration the person is not "ready" yet, but usable samples are kept.
      if (ctx.calibrating) {
        readiness = breathUsable || blinkUsable ? 'calibrating' : 'low_signal';
        if (readiness === 'calibrating') reason = 'calibrating';
      } else if (!ctx.calibrated) {
        readiness = 'uncalibrated';
        reason = 'uncalibrated';
      }

      if (talking && readiness === 'ready') reason = 'talking';
    }

    if (talking) {
      breathUsable = false;
      blinkUsable = false;
    }
    if (readiness !== 'ready' && readiness !== 'calibrating') {
      breathUsable = false;
      blinkUsable = false;
    }

    this.lastReadiness = readiness;
    this.lastReason = reason;

    return {
      receivedAt: frame.receivedAt,
      readiness,
      quality: qualityBand(confidence),
      breathUsable,
      blinkUsable,
      talking,
      reason,
      breathTrace: breathUsable ? stableTrace : [],
      blink: blinkUsable ? stableBlink : [],
    };
  }

  private baseReadiness(ctx: GateContext): { readiness: Readiness; reason: GateReason } | null {
    if (ctx.paused) return { readiness: 'paused', reason: 'paused' };
    return null;
  }
}
