import { useEffect, useState } from 'react';
import type { Engine } from './useEngine';
import { ReadinessBadge, SignalRing, readinessLabel } from './StatusBits';
import { useSwitchNav } from './useSwitchNav';
import { CameraPreview } from './CameraPreview';
import { Instruments } from './Instruments';

interface Props {
  engine: Engine;
  onContinue: () => void;
  onSkip: () => void;
}

export function Calibration({ engine, onContinue, onSkip }: Props) {
  const cal = engine.calibration;
  const phase = cal?.phase ?? 'idle';
  const running = phase === 'rest' || phase === 'prompt_slow_exhale';
  const [showPreview, setShowPreview] = useState(true);

  useEffect(() => {
    if (phase === 'idle') void engine.startCalibration();
    // Start once on entry.
  }, []);

  const items =
    phase === 'done'
      ? [{ id: 'continue', onSelect: onContinue }]
      : phase === 'failed'
        ? [
            { id: 'retry', onSelect: () => void engine.startCalibration() },
            { id: 'skip', onSelect: onSkip },
          ]
        : [
            {
              id: 'cancel',
              onSelect: () => {
                void engine.cancelCalibration().then(() => onSkip());
              },
            },
          ];
  const nav = useSwitchNav({ items });

  const guide =
    phase === 'prompt_slow_exhale'
      ? 'Now take one slow, deliberate breath out.'
      : phase === 'done'
        ? 'Calibration complete. Your personal baseline is saved for this session.'
        : phase === 'failed'
          ? (cal?.failure ?? 'Calibration did not finish. Please try again.')
          : 'Breathe normally and blink normally for 15 seconds.';

  const progress = Math.round((cal?.progress ?? 0) * 100);

  return (
    <main className="mx-auto flex min-h-full max-w-6xl flex-col justify-center gap-8 px-8 py-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-ice text-lg font-bold tracking-[0.18em] uppercase">Personal calibration</p>
          <h1 className="font-display mt-2 text-5xl">Learning your breath and blink</h1>
        </div>
        <ReadinessBadge engine={engine} />
      </header>

      <Instruments engine={engine} />

      {engine.previewStream && (
        <div className="flex flex-wrap items-start gap-4">
          <button
            type="button"
            aria-pressed={showPreview}
            onClick={() => setShowPreview((v) => !v)}
            className="border-line min-h-12 rounded-xl border-[3px] px-4 text-lg font-bold"
          >
            {showPreview ? 'Hide alignment preview' : 'Show alignment preview'}
          </button>
          <CameraPreview stream={engine.previewStream} visible={showPreview} />
        </div>
      )}

      <section className="grid items-center gap-10 md:grid-cols-[auto_1fr]">
        <SignalRing engine={engine} progress={cal?.progress ?? 0} />
        <div>
          <ol className="text-mist-dim mb-4 flex gap-6 text-xl" aria-label="Calibration steps">
            <li className={phase === 'rest' ? 'text-focus font-bold' : ''}>1 · Rest, 15 s</li>
            <li className={phase === 'prompt_slow_exhale' ? 'text-focus font-bold' : ''}>2 · One slow breath out, up to 8 s</li>
            <li className={phase === 'done' ? 'text-ok font-bold' : ''}>3 · Ready</li>
          </ol>
          <div className="flex items-center gap-6">
            <div
              aria-hidden
              className={
                'bg-ice/25 border-ice h-28 w-28 shrink-0 rounded-full border-2 ' + (running ? 'breath-guide' : '')
              }
            />
            <p className="text-3xl leading-snug" aria-live="polite">
              {guide}
            </p>
          </div>
          <div className="bg-panel mt-6 h-4 overflow-hidden rounded-full" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label="Calibration progress">
            <div className="bg-ice h-full transition-[width] duration-300" style={{ width: progress + '%' }} />
          </div>
          <p className="text-mist-dim mt-3 text-xl">
            Current state: <strong className="text-mist">{readinessLabel(engine)}</strong>
            {cal?.message ? ' · ' + cal.message : ''}
          </p>
          {engine.cameraHint && <p className="text-warn mt-3 text-xl">{engine.cameraHint}</p>}
          {engine.error && (
            <p role="alert" className="text-alert mt-3 text-xl">
              {engine.error}
            </p>
          )}
        </div>
      </section>

      <div className="flex flex-wrap gap-5">
        {items.map((it) => (
          <button
            key={it.id}
            type="button"
            {...nav.itemProps(it.id)}
            className={
              'relative min-h-20 rounded-2xl px-8 text-2xl font-bold ' +
              (it.id === 'continue' ? 'bg-ice text-ink ' : 'border-mist-dim border-[3px] ') +
              (nav.isFocused(it.id) ? 'sw-focus' : '')
            }
          >
            <span className="dwell-ring" style={{ ['--dwell' as string]: nav.dwellFor(it.id) }} />
            {it.id === 'continue' ? 'Open the workbench' : it.id === 'retry' ? 'Try calibration again' : it.id === 'skip' ? 'Use keyboard / dwell instead' : 'Cancel and use keyboard / dwell'}
          </button>
        ))}
      </div>
    </main>
  );
}
