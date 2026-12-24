import { useCallback, useEffect, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { SwitchEvent } from '../../src/engine/types';

export interface SwitchItem {
  id: string;
  /** Runs when the item is selected. */
  onSelect: () => void;
}

// Shared by every screen: after a choice the pointer must move before dwell starts again,
// or a resting pointer would press whatever appears under it next.
const REARM_PX = 12;
let pointerAt = { x: 0, y: 0 };
let chosen: { x: number; y: number; at: number; dwell: boolean } | null = null;
const movedSinceChoice = () => !chosen || Math.hypot(pointerAt.x - chosen.x, pointerAt.y - chosen.y) > REARM_PX;
const noteChoice = (dwell: boolean) => (chosen = { ...pointerAt, at: performance.now(), dwell });
window.addEventListener('pointermove', (e) => (pointerAt = { x: e.clientX, y: e.clientY }), true);

export interface SwitchNavOptions {
  items: SwitchItem[];
  /** Disable scanning, e.g. on the consent screen before choosing. */
  enabled?: boolean;
  dwellMs?: number;
  /** Called on BACK (Escape). */
  onBack?: () => void;
  /** The engine's latest switch event (breath, blink or caregiver). */
  event?: SwitchEvent | null;
  /** Ignore breath and blink events, e.g. while a caregiver has paused input. */
  blocked?: boolean;
  /** Names the list on screen; scanning starts from the top when it changes. */
  screen?: string;
  /** Move on by itself this often, for a person with one switch (blinks). */
  autoMs?: number;
  /** Stay on the lit item for now, e.g. while the eyes are shut. */
  hold?: boolean;
  /** Records keyboard and dwell use in the session log. */
  report?: (kind: 'keyboard' | 'dwell', action: 'NEXT_ITEM' | 'SELECT' | 'BACK') => void;
}

export interface ItemProps {
  'data-switch-id': string;
  onPointerLeave: () => void;
  onPointerMove: (e: ReactPointerEvent) => void;
  onClick: (e: ReactMouseEvent) => void;
  style?: CSSProperties;
}

/**
 * One- and two-switch navigation shared by keyboard, dwell and (via the
 * Electron bridge) breath/blink input.
 *  - next(): move focus to the next item (slow exhale, Tab, ArrowRight/Down)
 *  - prev(): move focus back (Shift+Tab, ArrowLeft/Up)
 *  - select(): activate the focused item (held blink, Enter, Space, dwell)
 */
export function useSwitchNav({ items, enabled = true, dwellMs = 1600, onBack, event, blocked = false, screen, autoMs, hold = false, report }: SwitchNavOptions) {
  const [index, setIndex] = useState(0);
  const [dwell, setDwell] = useState(0);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const indexRef = useRef(index);
  indexRef.current = index;
  const dwellTimer = useRef<number | null>(null);
  const dwellRaf = useRef<number | null>(null);
  const hoverId = useRef<string | null>(null);

  const count = items.length;
  const safeIndex = count === 0 ? 0 : index % count;

  useEffect(() => {
    if (index >= count && count > 0) setIndex(0);
  }, [count, index]);

  useEffect(() => setIndex(0), [screen]);

  const next = useCallback(() => {
    const n = itemsRef.current.length;
    if (n) setIndex((i) => (i + 1) % n);
  }, []);
  const prev = useCallback(() => {
    const n = itemsRef.current.length;
    if (n) setIndex((i) => (i - 1 + n) % n);
  }, []);
  // Holding must not restart the timer, or frequent natural blinks would stall the scan.
  const holdRef = useRef(hold);
  holdRef.current = hold;
  useEffect(() => {
    if (!autoMs) return;
    const timer = window.setInterval(() => {
      if (!holdRef.current) next();
    }, autoMs);
    return () => window.clearInterval(timer);
  }, [autoMs, index, screen, next]);

  const focusId = useCallback((id: string) => {
    const i = itemsRef.current.findIndex((it) => it.id === id);
    if (i >= 0) setIndex(i);
  }, []);
  const select = useCallback(() => {
    const list = itemsRef.current;
    noteChoice(false);
    if (list.length) list[indexRef.current % list.length]?.onSelect();
  }, []);

  const stopDwell = useCallback(() => {
    if (dwellTimer.current !== null) window.clearTimeout(dwellTimer.current);
    if (dwellRaf.current !== null) cancelAnimationFrame(dwellRaf.current);
    dwellTimer.current = null;
    dwellRaf.current = null;
    hoverId.current = null;
    setDwell(0);
  }, []);

  const startDwell = useCallback(
    (id: string) => {
      if (!enabled || !movedSinceChoice()) return;
      chosen = null;
      stopDwell();
      hoverId.current = id;
      focusId(id);
      const started = performance.now();
      const tick = () => {
        const p = Math.min(1, (performance.now() - started) / dwellMs);
        setDwell(p);
        if (p < 1) dwellRaf.current = requestAnimationFrame(tick);
      };
      dwellRaf.current = requestAnimationFrame(tick);
      dwellTimer.current = window.setTimeout(() => {
        const item = itemsRef.current.find((it) => it.id === id);
        stopDwell();
        noteChoice(true);
        report?.('dwell', 'SELECT');
        item?.onSelect();
      }, dwellMs);
    },
    [dwellMs, enabled, focusId, stopDwell, report],
  );

  useEffect(() => stopDwell, [stopDwell]);
  useEffect(() => {
    if (!enabled) stopDwell();
  }, [enabled, stopDwell]);

  // A hands-free or keyboard user cannot scroll, so the lit item has to come into view.
  const focused = items[safeIndex]?.id ?? null;
  useEffect(() => {
    const lit = [...document.querySelectorAll<HTMLElement>('[data-switch-id]')].find((el) => el.dataset.switchId === focused);
    lit?.scrollIntoView?.({ block: 'nearest' });
  }, [focused]);

  // An event already there when a screen opens was meant for the previous one.
  const handled = useRef(event);
  useEffect(() => {
    if (!event || handled.current === event) return;
    handled.current = event;
    if (event.source === 'keyboard' || event.source === 'dwell') return;
    if (blocked && event.source !== 'caregiver') return;
    if (event.action === 'NEXT_ITEM') next();
    else if (event.action === 'SELECT') select();
    else if (event.action === 'BACK') onBack?.();
  }, [event]);

  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      switch (e.key) {
        case 'Tab':
          e.preventDefault();
          if (e.shiftKey) prev();
          else next();
          report?.('keyboard', 'NEXT_ITEM');
          break;
        case 'ArrowRight':
        case 'ArrowDown':
          e.preventDefault();
          next();
          report?.('keyboard', 'NEXT_ITEM');
          break;
        case 'ArrowLeft':
        case 'ArrowUp':
          e.preventDefault();
          prev();
          break;
        case 'Enter':
        case ' ':
          // Avoid double activation when a native button already has DOM focus.
          if (target && target.tagName === 'BUTTON' && e.key === 'Enter' && !target.dataset.switchId) return;
          e.preventDefault();
          report?.('keyboard', 'SELECT');
          select();
          break;
        case 'Escape':
          if (onBack) report?.('keyboard', 'BACK');
          onBack?.();
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, next, prev, select, onBack, report]);

  const itemProps = useCallback(
    (id: string): ItemProps => ({
      'data-switch-id': id,
      // Not pointerenter: that also fires when content appears under a resting cursor.
      onPointerMove: (e) => {
        if (e.pointerType !== 'touch' && hoverId.current !== id) startDwell(id);
      },
      onPointerLeave: () => {
        if (hoverId.current === id) stopDwell();
      },
      onClick: (e) => {
        stopDwell();
        pointerAt = { x: e.clientX, y: e.clientY };
        // A click landing right after a dwell choice must not press twice.
        if (!enabled || (chosen?.dwell && performance.now() - chosen.at < 1000 && !movedSinceChoice())) return;
        noteChoice(false);
        itemsRef.current.find((it) => it.id === id)?.onSelect();
      },
    }),
    [enabled, startDwell, stopDwell],
  );

  const focusedId = items[safeIndex]?.id ?? null;
  const isFocused = (id: string) => enabled && focusedId === id;
  const dwellFor = (id: string) => (hoverId.current === id ? dwell : 0);

  return { index: safeIndex, focusedId, next, prev, select, focusId, isFocused, dwellFor, itemProps, stopDwell };
}
