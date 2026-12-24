/**
 * Shared types for the Hushkey signal engine.
 * Pure TypeScript: no DOM, no Electron, no SDK imports.
 */

/** Honest readiness of the switch, shown to the user at all times. */
export type Readiness = 'uncalibrated' | 'calibrating' | 'ready' | 'low_signal' | 'paused';

/** Coarse signal-quality band, safe to log (no raw values). */
export type QualityBand = 'none' | 'low' | 'fair' | 'good';

/** Which part of the breathing trace rises while the person breathes out. */
export type ExhaleDirection = 'rising' | 'falling';

/**
 * One SmartSpectra metrics packet, normalised to plain numbers by the
 * renderer adapter (src/shared/metrics.ts). Timestamps are milliseconds.
 */
export interface SignalFrame {
  /** Wall-clock time the frame was received, ms. */
  receivedAt: number;
  /** Breathing-rate confidence 0-100, when the packet carried one. */
  breathConfidence?: number;
  /** Chest breathing movement trace samples. */
  breathTrace: TracePoint[];
  /** Blink detection samples. */
  blink: DetectionPoint[];
  /** Eye openness samples (lid gap / eye width) from face landmarks. */
  eyes?: TracePoint[];
  /** Talking detection samples. */
  talking: DetectionPoint[];
}

export interface TracePoint {
  t: number;
  value: number;
  stable: boolean;
}

export interface DetectionPoint {
  t: number;
  detected: boolean;
  stable: boolean;
}

/** Output of the signal gate for one frame. */
export interface GatedFrame {
  receivedAt: number;
  readiness: Readiness;
  quality: QualityBand;
  /** True when breathing gestures may be derived from this frame. */
  breathUsable: boolean;
  /** True when blink gestures may be derived from this frame. */
  blinkUsable: boolean;
  /** True while the person is talking: all breath and blink gestures are suppressed. */
  talking: boolean;
  /** Why the frame was gated, for logs and the UI. */
  reason: GateReason;
  breathTrace: TracePoint[];
  blink: DetectionPoint[];
}

export type GateReason =
  | 'ok'
  | 'paused'
  | 'uncalibrated'
  | 'calibrating'
  | 'camera_not_ready'
  | 'stale'
  | 'low_confidence'
  | 'unstable'
  | 'talking'
  | 'no_signal';

/** Actions the switch can emit. */
export type SwitchAction = 'NEXT_ITEM' | 'SELECT' | 'BACK' | 'PAUSE' | 'RESUME';

/** Where an action came from. */
export type ActionSource =
  | 'slow_exhale'
  | 'held_blink'
  | 'long_blink'
  | 'double_blink'
  | 'dwell'
  | 'keyboard'
  | 'caregiver';

export interface SwitchEvent {
  action: SwitchAction;
  source: ActionSource;
  at: number;
}
