/**
 * Local, privacy-safe session log.
 *
 * Records gesture triggers, readiness/signal-quality changes, fallback use and
 * calibration outcomes. Never records video frames, images, raw trace values,
 * names or any other personal data.
 */
import type { ActionSource, QualityBand, Readiness, SwitchAction } from './types';

export type LogEvent =
  | { kind: 'session_start'; at: number }
  | { kind: 'session_stop'; at: number }
  | { kind: 'consent'; at: number; granted: boolean }
  | { kind: 'calibration_start'; at: number }
  | { kind: 'calibration_done'; at: number; restingCycleMs: number; deliberateExhaleMs: number; heldBlinkMs: number }
  | { kind: 'calibration_failed'; at: number; reason: string }
  | { kind: 'calibration_cancelled'; at: number }
  | { kind: 'readiness'; at: number; readiness: Readiness; quality: QualityBand; reason: string }
  | { kind: 'talking'; at: number; talking: boolean }
  | { kind: 'help'; at: number; active: boolean }
  | { kind: 'action'; at: number; action: SwitchAction; source: ActionSource }
  | { kind: 'suppressed'; at: number; source: ActionSource; reason: string }
  | { kind: 'sdk'; at: number; status: string };

export interface SessionSummary {
  startedAt: number | null;
  endedAt: number | null;
  durationMs: number;
  actions: number;
  bySource: Record<string, number>;
  byAction: Record<string, number>;
  fallbacks: number;
  suppressed: number;
  readinessChanges: number;
  lowSignalEpisodes: number;
  talkingEpisodes: number;
  calibrationsCompleted: number;
  calibrationsFailed: number;
  calibrationsCancelled: number;
}

export interface SessionLogExport {
  app: 'Hushkey';
  format: 1;
  privacy: string;
  exportedAt: string;
  summary: SessionSummary;
  events: LogEvent[];
}

const PRIVACY_NOTE =
  'Local event log only. No video, images, raw signal traces or personal data are recorded.';

export class SessionLogger {
  private events: LogEvent[] = [];

  constructor(private readonly maxEvents = 20_000) {}

  record(event: LogEvent): void {
    this.events.push(event);
    if (this.events.length > this.maxEvents) this.events.splice(0, this.events.length - this.maxEvents);
  }

  all(): readonly LogEvent[] {
    return this.events;
  }

  clear(): void {
    this.events = [];
  }

  summary(): SessionSummary {
    const s: SessionSummary = {
      startedAt: null,
      endedAt: null,
      durationMs: 0,
      actions: 0,
      bySource: {},
      byAction: {},
      fallbacks: 0,
      suppressed: 0,
      readinessChanges: 0,
      lowSignalEpisodes: 0,
      talkingEpisodes: 0,
      calibrationsCompleted: 0,
      calibrationsFailed: 0,
      calibrationsCancelled: 0,
    };
    let lastReadiness: Readiness | null = null;
    for (const e of this.events) {
      if (e.kind === 'session_start' && s.startedAt === null) s.startedAt = e.at;
      if (e.kind === 'session_stop') s.endedAt = e.at;
      if (e.kind === 'action') {
        s.actions++;
        s.bySource[e.source] = (s.bySource[e.source] ?? 0) + 1;
        s.byAction[e.action] = (s.byAction[e.action] ?? 0) + 1;
        if (e.source === 'dwell' || e.source === 'keyboard' || e.source === 'caregiver') s.fallbacks++;
      }
      if (e.kind === 'suppressed') s.suppressed++;
      if (e.kind === 'readiness' && e.readiness !== lastReadiness) {
        s.readinessChanges++;
        if (e.readiness === 'low_signal') s.lowSignalEpisodes++;
        lastReadiness = e.readiness;
      }
      if (e.kind === 'talking' && e.talking) s.talkingEpisodes++;
      if (e.kind === 'calibration_done') s.calibrationsCompleted++;
      if (e.kind === 'calibration_failed') s.calibrationsFailed++;
      if (e.kind === 'calibration_cancelled') s.calibrationsCancelled++;
    }
    const last = this.events.at(-1)?.at ?? null;
    const end = s.endedAt ?? last;
    if (s.startedAt !== null && end !== null) s.durationMs = Math.max(0, end - s.startedAt);
    return s;
  }

  toJSON(exportedAt = new Date()): SessionLogExport {
    return {
      app: 'Hushkey',
      format: 1,
      privacy: PRIVACY_NOTE,
      exportedAt: exportedAt.toISOString(),
      summary: this.summary(),
      events: [...this.events],
    };
  }

  toMarkdown(exportedAt = new Date()): string {
    const s = this.summary();
    const iso = (t: number | null): string => (t === null ? '-' : new Date(t).toISOString());
    const lines = [
      '# Hushkey session log',
      '',
      PRIVACY_NOTE,
      '',
      'Exported: ' + exportedAt.toISOString(),
      '',
      '## Summary',
      '',
      '| Measure | Value |',
      '| --- | --- |',
      '| Session start | ' + iso(s.startedAt) + ' |',
      '| Session end | ' + iso(s.endedAt) + ' |',
      '| Duration (s) | ' + (s.durationMs / 1000).toFixed(1) + ' |',
      '| Actions | ' + s.actions + ' |',
      '| Fallback activations | ' + s.fallbacks + ' |',
      '| Suppressed gestures | ' + s.suppressed + ' |',
      '| Low-signal episodes | ' + s.lowSignalEpisodes + ' |',
      '| Talking episodes | ' + s.talkingEpisodes + ' |',
      '| Calibrations completed | ' + s.calibrationsCompleted + ' |',
      '| Calibrations failed | ' + s.calibrationsFailed + ' |',
      '| Calibrations cancelled | ' + s.calibrationsCancelled + ' |',
      '',
      '### Actions by source',
      '',
      '| Source | Count |',
      '| --- | --- |',
      ...Object.entries(s.bySource).map(([k, v]) => '| ' + k + ' | ' + v + ' |'),
      '',
      '## Events',
      '',
      '| Time | Event | Detail |',
      '| --- | --- | --- |',
    ];
    for (const e of this.events) {
      lines.push('| ' + new Date(e.at).toISOString() + ' | ' + e.kind + ' | ' + detail(e) + ' |');
    }
    return lines.join('\n') + '\n';
  }
}

function detail(e: LogEvent): string {
  switch (e.kind) {
    case 'consent':
      return e.granted ? 'granted' : 'declined';
    case 'calibration_done':
      return 'resting cycle ' + e.restingCycleMs + ' ms, deliberate exhale >= ' + e.deliberateExhaleMs + ' ms, held blink >= ' + e.heldBlinkMs + ' ms';
    case 'calibration_failed':
      return e.reason;
    case 'calibration_cancelled':
      return 'cancelled';
    case 'readiness':
      return e.readiness + ' (' + e.quality + ', ' + e.reason + ')';
    case 'help':
      return e.active ? 'help requested' : 'acknowledged by caregiver';
    case 'talking':
      return e.talking ? 'talking detected, gestures suppressed' : 'talking ended';
    case 'action':
      return e.action + ' via ' + e.source;
    case 'suppressed':
      return e.source + ' suppressed: ' + e.reason;
    case 'sdk':
      return e.status;
    default:
      return '';
  }
}
