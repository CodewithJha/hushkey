import { useRef, useState } from 'react';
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
  const [keySaved, setKeySaved] = useState(false);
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
        // An earlier yes must not stay on record once the camera is turned down.
        void engine.bridge?.setConsent(false);
        engine.useFallback();
        onDone('fallback');
      } },
    ...(needsKey ? [{ id: 'key', onSelect: () => keyInput.current?.focus() }] : []),
  ];
  const nav = useSwitchNav({ items: choices, enabled: !engine.starting });

  return (
    <main className="stagger mx-auto flex min-h-full max-w-4xl flex-col justify-center gap-5 px-6 py-6">
      <header>
        <p className="kicker">
          <Logo /> Hushkey · hands-free switch
        </p>
        <h1 className="mt-2 text-3xl leading-tight font-bold">Control your computer with your breath and eyes</h1>
        <p className="text-muted mt-2 text-base">
          For people who cannot use their hands. Your webcam, read live by the Presage SmartSpectra SDK, is the switch.
        </p>
      </header>

      <ol className="grid gap-3 sm:grid-cols-3" aria-label="The three gestures">
        {[
          ['Breathe out slowly', 'Next', 'The highlight moves on.'],
          ['Close your eyes, count one, open', 'Select', 'About a second.'],
          ['Keep your eyes shut, count three', 'Back', '2 seconds or more.'],
        ].map(([how, what, when]) => (
          <li key={what} className="border-line bg-surface rounded-xl border p-4">
            <p className="text-2xl font-bold tracking-tight">{what}</p>
            <p className="mt-1 text-base">{how}</p>
            <p className="text-muted text-sm">{when}</p>
          </li>
        ))}
      </ol>

      <section aria-labelledby="privacy-title">
        <h2 id="privacy-title" className="text-base font-bold">
          Before the camera turns on
        </h2>
        <ul className="text-muted mt-1 grid gap-x-6 text-sm sm:grid-cols-2" aria-label="Privacy commitments">
          <li>Video is read on this computer. It is never recorded, saved or uploaded.</li>
          <li>Only breathing, blinks, eye openness and talking are read, to control this screen.</li>
          <li>Saved here: calibration timings, this choice, and any API key or phrases you type. No SDK telemetry.</li>
          <li>Not a medical device. You can turn the camera off at any time.</li>
        </ul>
      </section>

      {!desktop && (
        <p role="status" className="border-line bg-surface text-muted rounded-xl border p-4 text-sm">
          <strong className="text-warn">Keyboard and mouse mode.</strong> This page is open in a browser, so the camera
          switch is off. Breath and blink control needs the Hushkey desktop app. Every screen works with Tab or arrows,
          Enter or Space, or by holding the pointer still.
        </p>
      )}

      {engine.error && (
        <p role="alert" className="border-alert bg-alert/10 rounded-xl border p-3 text-base">
          {engine.error}
        </p>
      )}

      {needsKey && (
        <form
          className="border-line-strong bg-surface flex flex-wrap items-center gap-3 rounded-xl border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void engine.saveApiKey(keyInput.current?.value ?? '').then(setKeySaved);
          }}
        >
          <label htmlFor="api-key" className="w-full text-sm">
            {missingKey
              ? 'One-time setup: paste your free Presage API key from physiology.presagetech.com. It is saved on this computer only.'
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
      {keySaved && (
        <p role="status" className="text-ok text-base font-bold">
          Key saved. Now start the camera.
        </p>
      )}

      <div className="flex flex-wrap gap-4">
        {desktop && (
          <button
            type="button"
            {...nav.itemProps('camera')}
            disabled={engine.starting}
            aria-busy={engine.starting}
            className={'btn btn-primary relative min-h-14 flex-1 px-6 text-lg ' + (nav.isFocused('camera') ? 'sw-focus' : '')}
          >
            <span className="dwell-ring" style={{ ['--dwell' as string]: nav.dwellFor('camera') }} />
            {engine.starting ? 'Starting camera and Presage SDK…' : 'I agree, start the camera'}
          </button>
        )}
        <button
          type="button"
          {...nav.itemProps('fallback')}
          disabled={engine.starting}
          className={'btn relative min-h-14 flex-1 px-6 text-lg ' + (nav.isFocused('fallback') ? 'sw-focus' : '')}
        >
          <span className="dwell-ring" style={{ ['--dwell' as string]: nav.dwellFor('fallback') }} />
          {desktop ? 'Use keyboard or mouse instead' : 'Continue with keyboard or mouse'}
        </button>
      </div>

      <p className="text-muted text-center text-xs">
        Choose with Tab or the arrow keys, then Enter or Space, or hold the pointer still on a button.
      </p>
    </main>
  );
}
