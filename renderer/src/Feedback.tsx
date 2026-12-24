import { useEffect, useRef, useState } from 'react';
import { tick } from './audio';
import type { Engine } from './useEngine';
import type { ActionSource, SwitchEvent } from './bridge';

const GESTURES: Partial<Record<ActionSource, string>> = {
  slow_exhale: 'Slow breath out',
  held_blink: 'Eyes closed',
  long_blink: 'Eyes shut 2 s',
  double_blink: 'Double blink',
};
const ACTIONS: Partial<Record<SwitchEvent['action'], string>> = { NEXT_ITEM: 'Next', SELECT: 'Select', BACK: 'Back' };

/**
 * Sound and a short notice for hands-free gestures. With the eyes shut the screen
 * is no help, so one tick says "open now to select" and two say "that is Back".
 */
export function Feedback({ engine }: { engine: Engine }) {
  const g = engine.status?.gesture;
  const stage = !engine.usingCamera || !g || g.blinkHeldMs < g.blinkTargetMs ? 0 : g.blinkHeldMs < g.backTargetMs ? 1 : 2;
  useEffect(() => {
    if (stage) tick(stage === 1 ? 880 : 440, stage);
  }, [stage]);

  const [notice, setNotice] = useState<string | null>(null);
  const seen = useRef(engine.lastEvent);
  useEffect(() => {
    const e = engine.lastEvent;
    if (e === seen.current) return;
    seen.current = e;
    const gesture = e && GESTURES[e.source];
    if (!gesture) return;
    if (e.action === 'NEXT_ITEM') tick(520, 1);
    setNotice(gesture + ' → ' + ACTIONS[e.action]);
  }, [engine.lastEvent]);
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 1800);
    return () => window.clearTimeout(id);
  }, [notice]);

  return notice ? (
    <p key={notice + engine.lastEvent?.at} role="status" className="toast">
      {notice}
    </p>
  ) : null;
}
