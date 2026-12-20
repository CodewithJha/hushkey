import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getBridge,
  type CalibrationStatus,
  type EngineStatus,
  type FallbackKind,
  type Mode,
  type HushkeyApi,
  type HushkeyCameraInstance,
  type SwitchAction,
  type SwitchEvent,
} from './bridge';

export type InputMode = 'desktop' | 'fallback';

export interface Engine {
  mode: InputMode;
  bridge: HushkeyApi | null;
  status: EngineStatus | null;
  calibration: CalibrationStatus | null;
  lastEvent: SwitchEvent | null;
  /** True once the user chose a path on the consent screen. */
  decided: boolean;
  /** True when camera consent was granted and the camera path is in use. */
  usingCamera: boolean;
  pausedByCaregiver: boolean;
  error: string | null;
  cameraHint: string | null;
  previewStream: MediaStream | null;
  grantConsent(): Promise<boolean>;
  useFallback(): void;
  startCalibration(): Promise<void>;
  cancelCalibration(): Promise<void>;
  setPaused(paused: boolean): Promise<void>;
  revokeConsent(): Promise<void>;
  reportFallback(kind: FallbackKind, action: SwitchAction): void;
  setMode(mode: Mode): void;
}

/**
 * Connects to window.hushkey when present. In a plain browser there is no
 * bridge, so the engine reports fallback mode and never invents signal data.
 */
export function useEngine(): Engine {
  const bridgeRef = useRef<HushkeyApi | null>(getBridge());
  const bridge = bridgeRef.current;
  const mode: InputMode = bridge ? 'desktop' : 'fallback';
  const cameraRef = useRef<HushkeyCameraInstance | null>(null);

  const [status, setStatus] = useState<EngineStatus | null>(null);
  const [calibration, setCalibration] = useState<CalibrationStatus | null>(null);
  const [lastEvent, setLastEvent] = useState<SwitchEvent | null>(null);
  const [decided, setDecided] = useState(false);
  const [usingCamera, setUsingCamera] = useState(false);
  const [paused, setPausedState] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cameraHint, setCameraHint] = useState<string | null>(null);
  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null);

  useEffect(() => {
    if (!bridge) return;
    let alive = true;
    bridge
      .getState()
      .then((s) => {
        if (!alive) return;
        setStatus(s.status);
        setCalibration(s.status.calibration);
      })
      .catch((e: unknown) => alive && setError(String(e)));
    const offs = [
      bridge.onStatus((s) => {
        setStatus(s);
        setCalibration(s.calibration);
        setPausedState(s.paused || s.readiness === 'paused');
      }),
      bridge.onCalibration((c) => setCalibration(c)),
      bridge.onAction((e) => setLastEvent(e)),
    ];
    return () => {
      alive = false;
      offs.forEach((off) => off());
    };
  }, [bridge]);

  const grantConsent = useCallback(async () => {
    if (!bridge) return false;
    setError(null);
    try {
      const consent = await bridge.setConsent(true);
      if (!consent.granted) {
        setError('Consent was not recorded.');
        return false;
      }
      const started = await bridge.start();
      if (!started.ok) {
        setError(started.error);
        return false;
      }
      setStatus(started.value);
      if (!window.HushkeyCamera) {
        setError('The SmartSpectra camera adapter (smartspectra.js) is not loaded. Keyboard and dwell still work.');
        setDecided(true);
        return false;
      }
      const camera = new window.HushkeyCamera({
        onPreview: (stream) => setPreviewStream(stream),
        onValidation: (_code, hint) => setCameraHint(hint || null),
        onError: (message) => setError(message),
      });
      cameraRef.current = camera;
      const problem = await camera.start();
      setDecided(true);
      if (problem) {
        setError(problem);
        setUsingCamera(false);
        return false;
      }
      setUsingCamera(true);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setDecided(true);
      return false;
    }
  }, [bridge]);

  const useFallback = useCallback(() => {
    setDecided(true);
    setUsingCamera(false);
  }, []);

  const startCalibration = useCallback(async () => {
    if (!bridge) return;
    try {
      const r = await bridge.calibrate();
      if (r.ok) setCalibration(r.value);
      else setError(r.error);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [bridge]);

  // The backend has no cancel call; leaving calibration simply switches the UI to fallback input.
  const cancelCalibration = useCallback(async () => {}, []);

  const setPaused = useCallback(
    async (p: boolean) => {
      setPausedState(p);
      if (!bridge) return;
      try {
        const r = await bridge.fallback({ kind: 'caregiver', action: p ? 'PAUSE' : 'RESUME' });
        if (!r.ok) setError(r.error);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [bridge],
  );

  const revokeConsent = useCallback(async () => {
    if (!bridge) return;
    try {
      await cameraRef.current?.stop();
      cameraRef.current = null;
      setPreviewStream(null);
      await bridge.stop();
      await bridge.setConsent(false);
      setUsingCamera(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [bridge]);

  // Log keyboard / dwell input with the backend so session logs are complete. The UI acts on it locally.
  const reportFallback = useCallback(
    (kind: FallbackKind, action: SwitchAction) => {
      if (!bridge) return;
      bridge.fallback({ kind, action }).catch(() => undefined);
    },
    [bridge],
  );

  const setMode = useCallback(
    (m: Mode) => {
      if (!bridge) return;
      bridge.setMode(m).catch(() => undefined);
    },
    [bridge],
  );

  return {
    mode,
    bridge,
    status,
    calibration,
    lastEvent,
    decided,
    usingCamera,
    pausedByCaregiver: paused,
    error,
    cameraHint,
    previewStream,
    grantConsent,
    useFallback,
    startCalibration,
    cancelCalibration,
    setPaused,
    revokeConsent,
    reportFallback,
    setMode,
  };
}
