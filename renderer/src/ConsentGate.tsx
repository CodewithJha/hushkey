import { useRef } from 'react';
import { useSwitchNav } from './useSwitchNav';
import type { Engine } from './useEngine';
import { Logo } from './icons';

interface Props {
  engine: Engine;
  onDone: (path: 'camera' | 'fallback') => void;
}

export function ConsentGate({ engine, onDone }: Props) {
  const desktop = engine.mode === 'desktop';
  const missingKey = engine.status?.sdk?.keyConfigured === false;
  // A rejected key must be replaceable here; there is no other place to change it.
  const needsKey = desktop && (missingKey || /API key/.test(engine.error ?? ''));
  const keyInput = useRef<HTMLInputElement>(null);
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
    ...(needsKey ? [{ id: 'key', onSelect: () => keyInput.current?.focus() }] : []),
  ];
  const nav = useSwitchNav({ items: choices, enabled: !engine.starting });

  return (
    <main className="stagger mx-auto flex min-h-full max-w-3xl flex-col justify-center gap-5 px-6 py-8">
      <header>
        <p className="kicker">
          <Logo /> Hushkey · first launch
        </p>
        <h1 className="mt-3 text-4xl leading-tight font-bold">Before the camera turns on</h1>
        <p className="text-muted mt-2 text-lg">
          Hushkey can use your webcam to read slow breaths out and held blinks as switch presses. Please read how it
          handles that, then choose.
        </p>
      </header>

      <ul className="stagger grid gap-3 md:grid-cols-2" aria-label="Privacy commitments">
        {[
          ['Processed on this device', 'Camera frames are analysed locally by the Presage SmartSpectra SDK. Nothing is uploaded by Hushkey.'],
          ['Telemetry off', 'SmartSpectra is started with enableTelemetry=false, so usage telemetry is disabled.'],
          ['No video recording', 'Frames are not saved, recorded or written to disk. Only derived breath and blink timings are used.'],
          ['Not a medical device', 'Hushkey makes no medical or diagnostic claims. It is an access tool, not a health monitor.'],
        ].map(([t, d]) => (
          <li key={t} className="border-line bg-surface rounded-xl border p-4">
            <h2 className="text-base font-bold">{t}</h2>
            <p className="text-muted mt-1 text-sm">{d}</p>
          </li>
        ))}
      </ul>

      {!desktop && (
        <p role="status" className="border-line bg-surface text-muted rounded-xl border p-4 text-sm">
          <strong className="text-warn">Keyboard + Dwell Fallback Mode.</strong> This page is open in a browser, so live
          webcam sensing is unavailable. Breath and blink control needs the Hushkey Electron desktop build with
          @smartspectra/node-sdk. You can still use every workspace with the keyboard (Tab / arrows to move, Enter / Space
          to select) or by holding the pointer over an item (dwell).
        </p>
      )}

      {engine.error && (
        <p role="alert" className="border-alert bg-alert/10 rounded-xl border p-3 text-base">
          {engine.error}
        </p>
      )}

      <div className="flex flex-wrap gap-4">
        {desktop && (
          <button
            type="button"
            {...nav.itemProps('camera')}
            disabled={engine.starting}
            aria-busy={engine.starting}
            className={
              'btn relative min-h-14 flex-1 px-6 text-lg ' +
              (nav.isFocused('camera') ? 'sw-focus' : '')
            }
          >
            <span className="dwell-ring" style={{ ['--dwell' as string]: nav.dwellFor('camera') }} />
            {engine.starting ? 'Starting camera and Presage SDK…' : 'I agree — start the camera'}
          </button>
        )}
        <button
          type="button"
          {...nav.itemProps('fallback')}
          disabled={engine.starting}
          className={
            'btn relative min-h-14 flex-1 px-6 text-lg ' +
            (nav.isFocused('fallback') ? 'sw-focus' : '')
          }
        >
          <span className="dwell-ring" style={{ ['--dwell' as string]: nav.dwellFor('fallback') }} />
          {desktop ? 'Use keyboard / dwell instead' : 'Continue with keyboard / dwell'}
        </button>
      </div>

      {needsKey && (
        <form
          className="border-line bg-surface flex flex-wrap items-center gap-3 rounded-xl border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void engine.saveApiKey(keyInput.current?.value ?? '');
          }}
        >
          <label htmlFor="api-key" className="w-full text-sm">
            {missingKey
              ? 'The camera switch needs a free Presage API key from physiology.presagetech.com. Paste it once; it is saved on this computer only.'
              : 'Paste a working Presage API key from physiology.presagetech.com, save it, then start the camera again.'}
          </label>
          <input
            id="api-key"
            ref={keyInput}
            type="password"
            autoComplete="off"
            spellCheck={false}
            {...nav.itemProps('key')}
            className={'border-line-strong bg-bg min-h-10 flex-1 rounded-lg border px-3 ' + (nav.isFocused('key') ? 'outline-fg outline-2 outline-offset-2 outline-solid' : '')}
          />
          <button type="submit" className="btn min-h-10 px-4">
            Save key
          </button>
        </form>
      )}

      <p className="text-muted text-center text-xs">
        Move between choices with Tab or the arrow keys, select with Enter, Space, or by holding the pointer still.
        {desktop ? ' You can withdraw camera consent at any time from the workbench.' : ''}
      </p>
    </main>
  );
}
