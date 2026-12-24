import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Engine } from './useEngine';
import { useSwitchNav, type SwitchItem } from './useSwitchNav';
import { ReadinessBadge } from './StatusBits';
import { READING } from './content';
import {
  playAlarm,
  playSoundscape,
  setSpeechMuted,
  speak,
  speechMuted,
  speechSupported,
  stopAlarm,
  type Soundscape,
  type SoundscapeId,
} from './audio';
import { Instruments } from './Instruments';
import { CameraPreview } from './CameraPreview';
import { Logo, WORKSPACE_ICONS } from './icons';
import { loadPhrases, savePhrases } from './phrases';
import { PhraseEditor } from './PhraseEditor';

/** How long each item stays lit when the screen scans itself. */
const AUTO_SCAN_MS = 3000;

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
  /** Back to the first screen to start, or restart, the camera. */
  onCamera: () => void;
}

export function Workbench({ engine, onRecalibrate, onCamera }: Props) {
  const [view, setView] = useState<View>('home');
  const [helpActive, setHelpActive] = useState(false);
  const [caregiverOpen, setCaregiverOpen] = useState(false);
  const [lastSpoken, setLastSpoken] = useState<string | null>(null);
  const [speechNote, setSpeechNote] = useState<string | null>(null);
  const [muted, setMuted] = useState(speechMuted);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const [phrases, setPhrases] = useState(loadPhrases);
  const [group, setGroup] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [phraseNote, setPhraseNote] = useState<string | null>(null);
  const groups = [...new Set(phrases.map((p) => p.group))];
  const groupPhrases = phrases.filter((p) => p.group === group);

  const [page, setPage] = useState(0);
  const [fontPx, setFontPx] = useState(24);
  const [highContrast, setHighContrast] = useState(false);

  const [playing, setPlaying] = useState<SoundscapeId | null>(null);
  const [volume, setVolume] = useState(0.35);
  const sound = useRef<Soundscape | null>(null);

  useEffect(() => {
    if (view !== 'home') engine.setMode(view);
    engine.recordLocal('workspace', view);
  }, [view]);

  const stopSound = useCallback(() => {
    sound.current?.stop();
    sound.current = null;
    setPlaying(null);
  }, []);
  useEffect(
    () => () => {
      sound.current?.stop();
      stopAlarm();
    },
    [],
  );

  const goHome = useCallback(() => {
    setView('home');
    setGroup(null);
  }, []);
  const toGroups = useCallback(() => setGroup(null), []);

  const [helpNote, setHelpNote] = useState<string | null>(null);
  useEffect(() => {
    if (!helpNote) return;
    const id = window.setTimeout(() => setHelpNote(null), 6000);
    return () => window.clearTimeout(id);
  }, [helpNote]);

  const clearHelp = useCallback(() => {
    setHelpActive(false);
    stopAlarm();
    engine.setHelp(false);
    setHelpNote('Help alert acknowledged.');
    setView('home');
  }, [engine]);

  const triggerHelp = useCallback(() => {
    setHelpActive(true);
    setHelpNote(null);
    playAlarm();
    engine.setHelp(true);
    engine.recordLocal('action', 'CALL_FOR_HELP', 'ui');
  }, [engine]);

  const { phoneUrl, setPhoneUrl } = engine;
  const [phoneNote, setPhoneNote] = useState<string | null>(null);
  const togglePhone = async () => {
    const r = await engine.bridge?.setPhoneAlert(!phoneUrl);
    if (!r) return;
    setPhoneUrl(r.ok ? r.value : null);
    setPhoneNote(r.ok ? null : r.error);
  };

  const say = useCallback(
    (text: string) => {
      setLastSpoken(text);
      engine.recordLocal('action', 'SPEAK', 'ui');
      if (muted) {
        setSpeechNote('Speech is muted. The phrase is shown on screen.');
        return;
      }
      setSpeechNote(speak(text) ? null : 'Speech output is not available on this system. The phrase is shown on screen instead.');
    },
    [engine, muted],
  );

  const exportLog = useCallback(
    async (format: 'json' | 'markdown') => {
      const r = await engine.exportLog(format);
      if (!r.ok) setExportNote(r.error);
      else if (r.path) setExportNote('Saved ' + format.toUpperCase() + ' log.');
      else setExportNote(engine.mode === 'desktop' ? 'Export cancelled.' : 'Downloaded ' + format.toUpperCase() + ' log.');
    },
    [engine],
  );

  // The way back to the camera has to be reachable without a mouse.
  const cameraButton = engine.mode === 'desktop' && (!engine.usingCamera || !!engine.error);
  const viewItems: SwitchItem[] = useMemo(() => {
    const back: SwitchItem = { id: 'back', onSelect: goHome };
    switch (view) {
      case 'home':
        return WORKSPACES.map((w) => ({ id: w.id, onSelect: () => setView(w.id) }));
      case 'reading':
        return [
          { id: 'prev-page', onSelect: () => setPage((p) => Math.max(0, p - 1)) },
          { id: 'next-page', onSelect: () => setPage((p) => Math.min(READING.length - 1, p + 1)) },
          { id: 'smaller', onSelect: () => setFontPx((f) => Math.max(18, f - 6)) },
          { id: 'larger', onSelect: () => setFontPx((f) => Math.min(60, f + 6)) },
          { id: 'contrast', onSelect: () => setHighContrast((v) => !v) },
          back,
        ];
      case 'phrases':
        if (group !== null) {
          return [
            ...groupPhrases.map((p) => ({ id: p.id, onSelect: () => say(p.text) })),
            { id: 'back', onSelect: toGroups },
          ];
        }
        return [
          ...groups.map((g) => ({ id: 'group:' + g, onSelect: () => setGroup(g) })),
          {
            id: 'mute',
            onSelect: () => {
              setMuted((m) => {
                const next = !m;
                setSpeechMuted(next);
                return next;
              });
            },
          },
          back,
        ];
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
        return [{ id: 'send-help', onSelect: triggerHelp }, back];
    }
  }, [view, goHome, say, playing, stopSound, volume, triggerHelp, group, phrases, toGroups]);
  const items = cameraButton ? [...viewItems, { id: 'camera', onSelect: onCamera }] : viewItems;

  // With blinks only, the screen scans itself. It holds still while the eyes are shut,
  // so the item chosen is the one that was lit when they closed.
  const autoScan = engine.autoScan && !caregiverOpen && !engine.pausedByCaregiver && !helpActive;

  const nav = useSwitchNav({
    items,
    report: engine.reportFallback,
    autoMs: autoScan ? AUTO_SCAN_MS : undefined,
    hold: autoScan && engine.status!.gesture.blinkHeldMs > 0,
    enabled: !caregiverOpen && !engine.pausedByCaregiver && !helpActive,
    onBack: view === 'home' || helpActive ? undefined : group !== null ? toGroups : goHome,
    screen: view + '/' + (group ?? ''),
    event: engine.lastEvent,
    // Only a caregiver can end an alert; a stray blink must not cancel it.
    blocked: engine.pausedByCaregiver || helpActive,
  });

  const openCaregiver = useCallback(() => {
    setCaregiverOpen(true);
    void engine.setPaused(true);
  }, [engine]);

  // Tab belongs to scanning, so the caregiver panel has its own key.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).tagName === 'INPUT';
      if (e.key.toLowerCase() === 'c' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey && !helpActive) openCaregiver();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openCaregiver, helpActive]);

  useEffect(() => {
    if (playing && sound.current) {
      sound.current.stop();
      sound.current = playSoundscape(playing, volume);
    }
  }, [volume]);

  const cls = (id: string, base: string) => base + ' relative ' + (nav.isFocused(id) ? 'sw-focus' : '');
  const ring = (id: string) => <span className="dwell-ring" style={{ ['--dwell' as string]: nav.dwellFor(id) }} />;
  const btn = 'btn min-h-12 px-5 text-base';
  const previewAllowed = engine.usingCamera && !!engine.previewStream;

  return (
    <div className="flex min-h-full flex-col">
      {!engine.usingCamera && (
        <p role="status" className="border-line text-muted border-b px-6 py-1.5 text-center text-xs">
          <strong className="text-warn">Keyboard and mouse mode.</strong>{' '}
          {engine.mode === 'desktop' ? 'The camera is off.' : 'The camera switch needs the Hushkey desktop app.'} Move with
          Tab or arrows, select with Enter or Space, or hold the pointer still.
        </p>
      )}

      {helpActive && <HelpTakeover onAcknowledge={clearHelp} />}
      {/* Nothing behind the alert may take focus, or Tab could leave it with no way to end it. */}
      <div className="contents" inert={helpActive}>
        <header className="border-line flex flex-wrap items-center justify-between gap-3 border-b px-6 py-3">
          <div className="flex items-center gap-3">
            <Logo />
            <span className="text-lg font-bold tracking-tight">Hushkey</span>
            <span className="border-line-strong text-muted ml-1 border-l pl-3 text-sm">
              {view === 'home' ? 'Home' : WORKSPACES.find((w) => w.id === view)?.name}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ReadinessBadge engine={engine} />
            {previewAllowed && (
              <button type="button" aria-pressed={showPreview} onClick={() => setShowPreview((v) => !v)} className="btn btn-ghost min-h-9 px-3 text-sm">
                {showPreview ? 'Hide camera view' : 'Show camera view'}
              </button>
            )}
            {engine.mode === 'desktop' && !engine.usingCamera && (
              <button type="button" {...nav.itemProps('camera')} className={cls('camera', 'btn btn-primary min-h-9 px-4 text-sm')}>
                {ring('camera')}
                Turn on camera
              </button>
            )}
            <button type="button" onClick={openCaregiver} aria-keyshortcuts="c" className="btn border-fg min-h-9 px-4 text-sm">
              Caregiver override
            </button>
          </div>
        </header>

        {engine.usingCamera && (
          <div className="mx-auto w-full max-w-6xl px-6 pt-4">
            <div className="preview-row flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <Instruments engine={engine} />
              </div>
              <CameraPreview stream={engine.previewStream} visible={showPreview && previewAllowed} />
            </div>
            {engine.cameraHint && <p className="text-warn pt-2 text-center text-sm">{engine.cameraHint}</p>}
          </div>
        )}

        {engine.usingCamera && engine.error && (
          <div role="alert" className="border-alert bg-alert/10 mx-6 mt-3 flex flex-wrap items-center justify-center gap-3 rounded-xl border px-4 py-2">
            <span className="text-base">{engine.error}</span>
            <button type="button" {...nav.itemProps('camera')} className={cls('camera', 'btn min-h-9 px-3 text-sm')}>
              {ring('camera')}
              Restart camera
            </button>
          </div>
        )}

        {exportNote && !caregiverOpen && (
          <p role="status" className="text-muted px-6 pt-3 text-center text-sm">
            {exportNote}
          </p>
        )}
        {helpNote && !helpActive && (
          <p role="status" className="border-ok/50 bg-ok/10 text-ok mx-6 mt-3 rounded-xl border px-4 py-2 text-base font-bold">
            {helpNote}
          </p>
        )}

        <main key={view} className={'mx-auto flex w-full max-w-6xl flex-1 flex-col px-6 py-5' + (view === 'home' ? ' justify-center' : '')}>
          {view === 'home' && (
            <section aria-labelledby="home-title" className="grid gap-4">
              <header className="text-center">
                <h1 id="home-title" className="text-2xl font-bold">
                  What would you like to do?
                </h1>
                <p className="text-muted mt-1 text-base">
                  {engine.pausedByCaregiver
                    ? 'Paused by caregiver. Keyboard, mouse, breath and blink wait until resume.'
                    : engine.autoScan
                      ? 'The highlight moves by itself. Close your eyes for about a second to select it.'
                      : engine.usingCamera
                        ? 'Breathe out slowly to move the highlight. Close your eyes for about a second to select it.'
                        : 'Move with Tab or the arrows and press Enter, or hold the pointer still on a tile.'}
                </p>
              </header>
              <div className="stagger grid gap-4 sm:grid-cols-2">
                {WORKSPACES.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    {...nav.itemProps(w.id)}
                    aria-label={w.name}
                    className={cls(w.id, 'tile home-tile flex min-h-44 flex-col justify-between gap-5 p-5' + (w.id === 'help' ? ' btn-danger' : ''))}
                  >
                    {ring(w.id)}
                    {WORKSPACE_ICONS[w.id]}
                    <span className="grid gap-1">
                      <span className="text-2xl font-bold tracking-tight">{w.name}</span>
                      <span className="text-muted text-sm font-normal">{w.blurb}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {view === 'reading' && (
            <section aria-labelledby="reading-title" className="stagger grid gap-4">
              <article
                className={'rounded-2xl border p-6 ' + (highContrast ? 'reading-contrast border-fg' : 'reading-paper border-line')}
                aria-live="polite"
              >
                <p className="reading-progress-label text-muted text-sm">
                  Page {page + 1} of {READING.length}
                </p>
                <div className="reading-progress mt-3" role="progressbar" aria-valuemin={1} aria-valuemax={READING.length} aria-valuenow={page + 1} aria-label="Reading progress">
                  <span style={{ width: ((page + 1) / READING.length) * 100 + '%' }} />
                </div>
                <h1 id="reading-title" className="mt-4 text-3xl font-bold">
                  {READING[page]!.title}
                </h1>
                <div className="mt-5 max-w-5xl space-y-5" style={{ fontSize: fontPx, lineHeight: 1.5 }}>
                  {READING[page]!.paragraphs.map((p) => (
                    <p key={p}>{p}</p>
                  ))}
                </div>
              </article>
              <div className="flex flex-wrap gap-3">
                {[
                  ['prev-page', 'Previous page'],
                  ['next-page', 'Next page'],
                  ['smaller', 'Smaller text'],
                  ['larger', 'Larger text'],
                  ['contrast', highContrast ? 'Standard contrast' : 'High contrast'],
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
            <section aria-labelledby="phrases-title" className="stagger grid gap-4">
              <h1 id="phrases-title" className="text-3xl font-bold">
                Quick phrases{group === null ? '' : ' · ' + group}
              </h1>
              <div className="border-line bg-surface min-h-16 rounded-xl border px-5 py-4 text-2xl" aria-live="assertive">
                {lastSpoken ? (
                  <>
                    <span className="text-muted text-base">Said: </span>
                    {lastSpoken}
                  </>
                ) : (
                  <span className="text-muted text-base">Select a phrase to say it aloud.</span>
                )}
              </div>
              {speechNote && <p className="text-warn text-sm">{speechNote}</p>}
              {!speechSupported() && !speechNote && (
                <p className="text-warn text-sm">This system has no speech synthesis. Phrases will be shown on screen.</p>
              )}
              {muted && <p className="text-warn text-sm">Speech is muted. Phrases still appear on screen.</p>}
              <div key={group ?? 'groups'} className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {group === null
                  ? groups.map((g) => (
                      <button key={g} type="button" {...nav.itemProps('group:' + g)} className={cls('group:' + g, 'tile flex min-h-32 flex-col justify-end p-4')}>
                        {ring('group:' + g)}
                        <span className="text-2xl font-bold tracking-tight">{g}</span>
                        <span className="text-muted mt-1 text-sm font-normal">
                          {phrases.filter((p) => p.group === g).map((p) => p.text).join(' · ')}
                        </span>
                      </button>
                    ))
                  : groupPhrases.map((p) => (
                      <button key={p.id} type="button" {...nav.itemProps(p.id)} className={cls(p.id, 'tile flex min-h-28 flex-col justify-end p-4')}>
                        {ring(p.id)}
                        <span className="text-lg leading-snug font-bold">{p.text}</span>
                        {p.hint && <span className="text-muted mt-1 text-sm font-normal">{p.hint}</span>}
                      </button>
                    ))}
              </div>
              <div className="flex flex-wrap gap-4">
                {group === null && (
                  <button type="button" {...nav.itemProps('mute')} className={cls('mute', btn)}>
                    {ring('mute')}
                    {muted ? 'Unmute speech' : 'Mute speech'}
                  </button>
                )}
                <button type="button" {...nav.itemProps('back')} className={cls('back', btn)}>
                  {ring('back')}
                  {group === null ? 'Back to workspaces' : 'Back to groups'}
                </button>
              </div>
            </section>
          )}

          {view === 'media' && (
            <section aria-labelledby="media-title" className="stagger grid gap-4">
              <h1 id="media-title" className="text-3xl font-bold">
                Media
              </h1>
              <div className={'media-stage' + (playing ? ' media-live' : '')} aria-live="polite">
                <div>
                  <div className="media-bars" aria-hidden>
                    {Array.from({ length: 7 }).map((_, i) => (
                      <span key={i} />
                    ))}
                  </div>
                  <p className="text-muted mt-3 text-center text-sm">
                    {playing ? 'Playing: ' + playing : 'Nothing playing'} · Volume {Math.round(volume * 100)}%
                  </p>
                </div>
              </div>
              <div className="stagger grid gap-3 sm:grid-cols-3">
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
                    className={cls('sound-' + id, 'tile flex min-h-32 flex-col justify-end p-4' + (playing === id ? ' tile-on' : ''))}
                  >
                    {ring('sound-' + id)}
                    <span className="text-xl font-bold tracking-tight">{label}</span>
                    <span className="text-muted text-sm font-normal">{playing === id ? 'Playing — select to stop' : 'Select to play'}</span>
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
              <p className="text-muted text-sm">Soundscapes are generated live on this device with the Web Audio API. No audio files are loaded.</p>
            </section>
          )}

          {view === 'help' && (
            <section aria-labelledby="help-title" className="stagger grid gap-4">
              <h1 id="help-title" className="text-3xl font-bold">
                Call for Help
              </h1>
              <button
                type="button"
                {...nav.itemProps('send-help')}
                className={cls('send-help', 'btn btn-danger min-h-44 text-4xl tracking-tight')}
              >
                {ring('send-help')}
                CALL FOR HELP
              </button>
              <button type="button" {...nav.itemProps('back')} className={cls('back', btn + ' justify-self-start')}>
                {ring('back')}
                Back to workspaces
              </button>
              <p className="text-muted text-sm">
                The whole screen turns red and a loud alarm repeats until a caregiver acknowledges it
                {phoneUrl ? ', and the caregiver phone page rings too' : ''}. It does not call emergency services.
              </p>
            </section>
          )}
        </main>

        <footer className="border-line text-muted flex flex-wrap justify-center gap-x-8 gap-y-1 border-t px-6 py-3 text-xs">
          <span>
            Next: slow breath out <kbd className="kbd">Tab</kbd> <kbd className="kbd">→</kbd>
          </span>
          <span>
            Select: close eyes, open <kbd className="kbd">Enter</kbd> <kbd className="kbd">Space</kbd>
          </span>
          <span>
            Back: eyes shut 2 s <kbd className="kbd">Esc</kbd>
          </span>
          <span>
            Caregiver <kbd className="kbd">C</kbd>
          </span>
        </footer>
      </div>

      {caregiverOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-6 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="cg-title">
          <div className="stagger border-line-strong bg-surface w-full max-w-2xl rounded-2xl border p-6">
            <h2 id="cg-title" className="text-2xl font-bold">
              {editing ? 'Quick phrases' : 'Caregiver control'}
            </h2>
            {editing ? (
              <PhraseEditor
                phrases={phrases}
                onCancel={() => setEditing(false)}
                onSave={(next) => {
                  setPhrases(next);
                  setGroup(null);
                  setEditing(false);
                  setPhraseNote(savePhrases(next) ? 'Phrases saved.' : 'Could not save on this computer. They last until Hushkey closes.');
                }}
              />
            ) : (
              <>
            <p className="text-muted mt-2 text-sm">
              Keyboard, dwell, click, breath and blink are paused. This caregiver panel still works.
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                autoFocus
                onClick={() => {
                  setCaregiverOpen(false);
                  void engine.setPaused(false);
                }}
                className="btn btn-primary min-h-12 px-4 text-base"
              >
                Resume hands-free control
              </button>
              <button
                type="button"
                onClick={() => {
                  setCaregiverOpen(false);
                  setView('home');
                }}
                className="btn min-h-12 px-4 text-base"
              >
                Go to workspaces (keep paused)
              </button>
              {engine.usingCamera && (
                <button
                  type="button"
                  onClick={() => {
                    setCaregiverOpen(false);
                    onRecalibrate();
                  }}
                  className="btn min-h-12 px-4 text-base"
                >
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
                  className="btn btn-danger min-h-12 px-4 text-base"
                >
                  Stop camera & withdraw consent
                </button>
              )}
              <button type="button" onClick={() => setEditing(true)} className="btn min-h-12 px-4 text-base">
                Edit quick phrases
              </button>
              <button
                type="button"
                onClick={() => {
                  playAlarm();
                  window.setTimeout(stopAlarm, 1200);
                }}
                className="btn min-h-12 px-4 text-base"
              >
                Test alarm sound
              </button>
              {engine.mode === 'desktop' && (
                <button type="button" aria-pressed={!!phoneUrl} onClick={() => void togglePhone()} className="btn min-h-12 px-4 text-base">
                  {phoneUrl ? 'Turn off phone alerts' : 'Alert a phone on this Wi-Fi'}
                </button>
              )}
              <button type="button" onClick={() => void exportLog('json')} className="btn min-h-12 px-4 text-base">
                Export JSON log
              </button>
              <button type="button" onClick={() => void exportLog('markdown')} className="btn min-h-12 px-4 text-base">
                Export Markdown log
              </button>
            </div>
            {phoneUrl && (
              <p className="mt-4 text-sm">
                Open this on the caregiver&apos;s phone, on the same Wi-Fi, and tap “Turn on alerts”:
                <span className="border-line-strong mt-2 block rounded-lg border px-3 py-2 text-lg font-bold break-all select-all">{phoneUrl}</span>
              </p>
            )}
            {phoneNote && <p className="text-warn mt-4 text-sm">{phoneNote}</p>}
            {exportNote && <p className="text-muted mt-4 text-sm">{exportNote}</p>}
            {phraseNote && <p className="text-muted mt-4 text-sm">{phraseNote}</p>}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function HelpTakeover({ onAcknowledge }: { onAcknowledge: () => void }) {
  const [since] = useState(() => new Date().toLocaleTimeString());
  return (
    <div role="alert" className="help-takeover fixed inset-0 z-40 grid place-content-center justify-items-center gap-5 p-8 text-center">
      <span className="text-8xl font-bold tracking-tight">HELP</span>
      <span className="text-3xl font-bold">Help requested. Caregiver, please come now.</span>
      <span className="text-lg">Since {since}</span>
      {/* Not a switch item and not focused: only a deliberate press by a caregiver ends the alert. */}
      <button type="button" onClick={onAcknowledge} className="btn btn-primary mt-4 min-h-14 px-6 text-lg">
        Caregiver: acknowledge alert
      </button>
    </div>
  );
}
