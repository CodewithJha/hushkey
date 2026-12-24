import { useEffect, useRef, useState } from 'react';
import type { Engine } from './useEngine';
import { useSwitchNav } from './useSwitchNav';
import { Instruments } from './Instruments';
import { ReadinessBadge } from './StatusBits';
import type { SwitchAction } from './bridge';

const TILES = ['Sun', 'Moon', 'Star'];

/** A safe place to try the three gestures before anything real is on screen. */
export function Practice({ engine, onDone }: { engine: Engine; onDone: () => void }) {
  const blinkOnly = engine.status?.blinkOnly === true;
  const [done, setDone] = useState<Partial<Record<SwitchAction, boolean>>>({});
  const [picked, setPicked] = useState<string | null>(null);
  const items = [
    ...TILES.map((t) => ({ id: t, onSelect: () => setPicked(t) })),
    { id: 'ready', onSelect: onDone },
  ];
  const nav = useSwitchNav({
    items,
    report: engine.reportFallback,
    event: engine.lastEvent,
    autoMs: blinkOnly ? 3000 : undefined,
    hold: blinkOnly && (engine.status?.gesture.blinkHeldMs ?? 0) > 0,
    onBack: () => setPicked(null),
  });

  const seen = useRef(engine.lastEvent);
  useEffect(() => {
    const e = engine.lastEvent;
    if (!e || e === seen.current) return;
    seen.current = e;
    setDone((d) => ({ ...d, [e.action]: true }));
  }, [engine.lastEvent]);

  const steps: Array<[SwitchAction, string]> = [
    ['NEXT_ITEM', blinkOnly ? 'The highlight moves by itself' : 'Breathe out slowly to move to the next tile'],
    ['SELECT', 'Close your eyes until the tick, then open, to select'],
    ['BACK', 'Keep your eyes shut until two ticks, to go back'],
  ];

  return (
    <main className="stagger mx-auto flex min-h-full max-w-4xl flex-col justify-center gap-5 px-6 py-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="kicker">Practice · nothing happens by mistake here</p>
          <h1 className="mt-2 text-3xl font-bold">Try your three gestures</h1>
        </div>
        <ReadinessBadge engine={engine} />
      </header>
      <Instruments engine={engine} />
      <ol className="grid gap-1 text-lg" aria-label="Gestures to try">
        {steps.map(([action, text]) => (
          <li key={action} className={done[action] ? 'text-ok font-bold' : ''}>
            {done[action] || (blinkOnly && action === 'NEXT_ITEM') ? '✓' : '○'} {text}
          </li>
        ))}
      </ol>
      <p className="text-muted min-h-6 text-center" aria-live="polite">
        {picked ? 'You selected ' + picked + '.' : ''}
      </p>
      <div className="grid grid-cols-3 gap-3">
        {TILES.map((t) => (
          <button key={t} type="button" {...nav.itemProps(t)} className={'tile relative grid min-h-24 place-content-center text-2xl ' + (nav.isFocused(t) ? 'sw-focus' : '')}>
            <span className="dwell-ring" style={{ ['--dwell' as string]: nav.dwellFor(t) }} />
            {t}
          </button>
        ))}
      </div>
      <button type="button" {...nav.itemProps('ready')} className={'btn relative min-h-12 self-center px-8 text-base ' + (nav.isFocused('ready') ? 'sw-focus' : '')}>
        <span className="dwell-ring" style={{ ['--dwell' as string]: nav.dwellFor('ready') }} />
        Start using Hushkey
      </button>
    </main>
  );
}
