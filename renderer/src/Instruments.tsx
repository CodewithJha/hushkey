import type { Engine } from './useEngine';
import { displayState } from './StatusBits';
import { BreathWave, EyeBar } from './LiveSignal';

interface Props {
  engine: Engine;
}

const QUALITY = { none: 0, low: 1, fair: 2, good: 3 } as const;

const REASONS: Record<string, string> = {
  ok: 'Reading your breathing and eyes.',
  paused: 'Paused.',
  uncalibrated: 'Not set up yet.',
  calibrating: 'Learning your breathing.',
  camera_not_ready: 'Adjust how you sit.',
  stale: 'Waiting for the camera.',
  low_confidence: 'Breathing not clear yet. Blinks still work.',
  unstable: 'Hold still a moment.',
  no_signal: 'Waiting for the camera.',
  stopped: 'Camera off.',
};

/**
 * Breath ribbon, blink-hold meter and signal gauge.
 * Values come from derived timings and quality bands, never from raw traces.
 */
export function Instruments({ engine }: Props) {
  const camera = engine.usingCamera;
  const g = engine.status?.gesture;
  const talking = engine.status?.talking === true;
  const quality = camera ? (engine.status?.quality ?? 'none') : 'none';
  const state = displayState(engine);
  const gated = !camera || talking || state === 'low_signal' || state === 'paused' || state === 'fallback';
  const exhale = camera && g ? g.exhaleProgress : 0;
  const blink = camera && g ? g.blinkProgress : 0;
  const pending = camera && g?.pendingDouble === true;
  // Past the select point the eyes decide: open now to select, stay shut to go back.
  const hold = !camera || !g || g.blinkHeldMs < g.blinkTargetMs ? null : g.blinkHeldMs < g.backTargetMs ? 'Select' : 'Back';

  return (
    <section className="instruments" aria-label="Switch instruments">
      <div className="instrument">
        <div className="instrument-head">
          <span>Slow breath out</span>
          <span className="instrument-value">{camera ? Math.round(exhale * 100) + '%' : '—'}</span>
        </div>
        {camera && <BreathWave />}
        <div
          className={'ribbon' + (exhale >= 1 ? ' ribbon-fire' : '')}
          role="meter"
          aria-label="Exhale progress toward next item"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(exhale * 100)}
        >
          <span className="ribbon-fill" style={{ width: exhale * 100 + '%' }} />
        </div>
        <p className="instrument-note instrument-hint">
          {engine.status?.blinkOnly
            ? 'Not used. The highlight moves by itself.'
            : gated
              ? 'Breathing is not used right now.'
              : 'Fills as you breathe out slowly. Full means Next.'}
        </p>
      </div>

      <div className="instrument">
        <div className="instrument-head">
          <span>Eyes closed</span>
          <span className="instrument-value">{hold ?? (pending ? 'Double blink' : camera ? Math.round(blink * 100) + '%' : '—')}</span>
        </div>
        {camera && <EyeBar />}
        <div
          className={'ribbon ribbon-blink' + (blink >= 1 ? ' ribbon-fire' : '') + (pending ? ' ribbon-pending' : '')}
          role="meter"
          aria-label="Blink hold progress toward select"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(blink * 100)}
        >
          <span className="ribbon-fill" style={{ width: (pending ? 0.55 : blink) * 100 + '%' }} />
        </div>
        <p className="instrument-note instrument-hint">
          {gated
            ? 'Blinks are not used right now.'
            : hold === 'Select'
              ? 'Open your eyes to select, or keep them shut to go back.'
              : 'Close for 1 second, then open: Select. 2 seconds or more: Back.'}
        </p>
      </div>

      <div className="instrument">
        <div className="instrument-head">
          <span>Presage SmartSpectra, live</span>
        </div>
        <div className="gauge" role="img" aria-label={'Signal quality ' + quality + (talking ? ', waiting while you talk' : '')}>
          {[1, 2, 3].map((n) => (
            <span key={n} className={'gauge-bar' + (QUALITY[quality] >= n ? ' gauge-on' : '') + (talking ? ' gauge-talk' : '')} />
          ))}
        </div>
        <p className="instrument-note">
          {talking
            ? 'Talking detected. Gestures wait until speech ends.'
            : camera
              ? REASONS[engine.status?.reason ?? 'no_signal'] ?? 'Waiting for the camera.'
              : engine.pausedByCaregiver
                ? 'Paused by caregiver. Resume from the caregiver panel.'
                : 'No camera in this mode. Keyboard and mouse still work.'}
        </p>
      </div>
    </section>
  );
}
