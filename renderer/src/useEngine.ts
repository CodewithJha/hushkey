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
import { downloadText, LocalSessionLog } from './localLog';
import { pushSignal, resetSignal } from './LiveSignal';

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
  /** The screen should move the highlight itself: blinks are the only gesture that can be read. */
  autoScan: boolean;
  previewStream: MediaStream | null;
  /** True while the camera and SDK are starting. */
  starting: boolean;
  /** Address of the caregiver phone page while it is on. */
  phoneUrl: string | null;
  setPhoneUrl(url: string | null): void;
  grantConsent(): Promise<boolean>;
  saveApiKey(key: string): Promise<boolean>;
  useFallback(): void;
  /** Turns the camera off and releases it. */
  stopCamera(): Promise<void>;
  startCalibration(blinkOnly?: boolean): Promise<void>;
  cancelCalibration(): Promise<void>;
  setPaused(paused: boolean): Promise<void>;
  revokeConsent(): Promise<void>;
  reportFallback(kind: FallbackKind, action: SwitchAction): void;
  setMode(mode: Mode): void;
  exportLog(format: 'json' | 'markdown'): Promise<{ ok: true; path: string | null } | { ok: false; error: string }>;
  recordLocal(kind: 'workspace' | 'action', detail: string, source?: string): void;
  /** Tells the desktop app a help alert started or ended. */
  setHelp(active: boolean): void;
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
  const localLog = useRef(new LocalSessionLog());

  const [status, setStatus] = useState<EngineStatus | null>(null);
  const [calibration, setCalibration] = useState<CalibrationStatus | null>(null);
  const [lastEvent, setLastEvent] = useState<SwitchEvent | null>(null);
  const [decided, setDecided] = useState(false);
  const [usingCamera, setUsingCamera] = useState(false);
  const [paused, setPausedState] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cameraHint, setCameraHint] = useState<string | null>(null);
  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null);
  const [starting, setStarting] = useState(false);
  const startingRef = useRef(false);
  const [phoneUrl, setPhoneUrl] = useState<string | null>(null);
  const retryableError = useRef(false);

  // Breathing can drop out mid-use (chest hidden, weak reading). The delays stop flicker.
  const breathWeak = status?.readiness === 'ready' && ['low_confidence', 'unstable', 'camera_not_ready'].includes(status.reason);
  const [breathLost, setBreathLost] = useState(false);
  useEffect(() => {
    if (breathWeak === breathLost) return;
    const id = window.setTimeout(() => setBreathLost(breathWeak), breathWeak ? 5000 : 2000);
    return () => window.clearTimeout(id);
  }, [breathWeak, breathLost]);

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
        // Not readiness: a stopped camera also reads 'paused', and that must not lock keyboard and dwell.
        setPausedState(s.paused);
      }),
      bridge.onCalibration((c) => setCalibration(c)),
      bridge.onAction((e) => setLastEvent(e)),
    ];
    return () => {
      alive = false;
      offs.forEach((off) => off());
    };
  }, [bridge]);

  const stopCamera = useCallback(async () => {
    const camera = cameraRef.current;
    cameraRef.current = null;
    setPreviewStream(null);
    setUsingCamera(false);
    resetSignal();
    await camera?.stop().catch(() => undefined);
  }, []);

  const grantConsent = useCallback(async () => {
    if (!bridge || startingRef.current) return false;
    startingRef.current = true;
    setStarting(true);
    setError(null);
    try {
      await stopCamera();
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
        onSignal: (frame) => {
          pushSignal(frame);
          if (!retryableError.current) return;
          retryableError.current = false;
          setError(null);
        },
        onValidation: (_code, hint) => setCameraHint(hint || null),
        onError: (message, retryable) => {
          retryableError.current = retryable;
          setError(message);
        },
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
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  }, [bridge, stopCamera]);

  const saveApiKey = useCallback(
    async (key: string) => {
      if (!bridge) return false;
      try {
        const r = await bridge.setApiKey(key);
        setError(r.ok ? null : r.error);
        if (r.ok) setStatus(r.value);
        return r.ok;
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return false;
      }
    },
    [bridge],
  );

  // Choosing keyboard and dwell turns the camera off, not only the screen's use of it.
  const useFallback = useCallback(() => {
    setDecided(true);
    setError(null);
    void stopCamera();
    void bridge?.stop();
  }, [bridge, stopCamera]);

  const startCalibration = useCallback(async (blinkOnly?: boolean) => {
    if (!bridge) return;
    try {
      const r = await bridge.calibrate(blinkOnly);
      if (r.ok) setCalibration(r.value);
      else setError(r.error);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [bridge]);

  const cancelCalibration = useCallback(async () => {
    if (!bridge) return;
    try {
      const r = await bridge.cancelCalibrate();
      if (r.ok) setCalibration(r.value);
      else setError(r.error);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [bridge]);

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
      await stopCamera();
      await bridge.stop();
      await bridge.setConsent(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [bridge, stopCamera]);

  // Log keyboard / dwell input with the backend so session logs are complete. The UI acts on it locally.
  const reportFallback = useCallback(
    (kind: FallbackKind, action: SwitchAction) => {
      if (bridge) bridge.fallback({ kind, action }).catch(() => undefined);
      else localLog.current.record({ kind: 'action', at: Date.now(), action, source: kind });
    },
    [bridge],
  );

  const recordLocal = useCallback((kind: 'workspace' | 'action', detail: string, source?: string) => {
    if (bridge) return;
    if (kind === 'workspace') localLog.current.record({ kind: 'workspace', at: Date.now(), name: detail });
    else localLog.current.record({ kind: 'action', at: Date.now(), action: detail, source: source ?? 'ui' });
  }, [bridge]);

  const exportLog = useCallback(
    async (format: 'json' | 'markdown') => {
      if (bridge) {
        try {
          const r = await bridge.exportLog(format);
          if (!r.ok) return { ok: false as const, error: r.error };
          return { ok: true as const, path: r.value?.path ?? null };
        } catch (e) {
          return { ok: false as const, error: e instanceof Error ? e.message : String(e) };
        }
      }
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      localLog.current.record({ kind: 'export', at: Date.now(), format });
      if (format === 'markdown') {
        downloadText('hushkey-session-' + stamp + '.md', localLog.current.toMarkdown(), 'text/markdown;charset=utf-8');
      } else {
        downloadText('hushkey-session-' + stamp + '.json', JSON.stringify(localLog.current.toJSON(), null, 2), 'application/json');
      }
      return { ok: true as const, path: null };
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

  const setHelp = useCallback(
    (active: boolean) => {
      bridge?.setHelp(active).catch(() => undefined);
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
    autoScan: usingCamera && status?.readiness === 'ready' && (status.blinkOnly || breathLost),
    previewStream,
    starting,
    phoneUrl,
    setPhoneUrl,
    grantConsent,
    saveApiKey,
    useFallback,
    stopCamera,
    startCalibration,
    cancelCalibration,
    setPaused,
    revokeConsent,
    reportFallback,
    setMode,
    exportLog,
    recordLocal,
    setHelp,
  };
}
