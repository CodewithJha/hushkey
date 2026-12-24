/**
 * @vitest-environment jsdom
 */
import { afterEach, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import './setup';
import { App } from '../../renderer/src/App';

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(window, 'hushkey');
});

/** Behaves like the Electron main process with a saved profile and no camera session. */
function desktopBridge() {
  const sent: string[] = [];
  let status: (s: object) => void = () => undefined;
  let action: (e: object) => void = () => undefined;
  let paused = false;
  const current = () => ({
    running: false,
    paused,
    readiness: 'paused',
    reason: paused ? 'paused' : 'stopped',
    quality: 'none',
    talking: false,
    calibration: { phase: 'done', progress: 1 },
  });
  Object.assign(window, {
    hushkey: {
      getState: async () => ({ status: current() }),
      setMode: async () => status(current()),
      setHelp: async () => undefined,
      fallback: async (input: { kind: string; action: string }) => {
        sent.push(input.action);
        if (sent.length > 20) throw new Error('echo loop');
        if (input.action === 'PAUSE') paused = true;
        if (input.action === 'RESUME') paused = false;
        status(current());
        action({ action: input.action, source: input.kind, at: sent.length });
        return { ok: true, value: [] };
      },
      onStatus: (listener: typeof status) => ((status = listener), () => undefined),
      onCalibration: () => () => undefined,
      onAction: (listener: typeof action) => ((action = listener), () => undefined),
    },
  });
  return sent;
}

it('a stopped camera is not a caregiver pause', async () => {
  desktopBridge();
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole('button', { name: /keyboard \/ dwell instead/i }));
  await user.click(screen.getByRole('button', { name: 'Quick Phrases' }));
  await user.click(screen.getByRole('button', { name: /^needs/i }));
  await user.click(screen.getByRole('button', { name: /i need water/i }));
  expect(screen.getByText(/said:/i)).toBeTruthy();
  expect(screen.queryByText(/paused by caregiver/i)).toBeNull();
});

it('pausing and resuming sends each once, not in a loop', async () => {
  const sent = desktopBridge();
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole('button', { name: /keyboard \/ dwell instead/i }));
  await user.click(screen.getByRole('button', { name: /caregiver override/i }));
  await user.click(screen.getByRole('button', { name: /resume hands-free control/i }));
  await act(() => new Promise((r) => setTimeout(r, 50)));
  expect(sent).toEqual(['PAUSE', 'RESUME']);
});
