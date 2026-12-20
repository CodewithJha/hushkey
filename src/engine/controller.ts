/**
 * Session controller: wires the signal gate, calibration, switch machine and
 * session logger into one object the Electron main process drives.
 */
import { Calibration, type CalibrationProfile, type CalibrationStatus } from './calibration';
import { SessionLogger } from './sessionLogger';
import { SignalGate, type GateContext } from './signalGate';
import { SwitchMachine, type FallbackInput } from './switchMachine';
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
  sdk: SdkStatus;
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

export class HushkeyController {
  readonly logger = new SessionLogger();
  private readonly gate = new SignalGate();
  private readonly calibration: Calibration;
  private readonly machine = new SwitchMachine();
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
      this.logger.record({ kind: 'session_start', at: this.clock() });
    }
    return this.status();
  }

  stop(): EngineStatus {
    if (this.running) {
      this.running = false;
      this.logger.record({ kind: 'session_stop', at: this.clock() });
    }
    return this.status();
  }

  calibrate(): CalibrationStatus {
    const s = this.calibration.start();
    this.logger.record({ kind: 'calibration_start', at: this.clock() });
    return s;
  }

  setValidation(code: number): void {
    this.validationCode = code;
  }

  frame(frame: SignalFrame): ControllerOutput {
    if (!this.running) return { status: this.status(), events: [], gated: null };
    const calibrating = this.isCalibrating();
    const gated = this.gate.process(frame, this.context(calibrating));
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
      sdk: this.sdk,
    };
  }

  private isCalibrating(): boolean {
    const p = this.calibration.currentPhase;
    return p === 'rest' || p === 'prompt_slow_exhale';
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
