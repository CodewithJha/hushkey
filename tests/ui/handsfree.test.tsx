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
  Reflect.deleteProperty(window, 'HushkeyCamera');
});

it('one held blink presses one button, on the calibration screen too', async () => {
  let emit: (e: object) => void = () => undefined;
  const status = {
    readiness: 'ready',
    reason: 'ok',
    quality: 'good',
    talking: false,
    paused: false,
    calibration: { phase: 'done', progress: 1 },
  };
  Object.assign(window, {
    hushkey: {
      getState: async () => ({ status }),
      setConsent: async () => ({ granted: true }),
      start: async () => ({ ok: true, value: status }),
      setMode: async () => undefined,
      onStatus: () => () => undefined,
      onCalibration: () => () => undefined,
      onAction: (listener: typeof emit) => {
        emit = listener;
        return () => undefined;
      },
    },
    HushkeyCamera: class {
      start = async () => null;
      stop = async () => undefined;
    },
  });
  const blink = () => act(() => emit({ action: 'SELECT', source: 'held_blink', at: Date.now() }));

  render(<App />);
  await userEvent.setup().click(screen.getByRole('button', { name: /i agree/i }));
  await screen.findByRole('button', { name: /open the workbench/i });

  blink();
  expect(screen.getByRole('button', { name: 'Reading' })).toBeTruthy();
  expect(screen.queryByRole('heading', { name: /the window at dawn/i })).toBeNull();

  blink();
  expect(screen.getByRole('heading', { name: /the window at dawn/i })).toBeTruthy();
});
