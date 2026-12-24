/**
 * Renderer-side SmartSpectra adapter for the UI.
 *
 * Starts the real SmartSpectra renderer SDK only after the user has consented
 * and only when an API key is configured. It requests chest/abdomen breathing,
 * breathing rate, face landmarks, blinking and talking, decodes each metrics packet and
 * forwards normalised frames to the main-process engine. No frames are stored
 * and telemetry is always off.
 *
 * Usage from the UI:
 *   const camera = new HushkeyCamera({ onPreview, onError, onValidation });
 *   await camera.start();
 *   await camera.stop();
 */
import {
  MetricType,
  ProcessingStatus,
  SmartSpectraErrorCode,
  SmartSpectraSDK,
  ValidationCode,
} from '@smartspectra/node-sdk/renderer';
import { decodeMetrics } from '@smartspectra/node-sdk/messages';
import { toSignalFrame } from '../shared/metrics';
import type { SignalFrame } from '../engine/types';
import { CAMERA_CONSTRAINTS, lockCamera, sizedForSdk } from './capture';

export const REQUESTED_METRICS = [
  MetricType.CHEST_BREATHING,
  MetricType.ABDOMEN_BREATHING,
  MetricType.BREATHING_RATE,
  MetricType.FACE_LANDMARKS,
  MetricType.BLINKING,
  MetricType.TALKING,
];

export interface CameraCallbacks {
  onPreview?(stream: MediaStream): void;
  /** Each decoded packet, for the live drawings on screen. */
  onSignal?(frame: SignalFrame): void;
  onError?(message: string, retryable: boolean): void;
  onValidation?(code: number, hint: string): void;
}

export const VALIDATION_HINTS: Partial<Record<number, string>> = {
  [ValidationCode.kNoFaceFound]: 'No face in view. Face the camera.',
  [ValidationCode.kMultipleFacesFound]: 'More than one face in view.',
  [ValidationCode.kFaceNotCentered]: 'Centre your face in the camera.',
  [ValidationCode.kTooDark]: 'Too dark. Add light in front of you.',
  [ValidationCode.kTooBright]: 'Too bright. Avoid light shining into the camera.',
  [ValidationCode.kChestNotVisible]: 'Move back so your chest is visible.',
  [ValidationCode.kExcessiveMotion]: 'Hold still for a moment.',
  [ValidationCode.kFaceTooClose]: 'A little further from the camera.',
  [ValidationCode.kFaceTooFar]: 'A little closer to the camera.',
};

const ERROR_TEXT: Partial<Record<number, string>> = {
  [SmartSpectraErrorCode.kAuthenticationFailed]: 'Presage rejected the API key.',
  [SmartSpectraErrorCode.kCreditExhausted]: 'Presage credits are used up for this account.',
  [SmartSpectraErrorCode.kNetworkError]: 'Cannot reach Presage to validate the API key.',
  [SmartSpectraErrorCode.kMetricNotAuthorized]: 'This API key is not authorised for a requested signal.',
  [SmartSpectraErrorCode.kInputUnavailable]: 'The camera is unavailable or in use by another app.',
};

export class HushkeyCamera {
  private sdk: SmartSpectraSDK | null = null;
  private camera: MediaStream | null = null;

  constructor(private readonly cb: CameraCallbacks = {}) {}

  get active(): boolean {
    return this.sdk !== null;
  }

  /** Returns null on success, or a reason the camera could not start. */
  async start(): Promise<string | null> {
    const api = window.hushkey;
    const consent = await api.getConsent();
    if (!consent.granted) return 'Camera consent has not been given.';
    const config = await api.getSdkConfig();
    if (!config) return 'No Presage API key yet. Add it on the first screen, or use keyboard / dwell.';
    const state = await api.getState();
    if (!state.sdk.loaded) return state.sdk.error ?? 'SmartSpectra SDK not loaded.';
    if (!(await api.requestCamera())) return 'Camera access is off. Turn it on in System Settings > Privacy & Security > Camera, then quit and reopen Hushkey.';

    await this.stop();
    try {
      this.camera = await navigator.mediaDevices.getUserMedia(CAMERA_CONSTRAINTS);
    } catch {
      return ERROR_TEXT[SmartSpectraErrorCode.kInputUnavailable]!;
    }
    // Unplugging ends the track without any SDK error.
    this.camera.getVideoTracks()[0]?.addEventListener('ended', () => this.cb.onError?.('The camera stopped. Check it is connected.', false));
    const sdk = new SmartSpectraSDK({
      apiKey: config.apiKey,
      requestedMetrics: REQUESTED_METRICS,
      enableTelemetry: false,
      enableAccumulatedOutput: false,
    });
    this.sdk = sdk;
    const frames = sizedForSdk(this.camera);
    sdk.useMediaStream(frames);
    this.cb.onPreview?.(frames);

    // Running means the camera has had time to settle.
    sdk.on('processingStatus', (status) => {
      if (status === ProcessingStatus.kRunning && this.camera) lockCamera(this.camera);
    });
    sdk.on('validationStatus', (code, _ts, hint) => {
      api.reportValidation(code);
      // The SDK words a hint even when all is well, which would read as a warning.
      this.cb.onValidation?.(code, code === ValidationCode.kOk ? '' : (VALIDATION_HINTS[code] ?? hint ?? ''));
    });
    sdk.on('error', (code, message, retryable) => {
      const text = ERROR_TEXT[code] ?? message;
      api.reportSdkEvent('error: ' + text);
      this.cb.onError?.(text, retryable);
    });
    sdk.on('metrics', (buf) => {
      try {
        const frame = toSignalFrame(decodeMetrics(buf), Date.now());
        api.reportFrames([frame]);
        this.cb.onSignal?.(frame);
      } catch (err) {
        api.reportSdkEvent('metrics decode failed: ' + String(err).slice(0, 80));
      }
    });

    try {
      await sdk.start();
      api.reportSdkEvent('started');
      return null;
    } catch (err) {
      await this.stop().catch(() => {});
      const { code } = err as { code?: keyof typeof ERROR_TEXT };
      return (code !== undefined && ERROR_TEXT[code]) || 'SmartSpectra could not start (' + (err instanceof Error ? err.message : String(err)) + ').';
    }
  }

  async stop(): Promise<void> {
    const sdk = this.sdk;
    this.sdk = null;
    // The SDK only releases cameras it opened itself.
    this.camera?.getTracks().forEach((t) => t.stop());
    this.camera = null;
    if (!sdk) return;
    try {
      await sdk.stop();
    } finally {
      sdk.destroy();
      window.hushkey.reportSdkEvent('stopped');
    }
  }
}

declare global {
  interface Window {
    HushkeyCamera: typeof HushkeyCamera;
  }
}

window.HushkeyCamera = HushkeyCamera;
