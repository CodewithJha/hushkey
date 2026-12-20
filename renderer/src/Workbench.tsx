import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Engine } from './useEngine';
import { useSwitchNav, type SwitchItem } from './useSwitchNav';
import { ReadinessBadge, SignalRing } from './StatusBits';
import { PHRASES, READING } from './content';
import { playChime, playSoundscape, speak, speechSupported, type Soundscape, type SoundscapeId } from './audio';

type View = 'home' | 'reading' | 'phrases' | 'media' | 'help';

const WORKSPACES: Array<{ id: Exclude<View, 'home'>; name: string; blurb: string }> = [
  { id: 'reading', name: 'Reading', blurb: 'Large-type calm pages' },
  { id: 'phrases', name: 'Quick Phrases', blurb: 'Speak with one selection' },
  { id: 'media', name: 'Media', blurb: 'Calm ambient soundscapes' },
  { id: 'help', name: 'Call for Help', blurb: 'Alert your caregiver now' },
];

interface Props {
  engine: Engine;
  onRecalibrate: () => void;
}

export function Workbench({ engine, onRecalibrate }: Props) {
  const [view, setView] = useState<View>('home');
  const [helpActive, setHelpActive] = useState(false);
  const [caregiverOpen, setCaregiverOpen] = useState(false);
  const [lastSpoken, setLastSpoken] = useState<string | null>(null);
  const [speechNote, setSpeechNote] = useState<string | null>(null);

  // Reading state
  const [page, setPage] = useState(0);
  const [fontPx, setFontPx] = useState(40);

  // Media state
  const [playing, setPlaying] = useState<SoundscapeId | null>(null);
  const [volume, setVolume] = useState(0.35);
  const sound = useRef<Soundscape | null>(null);

  useEffect(() => {
    if (view !== 'home') engine.setMode(view);
  }, [view]);

  const stopSound = useCallback(() => {
    sound.current?.stop();
    sound.current = null;
    setPlaying(null);
  }, []);
  useEffect(() => () => sound.current?.stop(), []);

  const goHome = useCallback(() => setView('home'), []);

  const triggerHelp = useCallback(() => {
    setHelpActive(true);
    playChime();
  }, []);

  const say = useCallback((text: string) => {
    setLastSpoken(text);
    setSpeechNote(speak(text) ? null : 'Speech output is not available on this system. The phrase is shown on screen instead.');
  }, []);

  const items: SwitchItem[] = useMemo(() => {
    const back: SwitchItem = { id: 'back', onSelect: goHome };
    switch (view) {
      case 'home':
        return WORKSPACES.map((w) => ({ id: w.id, onSelect: () => setView(w.id) }));
      case 'reading':
        return [
          { id: 'prev-page', onSelect: () => setPage((p) => Math.max(0, p - 1)) },
          { id: 'next-page', onSelect: () => setPage((p) => Math.min(READING.length - 1, p + 1)) },
          { id: 'smaller', onSelect: () => setFontPx((f) => Math.max(28, f - 6)) },
          { id: 'larger', onSelect: () => setFontPx((f) => Math.min(76, f + 6)) },
          back,
        ];
      case 'phrases':
        return [...PHRASES.map((p) => ({ id: p.id, onSelect: () => say(p.text) })), back];
      case 'media':
        return [
          ...(['rain', 'ocean', 'drone'] as SoundscapeId[]).map((id) => ({
            id: 'sound-' + id,
            onSelect: () => {
              if (playing === id) {
                stopSound();
              } else {
                sound.current?.stop();
                sound.current = playSoundscape(id, volume);
                setPlaying(id);
              }
            },
          })),
          { id: 'stop', onSelect: stopSound },
          { id: 'quieter', onSelect: () => setVolume((v) => Math.max(0.05, +(v - 0.1).toFixed(2))) },
          { id: 'louder', onSelect: () => setVolume((v) => Math.min(1, +(v + 0.1).toFixed(2))) },
          back,
        ];
      case 'help':
        return helpActive
          ? [
              {
                id: 'clear-help',
                onSelect: () => {
                  setHelpActive(false);
                  goHome();
                },
              },
            ]
          : [{ id: 'send-help', onSelect: triggerHelp }, back];
    }
  }, [view, goHome, say, playing, stopSound, volume, helpActive, triggerHelp]);

  const nav = useSwitchNav({ items, enabled: !caregiverOpen, onBack: view === 'home' ? undefined : goHome });

  // Breath / blink switch events from the Electron bridge.
  const lastHandled = useRef<unknown>(null);
  useEffect(() => {
    const e = engine.lastEvent;
    if (!e || lastHandled.current === e) return;
    lastHandled.current = e;
    // Keyboard and dwell are handled locally; the backend may echo them through onAction.
    if (e.source === 'keyboard' || e.source === 'dwell') return;
    if (engine.pausedByCaregiver && e.source !== 'caregiver') return;
    switch (e.action) {
      case 'NEXT_ITEM':
        nav.next();
        break;
      case 'SELECT':
        nav.select();
        break;
      case 'BACK':
        if (view !== 'home') goHome();
        break;
      case 'PAUSE':
        void engine.setPaused(true);
        break;
      case 'RESUME':
        void engine.setPaused(false);
        break;
    }
  }, [engine.lastEvent]);

  // Restart the current soundscape at the new volume.
  useEffect(() => {
    if (playing && sound.current) {
      sound.current.stop();
      sound.current = playSoundscape(playing, volume);
    }
  }, [volume]);

  const cls = (id: string, base: string) => base + ' relative ' + (nav.isFocused(id) ? 'sw-focus' : '');
  const ring = (id: string) => <span className="dwell-ring" style={{ ['--dwell' as string]: nav.dwellFor(id) }} />;

  const btn = 'min-h-20 rounded-2xl border-[3px] border-line bg-panel px-6 text-2xl font-bold hover:bg-panel-2';

  return (
    <div className="flex min-h-full flex-col">
      {!engine.usingCamera && (
        <p role="status" className="bg-warn/15 border-warn/60 border-b-2 px-6 py-2 text-lg">
          <strong className="text-warn">Keyboard + Dwell Fallback Mode.</strong>{' '}
          {engine.mode === 'desktop'
            ? 'Camera sensing is off. Use Tab / arrows to move and Enter / Space or dwell to select.'
            : 'Live webcam sensing requires the Hushkey Electron desktop build with @smartspectra/node-sdk. Use Tab / arrows to move and Enter / Space or dwell to select.'}
        </p>
      )}

      {helpActive && (
        <div role="alert" className="alert-live bg-alert-deep flex flex-wrap items-center justify-between gap-4 px-6 py-4 text-3xl font-bold">
          <span>HELP REQUESTED — caregiver notified on this screen. Please come now.</span>
          <span className="text-xl font-normal">{new Date().toLocaleTimeString()}</span>
        </div>
      )}

      <header className="border-line flex flex-wrap items-center justify-between gap-4 border-b px-6 py-4">
        <div className="flex items-center gap-4">
          <span className="font-display text-4xl">Hushkey</span>
          <span className="text-mist-dim text-xl">
            {view === 'home' ? 'Switch workbench' : WORKSPACES.find((w) => w.id === view)?.name}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <ReadinessBadge engine={engine} />
          <button
            type="button"
            onClick={() => {
              setCaregiverOpen(true);
              void engine.setPaused(true);
            }}
            className="border-focus text-focus min-h-14 rounded-xl border-[3px] px-5 text-xl font-bold"
          >
            Caregiver override
          </button>
        </div>
      </header>

      <main className="flex-1 px-6 py-6">
        {view === 'home' && (
          <section aria-labelledby="home-title" className="grid gap-6 lg:grid-cols-[1fr_auto]">
            <div>
              <h1 id="home-title" className="sr-only">
                Choose a workspace
              </h1>
              <div className="grid gap-5 sm:grid-cols-2">
                {WORKSPACES.map((w, i) => (
                  <button
                    key={w.id}
                    type="button"
                    {...nav.itemProps(w.id)}
                    className={cls(
                      w.id,
                      'flex min-h-56 flex-col justify-end rounded-3xl border-[3px] p-7 text-left ' +
                        (w.id === 'help' ? 'border-alert bg-alert-deep/60' : 'border-line bg-panel'),
                    )}
                  >
                    {ring(w.id)}
                    <span className="text-mist-dim text-xl">0{i + 1}</span>
                    <span className="font-display text-5xl">{w.name}</span>
                    <span className="text-mist-dim mt-1 text-2xl">{w.blurb}</span>
                  </button>
                ))}
              </div>
            </div>
            <aside className="border-line bg-ink-2 flex flex-col items-center gap-3 rounded-3xl border p-5 lg:w-72">
              <SignalRing engine={engine} />
              <p className="text-mist-dim text-center text-lg">
                {engine.usingCamera
                  ? 'Slow breath out: next item. Held or double blink: select.'
                  : 'No live signal is shown because no camera is running.'}
              </p>
            </aside>
          </section>
        )}

        {view === 'reading' && (
          <section aria-labelledby="reading-title" className="grid gap-6">
            <article className="border-line bg-ink-2 rounded-3xl border p-8" aria-live="polite">
              <p className="text-mist-dim text-xl">
                Page {page + 1} of {READING.length}
              </p>
              <h1 id="reading-title" className="font-display mt-1 text-5xl">
                {READING[page]!.title}
              </h1>
              <div className="mt-5 max-w-5xl space-y-5" style={{ fontSize: fontPx, lineHeight: 1.5 }}>
                {READING[page]!.paragraphs.map((p) => (
                  <p key={p}>{p}</p>
                ))}
              </div>
            </article>
            <div className="flex flex-wrap gap-4">
              {[
                ['prev-page', 'Previous page'],
                ['next-page', 'Next page'],
                ['smaller', 'Smaller text'],
                ['larger', 'Larger text'],
                ['back', 'Back to workspaces'],
              ].map(([id, label]) => (
                <button key={id} type="button" {...nav.itemProps(id!)} className={cls(id!, btn)}>
                  {ring(id!)}
                  {label}
                </button>
              ))}
            </div>
          </section>
        )}

        {view === 'phrases' && (
          <section aria-labelledby="phrases-title" className="grid gap-6">
            <h1 id="phrases-title" className="font-display text-5xl">
              Quick phrases
            </h1>
            <div className="border-line bg-ink-2 min-h-24 rounded-3xl border p-6 text-4xl" aria-live="assertive">
              {lastSpoken ? (
                <>
                  <span className="text-mist-dim text-2xl">Said: </span>
                  {lastSpoken}
                </>
              ) : (
                <span className="text-mist-dim text-2xl">Select a phrase to say it aloud.</span>
              )}
            </div>
            {speechNote && <p className="text-warn text-xl">{speechNote}</p>}
            {!speechSupported() && !speechNote && (
              <p className="text-warn text-xl">This system has no speech synthesis. Phrases will be shown on screen.</p>
            )}
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {PHRASES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  {...nav.itemProps(p.id)}
                  className={cls(p.id, 'border-line bg-panel flex min-h-40 flex-col justify-end rounded-3xl border-[3px] p-6 text-left')}
                >
                  {ring(p.id)}
                  <span className="text-3xl font-bold">{p.text}</span>
                  <span className="text-mist-dim mt-1 text-xl">{p.hint}</span>
                </button>
              ))}
            </div>
            <button type="button" {...nav.itemProps('back')} className={cls('back', btn + ' justify-self-start')}>
              {ring('back')}
              Back to workspaces
            </button>
          </section>
        )}

        {view === 'media' && (
          <section aria-labelledby="media-title" className="grid gap-6">
            <h1 id="media-title" className="font-display text-5xl">
              Media
            </h1>
            <p className="text-mist-dim text-2xl" aria-live="polite">
              {playing ? 'Playing: ' + playing : 'Nothing playing'} · Volume {Math.round(volume * 100)}%
            </p>
            <div className="grid gap-5 sm:grid-cols-3">
              {(
                [
                  ['rain', 'Soft rain'],
                  ['ocean', 'Slow ocean'],
                  ['drone', 'Warm drone'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  {...nav.itemProps('sound-' + id)}
                  aria-pressed={playing === id}
                  className={cls(
                    'sound-' + id,
                    'flex min-h-44 flex-col justify-end rounded-3xl border-[3px] p-6 text-left ' +
                      (playing === id ? 'border-ice bg-panel-2' : 'border-line bg-panel'),
                  )}
                >
                  {ring('sound-' + id)}
                  <span className="font-display text-4xl">{label}</span>
                  <span className="text-mist-dim text-xl">{playing === id ? 'Playing — select to stop' : 'Select to play'}</span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-4">
              {[
                ['stop', 'Stop'],
                ['quieter', 'Quieter'],
                ['louder', 'Louder'],
                ['back', 'Back to workspaces'],
              ].map(([id, label]) => (
                <button key={id} type="button" {...nav.itemProps(id!)} className={cls(id!, btn)}>
                  {ring(id!)}
                  {label}
                </button>
              ))}
            </div>
            <p className="text-mist-dim text-lg">Soundscapes are generated live on this device with the Web Audio API.</p>
          </section>
        )}

        {view === 'help' && (
          <section aria-labelledby="help-title" className="grid gap-6">
            <h1 id="help-title" className="font-display text-5xl">
              Call for Help
            </h1>
            {!helpActive ? (
              <>
                <button
                  type="button"
                  {...nav.itemProps('send-help')}
                  className={cls('send-help', 'bg-alert text-ink border-alert min-h-64 rounded-3xl border-[6px] text-6xl font-bold')}
                >
                  {ring('send-help')}
                  CALL FOR HELP
                </button>
                <button type="button" {...nav.itemProps('back')} className={cls('back', btn + ' justify-self-start')}>
                  {ring('back')}
                  Back to workspaces
                </button>
              </>
            ) : (
              <>
                <p className="text-3xl">The alert banner and chime stay on until a caregiver clears them.</p>
                <button
                  type="button"
                  {...nav.itemProps('clear-help')}
                  className={cls('clear-help', btn + ' justify-self-start')}
                >
                  {ring('clear-help')}
                  Caregiver: clear alert
                </button>
              </>
            )}
            <p className="text-mist-dim text-lg">
              The alert is local: a full-width banner on this screen plus an audio chime. It does not call emergency
              services or send messages by itself.
            </p>
          </section>
        )}
      </main>

      <footer className="border-line text-mist-dim flex flex-wrap gap-x-8 gap-y-1 border-t px-6 py-3 text-lg">
        <span>Next: slow breath out · Tab · →</span>
        <span>Select: held blink · Enter · Space · dwell</span>
        <span>Back: Esc</span>
      </footer>

      {caregiverOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-6" role="dialog" aria-modal="true" aria-labelledby="cg-title">
          <div className="border-focus bg-ink-2 w-full max-w-2xl rounded-3xl border-[3px] p-8">
            <h2 id="cg-title" className="font-display text-4xl">
              Caregiver control
            </h2>
            <p className="text-mist-dim mt-2 text-xl">
              Breath and blink actions are paused. Use the mouse, touch or keyboard directly.
            </p>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <button
                type="button"
                autoFocus
                onClick={() => {
                  setCaregiverOpen(false);
                  void engine.setPaused(false);
                }}
                className="bg-ice text-ink min-h-20 rounded-2xl px-6 text-2xl font-bold"
              >
                Resume hands-free control
              </button>
              <button
                type="button"
                onClick={() => {
                  setCaregiverOpen(false);
                  setView('home');
                }}
                className="border-mist-dim min-h-20 rounded-2xl border-[3px] px-6 text-2xl font-bold"
              >
                Go to workspaces (keep paused)
              </button>
              {engine.usingCamera && (
                <button type="button" onClick={() => { setCaregiverOpen(false); onRecalibrate(); }} className="border-mist-dim min-h-20 rounded-2xl border-[3px] px-6 text-2xl font-bold">
                  Recalibrate
                </button>
              )}
              {engine.mode === 'desktop' && engine.usingCamera && (
                <button
                  type="button"
                  onClick={() => {
                    void engine.revokeConsent();
                    setCaregiverOpen(false);
                  }}
                  className="border-alert text-alert min-h-20 rounded-2xl border-[3px] px-6 text-2xl font-bold"
                >
                  Stop camera & withdraw consent
                </button>
              )}
              {helpActive && (
                <button
                  type="button"
                  onClick={() => setHelpActive(false)}
                  className="border-alert min-h-20 rounded-2xl border-[3px] px-6 text-2xl font-bold"
                >
                  Clear help alert
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
