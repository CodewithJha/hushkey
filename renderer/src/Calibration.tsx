import { useEffect, useState } from 'react';
import type { Engine } from './useEngine';
import { ReadinessBadge, BreathRing, readinessLabel } from './StatusBits';
import { useSwitchNav } from './useSwitchNav';
import { CameraPreview } from './CameraPreview';
import { Instruments } from './Instruments';

interface Props {
  engine: Engine;
  onContinue: () => void;
  onSkip: () => void;
  /** Leave a recalibration and keep the profile there already is. */
  onKeep: () => void;
  /** Back to the first screen, where the camera can be restarted or the key replaced. */
  onCamera: () => void;
}

const LABELS: Record<string, string> = {
  continue: 'Try your gestures',
  retry: 'Try calibration again',
  blinks: 'Use blinks only',
  skip: 'Use keyboard or mouse instead',
  cancel: 'Cancel and use keyboard or mouse',
  keep: 'Cancel, keep my old calibration',
  breathing: 'Try breathing again',
  camera: 'Fix the camera or key',
};

const AUTO_BLINKS_S = 20;

export function Calibration({ engine, onContinue, onSkip, onKeep, onCamera }: Props) {
  const cal = engine.calibration;
  const phase = cal?.phase ?? 'idle';
  const running = phase === 'settling' || phase === 'rest' || phase === 'prompt_slow_exhale';
  const [showPreview, setShowPreview] = useState(true);
  const calibrated = engine.status?.calibrated === true;
  // With no calibration yet, no gesture can press a button, so a blinks-only user would be stuck here.
  const stuck = phase === 'failed' && engine.status?.calibrated === false && !engine.error;
  const [left, setLeft] = useState(AUTO_BLINKS_S);
  const { startCalibration } = engine;

  useEffect(() => {
    if (!stuck) return;
    const end = Date.now() + AUTO_BLINKS_S * 1000;
    const id = window.setInterval(() => {
      const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        window.clearInterval(id);
        void startCalibration(true);
      }
    }, 250);
    return () => {
      window.clearInterval(id);
      setLeft(AUTO_BLINKS_S);
    };
  }, [stuck, startCalibration]);

  useEffect(() => {
    if (phase === 'idle') void engine.startCalibration();
    // Start once on entry.
  }, []);

  const keep = { id: 'keep', onSelect: () => void engine.cancelCalibration().then(onKeep) };
  const blinks = { id: 'blinks', onSelect: () => void startCalibration(true) };
  const again = (id: string) => ({ id, onSelect: () => void startCalibration() });
  const fix = engine.error ? [{ id: 'camera', onSelect: () => void engine.cancelCalibration().then(onCamera) }] : [];
  const choices =
    phase === 'done'
      ? [{ id: 'continue', onSelect: onContinue }, ...(engine.status?.blinkOnly ? [again('breathing')] : [])]
      : phase === 'failed'
        ? [...(calibrated ? [keep] : []), again('retry'), blinks, { id: 'skip', onSelect: onSkip }]
        : [calibrated ? keep : { id: 'cancel', onSelect: () => void engine.cancelCalibration().then(onSkip) }, blinks];
  const items = [...choices, ...fix];
  const nav = useSwitchNav({ items, event: engine.lastEvent });

  const guide =
    phase === 'settling'
      ? 'Sit comfortably and breathe as usual. Reading your breathing takes about half a minute.'
      : phase === 'prompt_slow_exhale'
      ? 'Breathe out slowly, breathe in, then breathe out slowly again. Slow breaths heard: ' + (cal?.slowBreaths ?? 0) + ' of 2.'
      : phase === 'done'
        ? engine.status?.blinkOnly
          ? 'Ready with blinks only. The highlight will move by itself.'
          : 'Done. Your breathing and blink timings are saved on this computer.'
        : phase === 'failed'
          ? (cal?.failure ?? 'Calibration did not finish. Please try again.')
          : 'Breathe normally and blink normally for 15 seconds.';

  const progress = Math.round((cal?.progress ?? 0) * 100);

  return (
    <main className="stagger mx-auto flex min-h-full max-w-5xl flex-col justify-center gap-6 px-6 py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="kicker">Set up for you · about one minute</p>
          <h1 className="mt-2 text-3xl font-bold">Learning your breath and blink</h1>
        </div>
        <ReadinessBadge engine={engine} />
      </header>

      <Instruments engine={engine} />

      <section className="grid items-center gap-8 md:grid-cols-[180px_1fr_220px]">
        <BreathRing engine={engine} progress={cal?.progress ?? 0} breathing={running} />
        <div>
          <ol className="text-muted mb-3 flex flex-wrap gap-x-5 text-sm" aria-label="Calibration steps">
            <li className={phase === 'settling' ? 'text-fg font-bold' : ''}>1 · Settle, about 30 s</li>
            <li className={phase === 'rest' ? 'text-fg font-bold' : ''}>2 · Rest, 15 s</li>
            <li className={phase === 'prompt_slow_exhale' ? 'text-fg font-bold' : ''}>3 · Two slow breaths out</li>
            <li className={phase === 'done' ? 'text-ok font-bold' : ''}>4 · Ready</li>
          </ol>
          <p className="text-2xl leading-snug" aria-live="polite">
            {guide}
          </p>
          <div className="bg-raised mt-4 h-1.5 overflow-hidden rounded-full" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label="Calibration progress">
            <div className="bg-fg h-full transition-[width] duration-300" style={{ width: progress + '%' }} />
          </div>
          <p className="text-muted mt-3 text-sm">
            Current state: <strong className="text-fg">{readinessLabel(engine)}</strong>
            {cal?.message ? ' · ' + cal.message : ''}
          </p>
          {stuck && (
            <p role="status" className="mt-2 text-base">
              Switching to blinks only in {left} s, so you are not stuck.
            </p>
          )}
          {engine.cameraHint && <p className="text-warn mt-2 text-sm">{engine.cameraHint}</p>}
          {engine.error && (
            <p role="alert" className="text-alert mt-2 text-sm">
              {engine.error}
            </p>
          )}
        </div>

        {engine.previewStream && (
          <div className="grid justify-items-center gap-2">
            <CameraPreview stream={engine.previewStream} visible={showPreview} />
            <button type="button" aria-pressed={showPreview} onClick={() => setShowPreview((v) => !v)} className="btn btn-ghost min-h-9 px-3 text-sm">
              {showPreview ? 'Hide alignment preview' : 'Show alignment preview'}
            </button>
          </div>
        )}
      </section>

      <div className="flex flex-wrap justify-center gap-4">
        {items.map((it) => (
          <button
            key={it.id}
            type="button"
            {...nav.itemProps(it.id)}
            className={
              'btn relative min-h-12 px-6 text-base ' +
              (nav.isFocused(it.id) ? 'sw-focus' : '')
            }
          >
            <span className="dwell-ring" style={{ ['--dwell' as string]: nav.dwellFor(it.id) }} />
            {LABELS[it.id]}
          </button>
        ))}
      </div>
    </main>
  );
}
