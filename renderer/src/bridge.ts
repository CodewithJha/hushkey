/**
 * Types for the Hushkey Electron bridge.
 *
 * Mirrors the backend contract in the Hushkey repo:
 *   src/shared/ipc.ts      -> window.hushkey (HushkeyApi)
 *   src/renderer/smartspectra.ts -> window.HushkeyCamera
 *   src/engine/*.ts        -> status, calibration and switch event shapes
 *
 * When the UI runs standalone in a browser, window.hushkey is absent and the
 * UI falls back to Keyboard + Dwell mode. No signal values are ever simulated.
 */

import type { SignalFrame } from '../../src/engine/types';

export type Readiness = 'uncalibrated' | 'calibrating' | 'ready' | 'low_signal' | 'paused';
export type QualityBand = 'none' | 'low' | 'fair' | 'good';
export type SwitchAction = 'NEXT_ITEM' | 'SELECT' | 'BACK' | 'PAUSE' | 'RESUME';
export type ActionSource = 'slow_exhale' | 'held_blink' | 'long_blink' | 'double_blink' | 'dwell' | 'keyboard' | 'caregiver';
export type Mode = 'reading' | 'phrases' | 'media' | 'help';
export type FallbackKind = 'dwell' | 'keyboard' | 'caregiver';

export interface SwitchEvent {
  action: SwitchAction;
  source: ActionSource;
  at: number;
}

export type CalibrationPhase = 'idle' | 'settling' | 'rest' | 'prompt_slow_exhale' | 'done' | 'failed';

export interface CalibrationStatus {
  phase: CalibrationPhase;
  progress: number;
  message: string;
  failure?: string;
  /** Slow breaths out heard so far in the last step, towards two. */
  slowBreaths?: number;
}

export interface SdkStatus {
  loaded: boolean;
  version: string | null;
  error: string | null;
  keyConfigured: boolean;
}

export interface LiveGesture {
  exhaleMs: number;
  exhaleTargetMs: number;
  exhaleProgress: number;
  blinkHeldMs: number;
  blinkTargetMs: number;
  blinkProgress: number;
  backTargetMs: number;
  pendingDouble: boolean;
}

export interface EngineStatus {
  running: boolean;
  paused: boolean;
  readiness: Readiness;
  quality: QualityBand;
  reason: string;
  talking: boolean;
  mode: Mode;
  calibration: CalibrationStatus;
  calibrated: boolean;
  blinkOnly: boolean;
  sdk: SdkStatus;
  gesture: LiveGesture;
}

export interface ConsentRecord {
  granted: boolean;
  decidedAt: string | null;
  textVersion: number;
}

export interface AppState {
  consent: ConsentRecord;
  status: EngineStatus;
  profile: unknown;
  sdk: SdkStatus;
  statusBridgeUrl: string | null;
}

export type Result<T = undefined> = { ok: true; value: T } | { ok: false; error: string };

/** window.hushkey as exposed by electron/preload.ts. */
export interface HushkeyApi {
  getState(): Promise<AppState>;
  getConsent(): Promise<ConsentRecord>;
  setConsent(granted: boolean): Promise<ConsentRecord>;
  getSdkConfig(): Promise<{ apiKey: string; enableTelemetry: false } | null>;
  requestCamera(): Promise<boolean>;
  start(): Promise<Result<EngineStatus>>;
  stop(): Promise<Result<EngineStatus>>;
  calibrate(blinkOnly?: boolean): Promise<Result<CalibrationStatus>>;
  cancelCalibrate(): Promise<Result<CalibrationStatus>>;
  fallback(input: { kind: FallbackKind; action: SwitchAction }): Promise<Result<SwitchEvent[]>>;
  setMode(mode: Mode): Promise<Result<EngineStatus>>;
  exportLog(format: 'json' | 'markdown'): Promise<Result<{ path: string } | null>>;
  setHelp(active: boolean): Promise<void>;
  /** Saves the person's Presage key on this computer, for builds that ship without one. */
  setApiKey(key: string): Promise<Result<EngineStatus>>;
  setPhoneAlert(enabled: boolean): Promise<Result<string | null>>;
  reportFrames(frames: unknown[]): void;
  reportValidation(code: number): void;
  reportSdkEvent(status: string): void;
  onStatus(listener: (status: EngineStatus) => void): () => void;
  onAction(listener: (event: SwitchEvent) => void): () => void;
  onCalibration(listener: (status: CalibrationStatus) => void): () => void;
}

export interface CameraCallbacks {
  onPreview?(stream: MediaStream): void;
  onSignal?(frame: SignalFrame): void;
  onError?(message: string, retryable: boolean): void;
  onValidation?(code: number, hint: string): void;
}

/** window.HushkeyCamera from dist/renderer/smartspectra.js. start() returns null on success. */
export interface HushkeyCameraInstance {
  readonly active: boolean;
  start(): Promise<string | null>;
  stop(): Promise<void>;
}

declare global {
  interface Window {
    hushkey?: HushkeyApi;
    HushkeyCamera?: new (cb?: CameraCallbacks) => HushkeyCameraInstance;
  }
}

export function getBridge(): HushkeyApi | null {
  const b = typeof window !== 'undefined' ? window.hushkey : undefined;
  return b && typeof b.getState === 'function' && typeof b.onAction === 'function' ? b : null;
}
