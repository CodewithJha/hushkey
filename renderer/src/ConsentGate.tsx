import { useSwitchNav } from './useSwitchNav';
import type { Engine } from './useEngine';

interface Props {
  engine: Engine;
  onDone: (path: 'camera' | 'fallback') => void;
}

export function ConsentGate({ engine, onDone }: Props) {
  const desktop = engine.mode === 'desktop';
  const choices = [
    ...(desktop
      ? [
          {
            id: 'camera',
            onSelect: () => {
              void engine.grantConsent().then((ok) => {
                if (ok) onDone('camera');
              });
            },
          },
        ]
      : []),
    { id: 'fallback', onSelect: () => {
        engine.useFallback();
        onDone('fallback');
      } },
  ];
  const nav = useSwitchNav({ items: choices });

  return (
    <main className="mx-auto flex min-h-full max-w-5xl flex-col justify-center gap-8 px-8 py-10">
      <header>
        <p className="text-ice text-lg font-bold tracking-[0.18em] uppercase">Hushkey · first launch</p>
        <h1 className="font-display mt-2 text-5xl leading-tight">Before the camera turns on</h1>
        <p className="text-mist-dim mt-3 max-w-3xl text-2xl">
          Hushkey can use your webcam to read slow breaths out and held blinks as switch presses. Please read how it
          handles that, then choose.
        </p>
      </header>

      <ul className="grid gap-4 md:grid-cols-2" aria-label="Privacy commitments">
        {[
          ['Processed on this device', 'Camera frames are analysed locally by the Presage SmartSpectra SDK. Nothing is uploaded by Hushkey.'],
          ['Telemetry off', 'SmartSpectra is started with enableTelemetry=false, so usage telemetry is disabled.'],
          ['No video recording', 'Frames are not saved, recorded or written to disk. Only derived breath and blink timings are used.'],
          ['Not a medical device', 'Hushkey makes no medical or diagnostic claims. It is an access tool, not a health monitor.'],
        ].map(([t, d]) => (
          <li key={t} className="border-line bg-ink-2 rounded-2xl border p-5">
            <h2 className="text-2xl font-bold">{t}</h2>
            <p className="text-mist-dim mt-1 text-xl">{d}</p>
          </li>
        ))}
      </ul>

      {!desktop && (
        <p role="status" className="border-warn/60 bg-warn/10 text-mist rounded-2xl border-2 p-5 text-xl">
          <strong className="text-warn">Keyboard + Dwell Fallback Mode.</strong> This page is open in a browser, so live
          webcam sensing is unavailable. Breath and blink control needs the Hushkey Electron desktop build with
          @smartspectra/node-sdk. You can still use every workspace with the keyboard (Tab / arrows to move, Enter / Space
          to select) or by holding the pointer over an item (dwell).
        </p>
      )}

      {engine.error && (
        <p role="alert" className="border-alert bg-alert/10 rounded-2xl border-2 p-4 text-xl">
          {engine.error}
        </p>
      )}

      <div className="flex flex-wrap gap-5">
        {desktop && (
          <button
            type="button"
            {...nav.itemProps('camera')}
            className={
              'bg-ice text-ink relative min-h-24 flex-1 rounded-2xl px-8 text-3xl font-bold transition ' +
              (nav.isFocused('camera') ? 'sw-focus' : '')
            }
          >
            <span className="dwell-ring" style={{ ['--dwell' as string]: nav.dwellFor('camera') }} />
            I agree — start the camera
          </button>
        )}
        <button
          type="button"
          {...nav.itemProps('fallback')}
          className={
            'border-mist-dim relative min-h-24 flex-1 rounded-2xl border-[3px] px-8 text-3xl font-bold transition ' +
            (nav.isFocused('fallback') ? 'sw-focus' : '')
          }
        >
          <span className="dwell-ring" style={{ ['--dwell' as string]: nav.dwellFor('fallback') }} />
          {desktop ? 'Use keyboard / dwell instead' : 'Continue with keyboard / dwell'}
        </button>
      </div>
      <p className="text-mist-dim text-lg">
        Move between choices with Tab or the arrow keys, select with Enter, Space, or by holding the pointer still.
        {desktop ? ' You can withdraw camera consent at any time from the workbench.' : ''}
      </p>
    </main>
  );
}
