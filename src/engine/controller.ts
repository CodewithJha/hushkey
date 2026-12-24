/**
 * Session controller: wires the signal gate, calibration, switch machine and
 * session logger into one object the Electron main process drives.
 */
import { Calibration, isCollecting, type CalibrationProfile, type CalibrationStatus } from './calibration';
import { EyeClosure } from './eyeClosure';
import { SessionLogger } from './sessionLogger';
import { SignalGate, type GateContext } from './signalGate';
import { SwitchMachine, type FallbackInput, type LiveGesture } from './switchMachine';
import type { GatedFrame, QualityBand, Readiness, SignalFrame, SwitchEvent } from './types';

export type Mode = 'reading' | 'phrases' | 'media' | 'help';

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
  /** Calibrated without breathing: the UI scans by itself and blinks select. */
  blinkOnly: boolean;
  sdk: SdkStatus;
  /** Live exhale and blink-hold progress. Timings only; never raw traces. */
  gesture: LiveGesture;
}

export interface SdkStatus {
  loaded: boolean;
  version: string | null;
  error: string | null;
  keyConfigured: boolean;
}

export interface ControllerOutput {
  status: EngineStatus;
  events: SwitchEvent[];
  gated: GatedFrame | null;
}

/** Everything that can change the engine's mind, stamped with when it arrived. */
export type EngineInput = { t: number } & (
  | { kind: 'start'; profile: CalibrationProfile | null; validation?: number }
  | { kind: 'stop' }
  | { kind: 'calibrate'; blinkOnly?: boolean }
  | { kind: 'cancel' }
  | { kind: 'validation'; code: number }
  | { kind: 'fallback'; input: FallbackInput }
  | { kind: 'frame'; frame: SignalFrame }
);

export class HushkeyController {
  /** Set to record a session; see replay.ts. */
  onInput: ((input: EngineInput) => void) | null = null;
  readonly logger = new SessionLogger();
  private readonly gate = new SignalGate();
  private readonly calibration: Calibration;
  private readonly machine = new SwitchMachine();
  private eyes = new EyeClosure();
  private running = false;
  private paused = false;
  private mode: Mode = 'reading';
  private profile: CalibrationProfile | null = null;
  private validationCode: number | undefined;
  private lastGated: GatedFrame | null = null;
  private lastReadiness: Readiness | null = null;
  private lastTalking = false;
  private sdk: SdkStatus = { loaded: false, version: null, error: null, keyConfigured: false };

  constructor(private readonly clock: () => number = () => Date.now()) {
    this.calibration = new Calibration(clock);
  }

  setSdkStatus(sdk: SdkStatus): void {
    this.sdk = sdk;
  }

  setProfile(profile: CalibrationProfile | null): void {
    this.profile = profile;
    this.machine.setProfile(profile);
    this.calibration.adopt(profile);
  }

  getProfile(): CalibrationProfile | null {
    return this.profile;
  }

  setMode(mode: Mode): void {
    this.mode = mode;
  }

  start(): EngineStatus {
    if (!this.running) {
      this.running = true;
      this.paused = false;
      this.gate.reset();
      this.eyes = new EyeClosure();
      this.machine.reset();
      this.lastGated = null;
      this.logger.record({ kind: 'session_start', at: this.clock() });
      const validation = this.validationCode === undefined ? {} : { validation: this.validationCode };
      this.onInput?.({ t: this.clock(), kind: 'start', profile: this.profile, ...validation });
    }
    return this.status();
  }

  stop(): EngineStatus {
    if (this.running) {
      this.running = false;
      // A stopped session is not a caregiver pause; keyboard and dwell must keep working.
      this.paused = false;
      this.machine.reset();
      this.lastGated = null;
      this.logger.record({ kind: 'session_stop', at: this.clock() });
      this.onInput?.({ t: this.clock(), kind: 'stop' });
    }
    return this.status();
  }

  calibrate(blinkOnly = false): CalibrationStatus {
    this.onInput?.({ t: this.clock(), kind: 'calibrate', ...(blinkOnly ? { blinkOnly } : {}) });
    // Recalibrating starts from the caregiver panel, which pauses; a paused gate would accept nothing.
    this.paused = false;
    if (blinkOnly) {
      const before = this.calibration.currentPhase;
      const done = this.calibration.blinkOnly();
      this.noteCalibration(before === 'done' ? 'idle' : before, done);
      return done;
    }
    const s = this.calibration.start();
    this.logger.record({ kind: 'calibration_start', at: this.clock() });
    return s;
  }

  /** Stop calibration and restore the previous profile, if any. */
  cancelCalibration(): CalibrationStatus {
    this.onInput?.({ t: this.clock(), kind: 'cancel' });
    const phase = this.calibration.currentPhase;
    const s = this.calibration.cancel();
    if (isCollecting(phase) || phase === 'failed') {
      this.logger.record({ kind: 'calibration_cancelled', at: this.clock() });
    }
    return s;
  }

  setValidation(code: number): void {
    if (this.running && code !== this.validationCode) this.onInput?.({ t: this.clock(), kind: 'validation', code });
    this.validationCode = code;
  }

  frame(frame: SignalFrame): ControllerOutput {
    if (!this.running) return { status: this.status(), events: [], gated: null };
    this.onInput?.({ t: this.clock(), kind: 'frame', frame });
    const calibrating = this.isCalibrating();
    const gated = this.gate.process(this.eyes.apply(frame), this.context(calibrating));
    this.lastGated = gated;
    this.noteReadiness(gated);

    let events: SwitchEvent[] = [];
    if (calibrating) {
      const before = this.calibration.currentPhase;
      const s = this.calibration.push(gated);
      this.noteCalibration(before, s);
    } else if (this.profile) {
      events = this.machine.push(gated);
      this.noteMachine(events);
    }
    return { status: this.status(), events, gated };
  }

