import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

type Tile = 'reading' | 'phrases' | 'media' | 'help';

const TILES: Array<{ id: Tile; name: string; note: string }> = [
  { id: 'reading', name: 'Reading', note: 'Large-type pages' },
  { id: 'phrases', name: 'Quick Phrases', note: 'Speak with one select' },
  { id: 'media', name: 'Media', note: 'Calm soundscapes' },
  { id: 'help', name: 'Call for Help', note: 'Alert a caregiver' },
];

const PHRASES = ['I need water', 'Please adjust my pillow', "I'm comfortable", 'Call my caregiver'];
const DWELL_MS = 1600;

/** Interactive keyboard / dwell preview of the switch board. No camera input is used or simulated. */
export function SwitchPreview() {
  const [focus, setFocus] = useState(0);
  const [open, setOpen] = useState<Tile | null>(null);
  const [log, setLog] = useState<string[]>(['Preview ready. Press Tab or → to move focus.']);
  const [spoken, setSpoken] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [help, setHelp] = useState(false);
  const [exhale, setExhale] = useState(0);
  const [blink, setBlink] = useState(0);
  const [dwell, setDwell] = useState<{ id: string; p: number } | null>(null);
  const dwellTimer = useRef<number | null>(null);
  const dwellRaf = useRef<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const push = useCallback((line: string) => setLog((l) => [line, ...l].slice(0, 5)), []);

  const items: string[] = open === null ? TILES.map((t) => t.id) : open === 'phrases' ? [...PHRASES.map((_, i) => 'p' + i), 'back'] : open === 'reading' ? ['prev', 'next', 'back'] : open === 'help' ? [help ? 'clear' : 'alert', 'back'] : ['back'];

  const activate = useCallback(
    (id: string, how: string) => {
      if (id === 'back') {
        setOpen(null);
        setFocus(0);
        push(how + ' → back to workspaces');
        return;
      }
      if (open === null) {
        setOpen(id as Tile);
        setFocus(0);
        push(how + ' → opened ' + TILES.find((t) => t.id === id)?.name);
        return;
      }
      if (id.startsWith('p')) {
        const text = PHRASES[Number(id.slice(1))]!;
        setSpoken(text);
        if ('speechSynthesis' in window) {
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
        }
        push(how + ' → spoke “' + text + '”');
      } else if (id === 'next') {
        setPage((p) => Math.min(4, p + 1));
        push(how + ' → next page');
      } else if (id === 'prev') {
        setPage((p) => Math.max(1, p - 1));
        push(how + ' → previous page');
      } else if (id === 'alert') {
        setHelp(true);
        push(how + ' → help alert raised');
      } else if (id === 'clear') {
        setHelp(false);
        push(how + ' → alert cleared');
      }
    },
    [open, push],
  );

  const previewExhale = () => {
    setExhale(1);
    setFocus((f) => (f + 1) % items.length);
    push('Preview slow exhale → next item');
    window.setTimeout(() => setExhale(0), 700);
  };
  const previewBlink = () => {
    setBlink(1);
    activate(items[focus % items.length]!, 'Preview held blink');
    window.setTimeout(() => setBlink(0), 700);
  };

  const onKey = (e: React.KeyboardEvent) => {
    const n = items.length;
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      setFocus((f) => (f + 1) % n);
      push('Tab → next item');
    } else if (e.key === 'Tab' || e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      if (e.key === 'Tab') e.preventDefault();
      if (e.key !== 'Tab') e.preventDefault();
      setFocus((f) => (f - 1 + n) % n);
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      setFocus((f) => (f + 1) % n);
      push('Arrow → next item');
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      activate(items[focus % n]!, e.key === ' ' ? 'Space' : 'Enter');
    } else if (e.key === 'Escape' && open) {
      activate('back', 'Esc');
    }
  };

  const stopDwell = () => {
    if (dwellTimer.current !== null) clearTimeout(dwellTimer.current);
    if (dwellRaf.current !== null) cancelAnimationFrame(dwellRaf.current);
    dwellTimer.current = null;
    setDwell(null);
  };
  useEffect(() => stopDwell, []);

  const startDwell = (id: string) => {
    stopDwell();
    setFocus(Math.max(0, items.indexOf(id)));
    const t0 = performance.now();
    const tick = () => {
      const p = Math.min(1, (performance.now() - t0) / DWELL_MS);
      setDwell({ id, p });
      if (p < 1) dwellRaf.current = requestAnimationFrame(tick);
    };
    dwellRaf.current = requestAnimationFrame(tick);
    dwellTimer.current = window.setTimeout(() => {
      stopDwell();
      activate(id, 'Dwell');
    }, DWELL_MS);
  };

  const tileProps = (id: string) => ({
    onPointerEnter: (e: ReactPointerEvent) => e.pointerType !== 'touch' && startDwell(id),
    onPointerLeave: stopDwell,
    onClick: () => {
      stopDwell();
      activate(id, 'Click');
    },
  });

  const focused = items[focus % items.length];
  const cls = (id: string, base: string) => base + ' relative ' + (focused === id ? 'sw-focus' : '');
  const ring = (id: string) => <span aria-hidden className="dwell-ring" style={{ ['--dwell' as string]: dwell?.id === id ? dwell.p : 0 }} />;

  return (
    <div className="rule bg-deep/80 overflow-hidden rounded-[28px] border backdrop-blur">
      <div className="rule flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3">
        <p className="font-mono text-glacier text-xs tracking-[0.18em] uppercase">Interactive preview · no camera · not live sensing</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => rootRef.current?.focus()}
            className="border-amber text-amber rounded-full border px-4 py-1.5 text-sm font-semibold"
          >
            Focus the preview
          </button>
          <button type="button" onClick={previewExhale} className="rule rounded-full border px-4 py-1.5 text-sm font-semibold">
            Preview slow exhale
          </button>
          <button type="button" onClick={previewBlink} className="rule rounded-full border px-4 py-1.5 text-sm font-semibold">
            Preview held blink
          </button>
        </div>
      </div>
      <div className="grid gap-3 px-5 pt-4 md:grid-cols-2">
        <div>
          <p className="text-fog-dim font-mono text-xs uppercase">Preview exhale ribbon</p>
          <div className="rule mt-1 h-3 overflow-hidden rounded-full border">
            <span className="bg-glacier block h-full" style={{ width: exhale * 100 + '%' }} />
          </div>
        </div>
        <div>
          <p className="text-fog-dim font-mono text-xs uppercase">Preview blink hold</p>
          <div className="rule mt-1 h-3 overflow-hidden rounded-full border">
            <span className="bg-amber block h-full" style={{ width: blink * 100 + '%' }} />
          </div>
        </div>
      </div>
      {help && (
        <p role="alert" className="bg-coral/25 text-fog px-5 py-3 text-lg font-bold">
          HELP REQUESTED — caregiver banner shown on the device.
        </p>
      )}
      <div
        ref={rootRef}
        tabIndex={0}
        role="application"
        aria-label="Switch board preview. Use Tab or arrow keys to move, Enter or Space to select."
        onKeyDown={onKey}
        className="grid gap-6 p-5 outline-none focus:outline-none focus-visible:outline-none md:grid-cols-[1.4fr_1fr] md:p-7"
      >
        <div>
          {open === null && (
            <div className="grid grid-cols-2 gap-4">
              {TILES.map((t, i) => (
                <button
                  key={t.id}
                  type="button"
                  tabIndex={-1}
                  {...tileProps(t.id)}
                  className={cls(
                    t.id,
                    'flex min-h-36 flex-col justify-end rounded-2xl border p-5 text-left transition-colors ' +
                      (t.id === 'help' ? 'border-coral/60 bg-coral/15' : 'rule bg-slate/70'),
                  )}
                >
                  {ring(t.id)}
                  <span className="text-fog-dim font-mono text-xs">0{i + 1}</span>
                  <span className="display text-3xl">{t.name}</span>
                  <span className="text-fog-dim text-sm">{t.note}</span>
                </button>
              ))}
            </div>
          )}
          {open === 'phrases' && (
            <div className="grid gap-4">
              <p className="rule bg-night/60 min-h-16 rounded-2xl border p-4 text-2xl" aria-live="polite">
                {spoken ?? <span className="text-fog-dim text-lg">Select a phrase to hear it.</span>}
              </p>
              <div className="grid grid-cols-2 gap-3">
                {PHRASES.map((p, i) => (
                  <button key={p} type="button" tabIndex={-1} {...tileProps('p' + i)} className={cls('p' + i, 'rule bg-slate/70 min-h-24 rounded-2xl border p-4 text-left text-xl font-semibold')}>
                    {ring('p' + i)}
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}
          {open === 'reading' && (
            <div className="rule bg-night/60 rounded-2xl border p-6">
              <p className="text-fog-dim font-mono text-xs">Page {page} of 4</p>
              <p className="display mt-2 text-4xl">The window at dawn</p>
              <p className="mt-3 text-2xl leading-relaxed">
                The light arrives slowly. First the sky turns the colour of a pale shell, then the rooftops across the lane take on their edges again.
              </p>
            </div>
          )}
          {open === 'media' && (
            <p className="rule bg-night/60 rounded-2xl border p-6 text-xl">
              In the desktop app this workspace plays rain, ocean and drone soundscapes generated with the Web Audio API.
            </p>
          )}
          {open === 'help' && !help && (
            <button type="button" tabIndex={-1} {...tileProps('alert')} className={cls('alert', 'bg-coral text-night min-h-44 w-full rounded-2xl text-4xl font-bold')}>
              {ring('alert')}
              CALL FOR HELP
            </button>
          )}
          {open === 'help' && help && (
            <button type="button" tabIndex={-1} {...tileProps('clear')} className={cls('clear', 'rule bg-slate/70 min-h-20 rounded-2xl border px-6 text-xl font-semibold')}>
              {ring('clear')}
              Caregiver: clear alert
            </button>
          )}
          {open !== null && open !== 'reading' && (
            <button type="button" tabIndex={-1} {...tileProps('back')} className={cls('back', 'rule mt-4 rounded-xl border px-5 py-3 font-semibold')}>
              {ring('back')}
              Back to workspaces
            </button>
          )}
          {open === 'reading' && (
            <div className="mt-4 flex flex-wrap gap-3">
              {[
                ['prev', 'Previous page'],
                ['next', 'Next page'],
                ['back', 'Back to workspaces'],
              ].map(([id, label]) => (
                <button key={id} type="button" tabIndex={-1} {...tileProps(id!)} className={cls(id!, 'rule rounded-xl border px-5 py-3 font-semibold')}>
                  {ring(id!)}
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
        <ol className="rule bg-night/50 rounded-2xl border p-4 font-mono text-sm" aria-live="polite" aria-label="Recent preview actions">
          {log.map((l, i) => (
            <li key={l + i} className={i === 0 ? 'text-fog py-1' : 'text-fog-dim py-1'}>
              {l}
            </li>
          ))}
        </ol>
      </div>
      <p className="rule text-fog-dim border-t px-5 py-3 text-sm">
        This preview responds to keyboard, pointer dwell, clicks, and the labelled preview exhale / blink buttons. It
        does not use a webcam. In the desktop app, a slow breath out moves focus and a held blink selects, using live
        SmartSpectra signals.
      </p>
    </div>
  );
}
