/**
 * @vitest-environment jsdom
 */
import { afterEach, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import './setup';
import { App } from '../../renderer/src/App';
import { Workbench } from '../../renderer/src/Workbench';
import type { Engine } from '../../renderer/src/useEngine';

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
      stop: async () => undefined,
      setConsent: async (granted: boolean) => (sent.push('consent:' + granted), { granted }),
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
  await user.click(screen.getByRole('button', { name: /keyboard or mouse instead/i }));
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
  await user.click(screen.getByRole('button', { name: /keyboard or mouse instead/i }));
  await user.click(screen.getByRole('button', { name: /caregiver override/i }));
  await user.click(screen.getByRole('button', { name: /resume hands-free control/i }));
  await act(() => new Promise((r) => setTimeout(r, 50)));
  expect(sent).toEqual(['consent:false', 'PAUSE', 'RESUME']);
});

it('asks for a key when the build ships without one, and saves it', async () => {
  desktopBridge();
  const saved: string[] = [];
  const bridge = (window as unknown as { hushkey: Record<string, unknown> }).hushkey;
  const status = (keyConfigured: boolean) => ({ sdk: { keyConfigured }, calibration: { phase: 'idle' } });
  bridge.getState = async () => ({ status: status(false) });
  bridge.setApiKey = async (key: string) => (saved.push(key), { ok: true, value: status(true) });
  const user = userEvent.setup();
  render(<App />);
  await user.type(await screen.findByLabelText(/presage api key/i), 'test-key-123456');
  await user.click(screen.getByRole('button', { name: 'Save key' }));
  expect(saved).toEqual(['test-key-123456']);
  expect(screen.queryByLabelText(/presage api key/i)).toBeNull();
});

/** The workbench as it looks while the camera switch is on. */
const cameraEngine = (over: Partial<Engine>) =>
  ({ mode: 'desktop', usingCamera: true, autoScan: false, status: null, error: null, lastEvent: null, reportFallback() {}, recordLocal() {}, setMode() {}, setHelp() {}, setPhoneUrl() {}, ...over }) as unknown as Engine;

it('offers the camera restart to keyboard and dwell, not only the mouse', async () => {
  const user = userEvent.setup();
  let restarted = 0;
  render(<Workbench engine={cameraEngine({ error: 'The camera stopped.' })} onRecalibrate={() => {}} onCamera={() => restarted++} />);
  for (let i = 0; i < 4; i++) await user.keyboard('{Tab}');
  await user.keyboard('{Enter}');
  expect(restarted).toBe(1);
});

it('keeps focus on the help alert, and Enter presses the lit item after a mouse click', async () => {
  const user = userEvent.setup();
  render(<Workbench engine={cameraEngine({})} onRecalibrate={() => {}} onCamera={() => {}} />);
  await user.click(screen.getByRole('button', { name: 'Reading' }));
  await user.click(screen.getByRole('button', { name: 'Next page' }));
  // Previous, Next, Smaller, Larger, Contrast, Back: five steps light Back.
  for (let i = 0; i < 5; i++) await user.keyboard('{Tab}');
  await user.keyboard('{Enter}');
  await user.click(screen.getByRole('button', { name: 'Call for Help' }));
  await user.click(screen.getByRole('button', { name: /^call for help$/i }));
  expect(screen.getByRole('button', { name: /caregiver override/i }).closest('[inert]')).not.toBeNull();
  expect(screen.getByRole('button', { name: /acknowledge alert/i }).closest('[inert]')).toBeNull();
});
