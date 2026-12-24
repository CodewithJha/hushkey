import { useState } from 'react';

const STAGES = [
  {
    id: 'camera',
    n: '01',
    title: 'Camera',
    body: 'After explicit consent, a normal webcam feeds the Presage SmartSpectra SDK. Frames stay on the device. This page never opens a camera.',
  },
  {
    id: 'gate',
    n: '02',
    title: 'Confidence gate',
    body: 'Each frame is checked for camera readiness, freshness and stability. Breathing-rate confidence below 45/100 pauses breath gestures; blinks are judged on their own.',
  },
  {
    id: 'talk',
    n: '03',
    title: 'Talking suppression',
    body: 'Speech changes breathing and blinks. While talking is detected, and for 800 ms after, gestures are suppressed so conversation cannot fire the switch.',
  },
  {
    id: 'cal',
    n: '04',
    title: 'Personal calibration',
    body: 'The app waits for a trusted breathing signal, learns 15 seconds of normal breathing and blinking, then two slow breaths out. Thresholds come from that person, not from a fixed default.',
  },
  {
    id: 'switch',
    n: '05',
    title: 'Breath / blink switch',
    body: 'A slow breath out moves to the next item. Closing the eyes about a second, or a double blink, selects. Two seconds goes back. Timing guards keep ordinary breaths and blinks from firing.',
  },
  {
    id: 'work',
    n: '06',
    title: 'Workspaces',
    body: 'The same three actions drive Reading, Quick Phrases, Media, and Call for Help. Keyboard, dwell, and the caregiver stay available at every step.',
  },
] as const;

export function Pipeline() {
  const [active, setActive] = useState<(typeof STAGES)[number]['id']>('camera');
  const current = STAGES.find((s) => s.id === active) ?? STAGES[0];

  return (
    <div className="pipeline">
      <ol className="pipeline-track" aria-label="Signal pipeline stages">
        {STAGES.map((stage, i) => (
          <li key={stage.id}>
            <button
              type="button"
              className={'pipeline-node' + (active === stage.id ? ' is-active' : '')}
              aria-pressed={active === stage.id}
              onClick={() => setActive(stage.id)}
            >
              <span className="mono">{stage.n}</span>
              <strong>{stage.title}</strong>
            </button>
            {i < STAGES.length - 1 && <span className="pipeline-join" aria-hidden />}
          </li>
        ))}
      </ol>
      <div className="pipeline-detail" aria-live="polite">
        <p className="eyebrow">{current.n} · {current.title}</p>
        <p>{current.body}</p>
      </div>
    </div>
  );
}
