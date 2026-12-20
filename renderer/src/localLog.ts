/**
 * In-browser session log used when the Electron bridge is absent.
 * Records the same privacy-safe event kinds as the desktop logger.
 * Never stores video, images, raw traces or personal data.
 */

export type LocalLogEvent =
  | { kind: 'session_start'; at: number }
  | { kind: 'action'; at: number; action: string; source: string }
  | { kind: 'workspace'; at: number; name: string }
  | { kind: 'export'; at: number; format: string };

export interface LocalLogExport {
  app: 'Hushkey';
  format: 1;
  privacy: string;
  mode: 'keyboard-dwell-fallback';
  exportedAt: string;
  events: LocalLogEvent[];
}

const PRIVACY = 'Local event log only. No video, images, raw signal traces or personal data are recorded.';

export class LocalSessionLog {
  private events: LocalLogEvent[] = [];

  constructor() {
    this.record({ kind: 'session_start', at: Date.now() });
  }

  record(event: LocalLogEvent): void {
    this.events.push(event);
    if (this.events.length > 5_000) this.events.splice(0, this.events.length - 5_000);
  }

  toJSON(exportedAt = new Date()): LocalLogExport {
    return {
      app: 'Hushkey',
      format: 1,
      privacy: PRIVACY,
      mode: 'keyboard-dwell-fallback',
      exportedAt: exportedAt.toISOString(),
      events: [...this.events],
    };
  }

  toMarkdown(exportedAt = new Date()): string {
    const lines = [
      '# Hushkey session log',
      '',
      PRIVACY,
      '',
      'Mode: Keyboard + Dwell Fallback (no camera).',
      '',
      'Exported: ' + exportedAt.toISOString(),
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

function detail(e: LocalLogEvent): string {
  switch (e.kind) {
    case 'action':
      return e.action + ' via ' + e.source;
    case 'workspace':
      return e.name;
    case 'export':
      return e.format;
    default:
      return '';
  }
}

export function downloadText(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
