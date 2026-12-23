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
  fallback: 'border-line-strong text-fg',
  calibrating: 'border-fg text-fg',
  ready: 'border-ok text-ok',
  blink_only: 'border-ok text-fg',
  low_signal: 'border-warn text-warn',
  talking: 'border-warn text-warn',
  paused: 'border-fg text-fg',
  uncalibrated: 'border-line-strong text-muted',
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
      className={'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-bold ' + TONES[s]}
    >
      <span aria-hidden className={'inline-block h-2 w-2 rounded-full bg-current' + (s === 'ready' || s === 'calibrating' ? ' live-dot' : '')} />
      {LABELS[s]}
    </p>
  );
}

const BAND_LEVEL = { none: 0, low: 0.33, fair: 0.66, good: 1 } as const;

/**
 * Calibration orb: signal quality (outer ring), calibration progress (inner
 * ring) and a slow breathing circle. It only draws values the bridge reports.
 */
export function BreathRing({ engine, progress, breathing }: { engine: Engine; progress: number; breathing: boolean }) {
  const camera = engine.usingCamera;
  const quality = camera ? (engine.status?.quality ?? 'none') : 'none';
  const state = displayState(engine);
  const stroke = state === 'low_signal' || state === 'talking' ? 'var(--color-warn)' : 'var(--color-ok)';
  const arc = (r: number, part: number, color: string, width: number) => (
    <circle
      cx="100"
      cy="100"
      r={r}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeDasharray={2 * Math.PI * r}
      strokeDashoffset={2 * Math.PI * r * (1 - Math.max(0, Math.min(1, part)))}
      transform="rotate(-90 100 100)"
      style={{ transition: 'stroke-dashoffset 500ms var(--ease-out-expo)' }}
    />
  );

  return (
    <svg
      width="180"
      height="180"
      viewBox="0 0 200 200"
      className="justify-self-center"
      role="img"
      aria-label={camera ? 'Signal quality: ' + quality : 'No camera signal in keyboard and dwell mode'}
    >
      <circle cx="100" cy="100" r="96" fill="none" stroke="var(--color-raised-2)" strokeWidth="3" />
      {arc(96, BAND_LEVEL[quality], stroke, 3)}
      {arc(84, progress, 'var(--color-fg)', 5)}
      <circle cx="100" cy="100" r="62" fill="var(--color-fg)" fillOpacity="0.12" stroke="var(--color-fg)" strokeOpacity="0.6" className={breathing ? 'breath-guide' : ''} style={{ transformOrigin: 'center' }} />
    </svg>
  );
}
