/**
 * IPC contract between the Electron main process and the UI renderer.
 * Channel names live here so main and preload cannot drift.
 */
import type { CalibrationProfile, CalibrationStatus } from '../engine/calibration';
import type { EngineStatus, Mode, SdkStatus } from '../engine/controller';
import type { FallbackInput } from '../engine/switchMachine';
import type { SignalFrame, SwitchEvent } from '../engine/types';

export const IPC = {
  // invoke (renderer -> main, returns a promise)
  getState: 'hushkey:get-state',
  getConsent: 'hushkey:get-consent',
  setConsent: 'hushkey:set-consent',
  getSdkConfig: 'hushkey:get-sdk-config',
  requestCamera: 'hushkey:request-camera',
  start: 'hushkey:start',
  stop: 'hushkey:stop',
  calibrate: 'hushkey:calibrate',
  cancelCalibrate: 'hushkey:cancel-calibrate',
  fallback: 'hushkey:fallback',
  setMode: 'hushkey:set-mode',
  exportLog: 'hushkey:export-log',
  setHelp: 'hushkey:set-help',
  setPhoneAlert: 'hushkey:set-phone-alert',
  setApiKey: 'hushkey:set-api-key',
  // send (renderer -> main, no reply)
  frames: 'hushkey:frames',
  validation: 'hushkey:validation',
  sdkEvent: 'hushkey:sdk-event',
  // events (main -> renderer)
  status: 'hushkey:status',
  action: 'hushkey:action',
  calibration: 'hushkey:calibration',
} as const;

export interface ConsentRecord {
  granted: boolean;
  /** ISO time of the decision. */
  decidedAt: string | null;
  /** Version of the consent text that was shown. */
  textVersion: number;
}

export type Result<T = undefined> = { ok: true; value: T } | { ok: false; error: string };

/** Sent to the renderer only after consent, and only to this app's own window. */
export interface SdkRendererConfig {
  apiKey: string;
  enableTelemetry: false;
}

export interface AppState {
  consent: ConsentRecord;
  status: EngineStatus;
  profile: CalibrationProfile | null;
  sdk: SdkStatus;
  /** Localhost status bridge URL, or null if it is not running. */
  statusBridgeUrl: string | null;
}

export type ExportFormat = 'json' | 'markdown';

export interface HushkeyApi {
  getState(): Promise<AppState>;
  getConsent(): Promise<ConsentRecord>;
  /** Records the explicit camera consent decision. Declining stops any session. */
  setConsent(granted: boolean): Promise<ConsentRecord>;
  /** Null until consent is granted or when no PRESAGE_API_KEY is configured. */
  getSdkConfig(): Promise<SdkRendererConfig | null>;
  requestCamera(): Promise<boolean>;
  start(): Promise<Result<EngineStatus>>;
  stop(): Promise<Result<EngineStatus>>;
  /** Pass true to skip breathing and switch with blinks only. */
  calibrate(blinkOnly?: boolean): Promise<Result<CalibrationStatus>>;
  cancelCalibrate(): Promise<Result<CalibrationStatus>>;
  fallback(input: FallbackInput): Promise<Result<SwitchEvent[]>>;
  setMode(mode: Mode): Promise<Result<EngineStatus>>;
  exportLog(format: ExportFormat): Promise<Result<{ path: string } | null>>;
  setHelp(active: boolean): Promise<void>;
  /** Saves the person's Presage key on this computer, for builds that ship without one. */
  setApiKey(key: string): Promise<Result<EngineStatus>>;
  /** Serves the caregiver phone page on the local network; resolves to its URL. */
  setPhoneAlert(enabled: boolean): Promise<Result<string | null>>;
  /** Normalised SmartSpectra frames from the renderer adapter. */
  reportFrames(frames: SignalFrame[]): void;
  reportValidation(code: number): void;
  reportSdkEvent(status: string): void;
  onStatus(listener: (status: EngineStatus) => void): () => void;
  onAction(listener: (event: SwitchEvent) => void): () => void;
  onCalibration(listener: (status: CalibrationStatus) => void): () => void;
}

declare global {
  interface Window {
    hushkey: HushkeyApi;
  }
}
