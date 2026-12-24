import type { Engine } from './useEngine';
import { displayState, readinessLabel } from './StatusBits';

interface Props {
  engine: Engine;
}

const QUALITY = { none: 0, low: 1, fair: 2, good: 3 } as const;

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
        <p className="instrument-note">
          {engine.status?.blinkOnly
            ? 'Not used. The highlight moves by itself.'
            : gated
              ? 'Breath input is gated.'
              : 'Fills as a slow exhale builds toward Next.'}
        </p>
      </div>

      <div className="instrument">
        <div className="instrument-head">
          <span>Blink hold</span>
          <span className="instrument-value">{hold ?? (pending ? 'Double blink' : camera ? Math.round(blink * 100) + '%' : '—')}</span>
        </div>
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
        <p className="instrument-note">
          {gated
            ? 'Blink input is gated.'
            : hold === 'Select'
              ? 'Open your eyes to select, or keep them shut to go back.'
              : 'Hold and open to select. Hold 2 seconds to go back.'}
        </p>
      </div>

      <div className="instrument">
        <div className="instrument-head">
          <span>Signal</span>
          <span className="instrument-value">{readinessLabel(engine)}</span>
        </div>
        <div className="gauge" role="img" aria-label={'Signal quality ' + quality + (talking ? ', talking suppressed' : '')}>
          {[1, 2, 3].map((n) => (
            <span key={n} className={'gauge-bar' + (QUALITY[quality] >= n ? ' gauge-on' : '') + (talking ? ' gauge-talk' : '')} />
          ))}
        </div>
        <p className="instrument-note">
          {talking
            ? 'Talking detected. Gestures wait until speech ends.'
            : camera
              ? engine.status?.reason?.replace(/_/g, ' ') ?? 'Waiting for a camera frame.'
              : engine.pausedByCaregiver
                ? 'Paused by caregiver. Resume from the caregiver panel.'
                : 'No camera in this mode. Keyboard and dwell stay live.'}
        </p>
      </div>
    </section>
  );
}
