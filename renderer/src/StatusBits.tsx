import type { Engine } from './useEngine';

export type DisplayState = 'fallback' | 'calibrating' | 'ready' | 'blink_only' | 'low_signal' | 'talking' | 'paused' | 'uncalibrated';

export function displayState(engine: Engine): DisplayState {
  if (engine.pausedByCaregiver || engine.status?.readiness === 'paused') return 'paused';
  if (!engine.usingCamera) return 'fallback';
  if (engine.status?.talking) return 'talking';
  const r = engine.status?.readiness;
  if (r === 'calibrating') return 'calibrating';
  if (r === 'ready') return engine.status?.reason === 'ok' ? 'ready' : 'blink_only';
  if (r === 'low_signal') return 'low_signal';
  return 'uncalibrated';
}

const LABELS: Record<DisplayState, string> = {
  fallback: 'Keyboard + Dwell',
  calibrating: 'Calibrating',
  ready: 'Ready',
  blink_only: 'Ready: blinks only',
  low_signal: 'Low Signal — Hold Still',
  talking: 'Talking Suppressed',
  paused: 'Paused by caregiver',
  uncalibrated: 'Not calibrated',
};

const TONES: Record<DisplayState, string> = {
  fallback: 'border-mist-dim text-mist',
  calibrating: 'border-ice text-ice',
  ready: 'border-ok text-ok',
  blink_only: 'border-ice text-ice',
  low_signal: 'border-warn text-warn',
  talking: 'border-warn text-warn',
  paused: 'border-focus text-focus',
  uncalibrated: 'border-mist-dim text-mist-dim',
};

export function readinessLabel(engine: Engine): string {
  return LABELS[displayState(engine)];
}

export function ReadinessBadge({ engine }: { engine: Engine }) {
  const s = displayState(engine);
  return (
    <p
      role="status"
      aria-live="polite"
      className={'inline-flex items-center gap-3 rounded-full border-[3px] px-5 py-2 text-2xl font-bold ' + TONES[s]}
    >
      <span aria-hidden className="inline-block h-4 w-4 rounded-full bg-current" />
      {LABELS[s]}
    </p>
  );
}

const BAND_LEVEL = { none: 0, low: 0.33, fair: 0.66, good: 1 } as const;

const QUALITY_TEXT = { none: 'No signal', low: 'Low', fair: 'Fair', good: 'Good' } as const;

/**
 * Live signal-quality ring. It only draws values reported by the Electron
 * bridge; in fallback mode it shows an honest "no camera" state.
 */
export function SignalRing({ engine, progress }: { engine: Engine; progress?: number }) {
  const size = 240;
  const r = 100;
  const c = 2 * Math.PI * r;
  const camera = engine.usingCamera;
  const level = camera && engine.status ? BAND_LEVEL[engine.status.quality] : null;
  const quality = camera ? (engine.status?.quality ?? 'none') : 'none';
  const state = displayState(engine);
  const stroke = state === 'low_signal' || state === 'talking' ? 'var(--color-warn)' : state === 'ready' ? 'var(--color-ok)' : 'var(--color-ice)';
  const filled = level === null || level === undefined ? 0 : Math.max(0, Math.min(1, level));

  return (
    <figure className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={'0 0 ' + size + ' ' + size} role="img" aria-label={camera ? 'Signal quality: ' + QUALITY_TEXT[quality] : 'No camera signal in keyboard and dwell mode'}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-panel-2)" strokeWidth={16} />
        {camera && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={stroke}
            strokeWidth={16}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - filled)}
            transform={'rotate(-90 ' + size / 2 + ' ' + size / 2 + ')'}
            style={{ transition: 'stroke-dashoffset 400ms ease' }}
          />
        )}
        {progress !== undefined && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r - 22}
            fill="none"
            stroke="var(--color-focus)"
            strokeWidth={6}
            strokeDasharray={2 * Math.PI * (r - 22)}
            strokeDashoffset={2 * Math.PI * (r - 22) * (1 - Math.max(0, Math.min(1, progress)))}
            transform={'rotate(-90 ' + size / 2 + ' ' + size / 2 + ')'}
          />
        )}
      </svg>
      <figcaption className="absolute inset-0 grid place-content-center text-center">
        <span className="text-mist-dim text-lg tracking-wide uppercase">Signal</span>
        <span className="text-3xl font-bold">{camera ? QUALITY_TEXT[quality] : 'No camera'}</span>
        {camera && engine.status?.reason && (
          <span className="text-mist-dim px-6 text-base">{engine.status.reason.replace(/_/g, ' ')}</span>
        )}
      </figcaption>
    </figure>
  );
}
