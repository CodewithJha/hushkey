/**
 * @vitest-environment jsdom
 */
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import './setup';
import { Calibration } from '../../renderer/src/Calibration';
import type { Engine } from '../../renderer/src/useEngine';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function failed(calibrated: boolean) {
  return {
    mode: 'desktop',
    calibration: { phase: 'failed', progress: 0, failure: 'Your breathing could not be read.' },
    status: { calibrated, readiness: 'uncalibrated', quality: 'none', gesture: { breathLevel: null, exhaleProgress: 0, blinkHeldMs: 0 } },
    lastEvent: null,
    startCalibration: vi.fn(async () => undefined),
    cancelCalibration: vi.fn(async () => undefined),
  };
}

it('switches to blinks only by itself when the first calibration fails', async () => {
  vi.useFakeTimers();
  const engine = failed(false);
  render(<Calibration engine={engine as unknown as Engine} onContinue={vi.fn()} onSkip={vi.fn()} onKeep={vi.fn()} onCamera={vi.fn()} />);
  await act(() => vi.advanceTimersByTimeAsync(19_000));
  expect(engine.startCalibration).not.toHaveBeenCalled();
  await act(() => vi.advanceTimersByTimeAsync(1_500));
  expect(engine.startCalibration).toHaveBeenCalledExactlyOnceWith(true);
});

it('keeps the old calibration after a failed recalibration', async () => {
  const engine = failed(true);
  const onKeep = vi.fn();
  render(<Calibration engine={engine as unknown as Engine} onContinue={vi.fn()} onSkip={vi.fn()} onKeep={onKeep} onCamera={vi.fn()} />);
  expect(screen.queryByText(/switching to blinks only/i)).toBeNull();
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: /keep my old calibration/i })));
  expect(engine.cancelCalibration).toHaveBeenCalled();
  expect(onKeep).toHaveBeenCalled();
});
