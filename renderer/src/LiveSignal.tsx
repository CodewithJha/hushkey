import { useEffect, useState } from 'react';
import type { SignalFrame } from '../../src/engine/types';

const WINDOW_MS = 12_000;

// Outside React state: packets arrive about 30 times a second and only these two drawings need them.
const live = { breath: [] as Array<{ t: number; v: number }>, eye: 0, eyeMax: 0 };

export function pushSignal(frame: SignalFrame): void {
  for (const p of frame.breathTrace) {
    if (p.t > (live.breath.at(-1)?.t ?? -Infinity)) live.breath.push({ t: p.t, v: p.value });
  }
  const end = live.breath.at(-1)?.t ?? 0;
  while (live.breath.length && end - live.breath[0]!.t > WINDOW_MS) live.breath.shift();
  const eye = frame.eyes?.at(-1);
  if (eye) {
    live.eye = eye.value;
    live.eyeMax = Math.max(live.eyeMax, eye.value);
  }
}

export function resetSignal(): void {
  live.breath = [];
  live.eye = live.eyeMax = 0;
}

function useRedraw(): void {
  const [, set] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => set((n) => n + 1), 100);
    return () => window.clearInterval(id);
  }, []);
}

/** The last 12 seconds of the SDK's breathing trace. */
export function BreathWave() {
  useRedraw();
  const pts = live.breath;
  const end = pts.at(-1)?.t ?? 0;
  const lo = Math.min(...pts.map((p) => p.v));
  const span = Math.max(...pts.map((p) => p.v)) - lo || 1;
  return (
    <svg className="wave" viewBox="0 0 100 30" preserveAspectRatio="none" role="img" aria-label="Live breathing wave from Presage SmartSpectra">
      {pts.length > 1 && (
        <polyline points={pts.map((p) => 100 - ((end - p.t) / WINDOW_MS) * 100 + ',' + (29 - ((p.v - lo) / span) * 28)).join(' ')} />
      )}
    </svg>
  );
}

/** How open the eyes are now, from the SDK's face landmarks, against the widest seen. */
export function EyeBar() {
  useRedraw();
  const open = live.eyeMax ? Math.min(1, live.eye / live.eyeMax) : 0;
  return (
    <div className="wave text-muted flex items-center gap-2 text-xs" role="img" aria-label="Live eye openness from Presage SmartSpectra">
      Eyes open
      <div className="ribbon mt-0! flex-1">
        <span className="ribbon-fill" style={{ width: open * 100 + '%' }} />
      </div>
    </div>
  );
}