  tick(now = this.clock()): ControllerOutput {
    let events: SwitchEvent[] = [];
    if (this.running) this.noteStale(now);
    if (this.running && this.isCalibrating()) {
      const before = this.calibration.currentPhase;
      const s = this.calibration.tick(now);
      this.noteCalibration(before, s);
    } else if (this.running) {
      events = this.machine.tick(now);
      this.noteMachine(events);
    }
    return { status: this.status(), events, gated: this.lastGated };
  }

  fallback(input: FallbackInput): ControllerOutput {
    const now = this.clock();
    this.onInput?.({ t: now, kind: 'fallback', input });
    const events: SwitchEvent[] = [];
    if (input.action === 'PAUSE') this.paused = true;
    if (input.action === 'RESUME') this.paused = false;
    if (input.action === 'PAUSE' || input.action === 'RESUME') {
      events.push({ action: input.action, source: input.kind, at: now });
      this.logger.record({ kind: 'action', at: now, action: input.action, source: input.kind });
    } else {
      const before = this.machine.suppressed.length;
      events.push(...this.machine.fallback(input, now));
      for (const e of events) this.logger.record({ kind: 'action', at: e.at, action: e.action, source: e.source });
      for (const s of this.machine.suppressed.slice(before)) {
        this.logger.record({ kind: 'suppressed', at: s.at, source: s.source, reason: s.reason });
      }
    }
    return { status: this.status(), events, gated: this.lastGated };
  }

  status(): EngineStatus {
    const calibrating = this.isCalibrating();
    let readiness: Readiness;
    let reason: string;
    let quality: QualityBand = this.lastGated?.quality ?? 'none';
    if (!this.running) {
      readiness = this.profile ? 'paused' : 'uncalibrated';
      reason = 'stopped';
      quality = 'none';
    } else if (this.paused) {
      readiness = 'paused';
      reason = 'paused';
    } else if (this.lastGated) {
      readiness = this.lastGated.readiness;
      reason = this.lastGated.reason;
    } else if (calibrating) {
      readiness = 'calibrating';
      reason = 'calibrating';
    } else {
      readiness = this.profile ? 'low_signal' : 'uncalibrated';
      reason = this.profile ? 'no_signal' : 'uncalibrated';
    }
    return {
      running: this.running,
      paused: this.paused,
      readiness,
      quality,
      reason,
      talking: this.lastGated?.talking ?? false,
      mode: this.mode,
      calibration: this.calibration.status(),
      calibrated: this.profile !== null,
      blinkOnly: this.profile?.blinkOnly === true,
      sdk: this.sdk,
      gesture: this.machine.live(this.clock()),
    };
  }

  /** When frames stop arriving, mark the last gated frame stale so the UI stays honest. */
  private noteStale(now: number): void {
    if (!this.lastGated) return;
    const stale = this.gate.readinessWithoutFrame(this.context(this.isCalibrating()), now);
    if (stale.reason !== 'stale') return;
    if (this.lastGated.readiness === 'low_signal' && this.lastGated.reason === 'stale') return;
    this.lastGated = {
      ...this.lastGated,
      readiness: stale.readiness,
      reason: stale.reason,
      breathUsable: false,
      blinkUsable: false,
      talking: false,
      breathTrace: [],
      blink: [],
    };
    this.noteReadiness(this.lastGated);
    this.machine.reset();
  }

  private isCalibrating(): boolean {
    return isCollecting(this.calibration.currentPhase);
  }

  private context(calibrating: boolean): GateContext {
    const ctx: GateContext = { calibrated: this.profile !== null, calibrating, paused: this.paused };
    if (this.validationCode !== undefined) ctx.validationCode = this.validationCode;
    return ctx;
  }

  private noteReadiness(g: GatedFrame): void {
    if (g.readiness !== this.lastReadiness) {
      this.logger.record({ kind: 'readiness', at: g.receivedAt, readiness: g.readiness, quality: g.quality, reason: g.reason });
      this.lastReadiness = g.readiness;
    }
    if (g.talking !== this.lastTalking) {
      this.logger.record({ kind: 'talking', at: g.receivedAt, talking: g.talking });
      this.lastTalking = g.talking;
    }
  }

  private noteCalibration(before: string, s: CalibrationStatus): void {
    if (s.phase === before) return;
    if (s.phase === 'done' && s.profile) {
      this.setProfile(s.profile);
      this.logger.record({
        kind: 'calibration_done',
        at: this.clock(),
        restingCycleMs: s.profile.restingCycleMs,
        deliberateExhaleMs: s.profile.deliberateExhaleMs,
        heldBlinkMs: s.profile.heldBlinkMs,
      });
    } else if (s.phase === 'failed') {
      this.logger.record({ kind: 'calibration_failed', at: this.clock(), reason: s.failure ?? 'unknown' });
    }
  }

  private noteMachine(events: SwitchEvent[]): void {
    for (const e of events) this.logger.record({ kind: 'action', at: e.at, action: e.action, source: e.source });
    const fresh = this.machine.suppressed.splice(0);
    for (const s of fresh) this.logger.record({ kind: 'suppressed', at: s.at, source: s.source, reason: s.reason });
  }
}
