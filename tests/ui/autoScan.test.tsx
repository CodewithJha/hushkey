/**
 * @vitest-environment jsdom
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSwitchNav } from '../../renderer/src/useSwitchNav';

const items = ['a', 'b', 'c'].map((id) => ({ id, onSelect: () => {} }));

describe('auto scan', () => {
  afterEach(() => vi.useRealTimers());

  it('keeps moving through frequent blinks and stays put while the eyes are shut', () => {
    vi.useFakeTimers();
    const view = renderHook(({ hold }) => useSwitchNav({ items, autoMs: 3000, hold }), {
      initialProps: { hold: false },
    });
    // Small steps let React restart the scan timer right after each move.
    const wait = (ms: number) => {
      for (let t = 0; t < ms; t += 50) act(() => void vi.advanceTimersByTime(50));
    };

    // A blink every 2 s is shorter than one scan step.
    for (let i = 0; i < 3; i++) {
      view.rerender({ hold: true });
      wait(150);
      view.rerender({ hold: false });
      wait(1900);
    }
    expect(view.result.current.focusedId).toBe('c');

    view.rerender({ hold: true });
    wait(10_000);
    expect(view.result.current.focusedId).toBe('c');
    view.rerender({ hold: false });
    wait(3000);
    expect(view.result.current.focusedId).toBe('a');
  });
});
