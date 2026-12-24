import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { BreathInstrument, idleBreath, type InstrumentSignals } from './BreathInstrument';
import { PHRASES, READING, WORKSPACES, type WorkspaceId } from './content';
import {
  playChime,
  playSoundscape,
  playTick,
  setSpeechMuted,
  speak,
  speechMuted,
  speechSupported,
  stopChime,
  type Soundscape,
  type SoundscapeId,
} from './audio';

const DWELL_MS = 1600;
const EXHALE_MS = 1600;
const BLINK_MS = 620;
const TALK_HOLD_MS = 800;
const COOLDOWN_MS = 1200;

type View = 'home' | WorkspaceId;
type Readiness = 'ready' | 'talking' | 'low_signal' | 'paused';
type GestureKind = 'next' | 'select' | 'back';

interface Item {
  id: string;
  label: string;
}

export function Simulator() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>('home');
  const [focus, setFocus] = useState(0);
  const [log, setLog] = useState<string[]>(['Simulator ready. Hold Space to breathe out. Press Enter to blink-select.']);
  const [talking, setTalking] = useState(false);
  const [talkHoldUntil, setTalkHoldUntil] = useState(0);
  const [lowLight, setLowLight] = useState(false);
  const [paused, setPaused] = useState(false);
  const [caregiverOpen, setCaregiverOpen] = useState(false);
  const [exhale, setExhale] = useState(0);
  const [blink, setBlink] = useState(0);
  const [breath, setBreath] = useState(0.5);
  const [selectPulse, setSelectPulse] = useState(0);
  const [nextPulse, setNextPulse] = useState(0);
  const [now, setNow] = useState(() => performance.now());
  const [revealTick, setRevealTick] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [page, setPage] = useState(0);
  const [fontPx, setFontPx] = useState(28);
  const [highContrast, setHighContrast] = useState(false);
  const [spoken, setSpoken] = useState<string | null>(null);
  const [speechNote, setSpeechNote] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [playing, setPlaying] = useState<SoundscapeId | null>(null);
  const [volume, setVolume] = useState(0.28);
  const [help, setHelp] = useState(false);
  const [chimeOn, setChimeOn] = useState(true);

  const sound = useRef<Soundscape | null>(null);
  const holdingExhale = useRef(false);
  const exhaleFired = useRef(false);
  const blinkBusy = useRef(false);
  const cooldownUntil = useRef(0);
  const dwellTimer = useRef<number | null>(null);
  const dwellRaf = useRef<number | null>(null);
  const dwellLockUntil = useRef(0);
  const [dwell, setDwell] = useState<{ id: string; p: number } | null>(null);

  const push = useCallback((line: string) => setLog((l) => [line, ...l].slice(0, 7)), []);

  const talkingSuppressed = talking || now < talkHoldUntil;
  const readiness: Readiness = paused ? 'paused' : talkingSuppressed ? 'talking' : lowLight ? 'low_signal' : 'ready';
  const gesturesOpen = readiness === 'ready';
  const switchOpen = !paused;
  const confidence = lowLight ? 28 : talkingSuppressed ? 61 : 84;

  const items: Item[] = useMemo(() => {
    if (view === 'home') return WORKSPACES.map((w) => ({ id: w.id, label: w.name }));
    if (view === 'reading') {
      return [
        { id: 'prev', label: 'Previous page' },
        { id: 'next', label: 'Next page' },
        { id: 'smaller', label: 'Smaller text' },
        { id: 'larger', label: 'Larger text' },
        { id: 'contrast', label: highContrast ? 'Soft contrast' : 'High contrast' },
        { id: 'back', label: 'Back to workspaces' },
      ];
    }
    if (view === 'phrases') {
      return [...PHRASES.map((p) => ({ id: p.id, label: p.text })), { id: 'mute', label: muted ? 'Unmute speech' : 'Mute speech' }, { id: 'back', label: 'Back to workspaces' }];
    }
    if (view === 'media') {
      return [
        { id: 'rain', label: 'Soft rain' },
        { id: 'ocean', label: 'Slow ocean' },
        { id: 'drone', label: 'Warm drone' },
        { id: 'stop', label: 'Stop' },
        { id: 'quieter', label: 'Quieter' },
        { id: 'louder', label: 'Louder' },
        { id: 'back', label: 'Back to workspaces' },
      ];
    }
    return help
      ? [{ id: 'ack', label: 'Caregiver: acknowledge alert' }]
      : [
          { id: 'alert', label: 'CALL FOR HELP' },
          { id: 'chime', label: chimeOn ? 'Chime on' : 'Chime off' },
          { id: 'back', label: 'Back to workspaces' },
        ];
  }, [view, highContrast, muted, help, chimeOn]);

  const focused = items[focus % items.length]!;

  // Bumped only by deliberate actions, so page load, dwell hover and auto scan never scroll the page.
  const reveal = useCallback(() => setRevealTick((n) => n + 1), []);
  useEffect(() => {
    if (revealTick) rootRef.current?.querySelector('.is-focus')?.scrollIntoView({ block: 'nearest' });
  }, [revealTick]);

  useEffect(() => {
    if (caregiverOpen) dialogRef.current?.showModal();
  }, [caregiverOpen]);

  // close() rather than just unmounting, so focus returns to the button that opened the panel.
  const closeCare = () => {
    dialogRef.current?.close();
    setCaregiverOpen(false);
  };

  const stopSound = useCallback(() => {
    sound.current?.stop();
    sound.current = null;
    setPlaying(null);
  }, []);

  useEffect(() => () => {
    sound.current?.stop();
    stopChime();
  }, []);

  useEffect(() => {
    if (playing && sound.current) {
      sound.current.stop();
      sound.current = playSoundscape(playing, volume);
    }
  }, [volume, playing]);

  const goHome = useCallback(() => {
    setView('home');
    setFocus(0);
  }, []);

  const activate = useCallback(
    (id: string, how: string) => {
      if (paused) {
        push(how + ' blocked · Caregiver pause is on. Resume from the caregiver panel.');
        return;
      }
      dwellLockUntil.current = performance.now() + 900;
      reveal();
      if (id === 'back') {
        goHome();
        push(how + ' → back to workspaces');
        return;
      }
      if (view === 'home') {
        setView(id as WorkspaceId);
        setFocus(0);
        push(how + ' → opened ' + WORKSPACES.find((w) => w.id === id)?.name);
        return;
      }
      if (view === 'reading') {
        if (id === 'next') setPage((p) => Math.min(READING.length - 1, p + 1));
        if (id === 'prev') setPage((p) => Math.max(0, p - 1));
        if (id === 'larger') setFontPx((f) => Math.min(48, f + 4));
        if (id === 'smaller') setFontPx((f) => Math.max(20, f - 4));
        if (id === 'contrast') setHighContrast((v) => !v);
        push(how + ' → ' + id);
        return;
      }
      if (view === 'phrases') {
        if (id === 'mute') {
          const next = !speechMuted();
          setSpeechMuted(next);
          setMuted(next);
          push(how + (next ? ' → speech muted' : ' → speech unmuted'));
          return;
        }
        const phrase = PHRASES.find((p) => p.id === id);
        if (!phrase) return;
        setSpoken(phrase.text);
        const ok = speak(phrase.text);
        setSpeechNote(
          ok
            ? null
            : muted || speechMuted()
              ? 'Speech is muted. The phrase is shown on screen.'
              : speechSupported()
                ? 'Speech could not start. The phrase is shown on screen.'
                : 'This browser has no speech synthesis. The phrase is shown on screen.',
        );
        push(how + ' → spoke “' + phrase.text + '”');
        return;
      }
      if (view === 'media') {
        if (id === 'rain' || id === 'ocean' || id === 'drone') {
          if (playing === id) {
            stopSound();
            push(how + ' → stopped ' + id);
          } else {
            sound.current?.stop();
            sound.current = playSoundscape(id, volume);
            setPlaying(id);
            push(how + ' → playing ' + id);
          }
          return;
        }
        if (id === 'stop') {
          stopSound();
          push(how + ' → stopped media');
        }
        if (id === 'quieter') setVolume((v) => Math.max(0.06, +(v - 0.08).toFixed(2)));
        if (id === 'louder') setVolume((v) => Math.min(0.7, +(v + 0.08).toFixed(2)));
        return;
      }
      if (id === 'chime') {
        setChimeOn((v) => !v);
        push(how + ' → toggled chime');
        return;
      }
      if (id === 'alert') {
        setHelp(true);
        setFocus(0);
        if (chimeOn) playChime();
        push(how + ' → help alert raised');
        return;
      }
      if (id === 'ack') {
        setHelp(false);
        stopChime();
        goHome();
        push(how + ' → caregiver acknowledged the alert');
      }
    },
    [view, goHome, push, muted, playing, stopSound, volume, chimeOn, paused, reveal],
  );

  const fireNext = useCallback(
    (how: string) => {
      const next = (focus + 1) % items.length;
      setFocus(next);
      reveal();
      setNextPulse(1);
      playTick('next');
      push(how + ' → NEXT_ITEM · ' + items[next]!.label);
    },
    [items, focus, push, reveal],
  );

  const fireSelect = useCallback(
    (how: string) => {
      setSelectPulse(1);
      playTick('select');
      activate(focused.id, how);
    },
    [activate, focused.id],
  );

  const blockedReason = (kind: GestureKind = 'next'): string | null => {
    if (help) return 'Help alert: only a caregiver can end it, by clicking the button.';
    if (paused) return 'Caregiver pause is on. Keyboard, dwell, click, breath and blink wait.';
    if (talkingSuppressed) return 'Waiting while you talk, and for 800 ms after.';
    if (lowLight && kind === 'next') return 'Weak breathing signal (below 45/100). Blinks still work.';
    if (performance.now() < cooldownUntil.current) return 'Cooldown after the last switch action.';
    return null;
  };

  const tryGesture = (kind: GestureKind, how: string) => {
    const reason = blockedReason(kind);
    if (reason) {
      playTick('gate');
      push(how + ' blocked · ' + reason);
      return;
    }
    cooldownUntil.current = performance.now() + COOLDOWN_MS;
    if (kind === 'next') fireNext(how);
    else if (kind === 'select') fireSelect(how);
    else activate('back', how);
  };

  const live = useRef({ tryGesture, fireSelect, activate, push, items, focus, view, paused, switchOpen, help, caregiverOpen });
  live.current = { tryGesture, fireSelect, activate, push, items, focus, view, paused, switchOpen, help, caregiverOpen };

  // As in the app: when breathing cannot be read for 5 s, the highlight moves by itself every 3 s.
  useEffect(() => {
    if (!lowLight || paused || help) return;
    let timer = window.setTimeout(function step() {
      if (!blinkBusy.current) {
        const { items, focus } = live.current;
        const next = (focus + 1) % items.length;
        setFocus(next);
        live.current.push('Auto scan → ' + items[next]!.label);
      }
      timer = window.setTimeout(step, 3000);
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [lowLight, paused, help, view]);

  const runBack = () => {
    if (blinkBusy.current) return;
    blinkBusy.current = true;
    setBlink(1);
    window.setTimeout(() => {
      setBlink(0);
      blinkBusy.current = false;
      live.current.tryGesture('back', 'Simulated 2 s eye closure');
    }, 2000);
  };

  const startExhale = () => {
    if (holdingExhale.current) return;
    holdingExhale.current = true;
    exhaleFired.current = false;
  };
  const endExhale = () => {
    holdingExhale.current = false;
  };

  const runBlink = (how: string) => {
    if (blinkBusy.current) return;
    blinkBusy.current = true;
    const t0 = performance.now();
    const tick = () => {
      const p = Math.min(1, (performance.now() - t0) / BLINK_MS);
      setBlink(p);
      if (p < 1) requestAnimationFrame(tick);
      else {
        live.current.tryGesture('select', how);
        window.setTimeout(() => {
          setBlink(0);
          blinkBusy.current = false;
        }, 180);
      }
    };
    requestAnimationFrame(tick);
  };

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (t: number) => {
      const dt = t - last;
      last = t;
      setNow(t);
      setBreath(idleBreath(t));
      setExhale((v) => {
        if (holdingExhale.current) {
          const next = Math.min(1.08, v + dt / EXHALE_MS);
          if (next >= 1 && !exhaleFired.current) {
            exhaleFired.current = true;
            live.current.tryGesture('next', 'Simulated slow exhale');
          }
          return next;
        }
        return Math.max(0, v - dt / 420);
      });
      setSelectPulse((p) => Math.max(0, p - dt / 700));
      setNextPulse((p) => Math.max(0, p - dt / 700));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const root = rootRef.current;
      if (!root) return;
      const active = document.activeElement;
      const inside = active === root || root.contains(active);
      const rect = root.getBoundingClientRect();
      const visible = rect.bottom > 80 && rect.top < window.innerHeight - 80;
      const typing = active instanceof HTMLElement && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable);
      // The caregiver panel and the rest of the page keep their own keys.
      const outsideControl = !inside && active instanceof HTMLElement && !!active.closest('a, button');
      if (typing || outsideControl || live.current.caregiverOpen) return;
      if (!inside && !visible && e.key !== 'Escape') return;
      const isSpace = e.key === ' ' || e.code === 'Space';
      const moveBy = (step: number, how: string) => {
        const { items, focus } = live.current;
        const next = (focus + step + items.length) % items.length;
        setFocus(next);
        reveal();
        live.current.push(how + (step > 0 ? ' → next item · ' : ' → previous item · ') + items[next]!.label);
      };
      const button = inside && active instanceof HTMLButtonElement && active.tabIndex !== -1 ? active : null;
      if (button && (isSpace || e.key === 'Enter')) {
        // Every other button keeps its native activation; this one has no click action to run.
        if (!button.hasAttribute('data-exhale')) return;
        e.preventDefault();
        if (!e.repeat) startExhale();
      } else if (isSpace) {
        e.preventDefault();
        if (!e.repeat) startExhale();
      } else if (e.key === 'Enter') {
        if (!inside && !visible) return;
        e.preventDefault();
        if (!e.repeat) runBlink('Simulated held blink');
      } else if (e.key === 'Tab' || e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        const tab = e.key === 'Tab';
        // Tab is only borrowed while the simulator itself has focus, and never past either end of the list.
        if (tab ? active !== root : !inside) return;
        const name = tab ? 'Tab' : 'Arrow';
        if (!live.current.switchOpen) {
          if (!tab) e.preventDefault();
          live.current.push(name + ' blocked · Caregiver pause is on.');
          return;
        }
        const step = e.shiftKey ? -1 : 1;
        const { items, focus } = live.current;
        const next = (focus % items.length) + step;
        if (tab && (next < 0 || next >= items.length)) return;
        e.preventDefault();
        moveBy(step, name);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        if (!inside) return;
        e.preventDefault();
        if (!live.current.switchOpen) {
          live.current.push('Arrow blocked · Caregiver pause is on.');
          return;
        }
        moveBy(-1, 'Arrow');
      } else if (e.key === 'Escape') {
        if (live.current.help) {
          live.current.push('Esc blocked · Help alert is on. A caregiver must acknowledge it.');
        } else if (live.current.view !== 'home') {
          live.current.activate('back', 'Esc');
        } else if (inside) {
          (active as HTMLElement).blur();
          live.current.push('Esc → left the simulator');
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.code === 'Space' || e.key === 'Enter') endExhale();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  const stopDwell = () => {
    if (dwellTimer.current !== null) clearTimeout(dwellTimer.current);
    if (dwellRaf.current !== null) cancelAnimationFrame(dwellRaf.current);
    dwellTimer.current = null;
    setDwell(null);
  };
  useEffect(() => stopDwell, []);

  const startDwell = (id: string) => {
    // A resting pointer must not end a help alert.
    if (!switchOpen || id === 'ack') return;
    if (performance.now() < dwellLockUntil.current) return;
    stopDwell();
    setFocus(Math.max(0, items.findIndex((it) => it.id === id)));
    const t0 = performance.now();
    const tick = () => {
      const p = Math.min(1, (performance.now() - t0) / DWELL_MS);
      setDwell({ id, p });
      if (p < 1) dwellRaf.current = requestAnimationFrame(tick);
    };
    dwellRaf.current = requestAnimationFrame(tick);
    dwellTimer.current = window.setTimeout(() => {
      stopDwell();
      activate(id, 'Dwell');
    }, DWELL_MS);
  };

  const tileProps = (id: string) => ({
    onPointerEnter: (e: ReactPointerEvent) => e.pointerType !== 'touch' && startDwell(id),
    onPointerLeave: stopDwell,
    onClick: () => {
      stopDwell();
      activate(id, 'Click');
    },
  });

  const toggleTalking = () => {
    setTalking((on) => {
      if (on) {
        setTalkHoldUntil(performance.now() + TALK_HOLD_MS);
        push('Talking ended · 800 ms suppression hold');
        return false;
      }
      push('Simulate Talking · gestures suppressed');
      return true;
    });
  };

  const signals: InstrumentSignals = {
    breath,
    exhale: Math.min(1, exhale),
    blink,
    talking: talkingSuppressed,
    lowSignal: lowLight,
    paused,
    selectPulse,
    nextPulse,
    confidence,
  };

  const readinessLabel =
    readiness === 'ready'
      ? 'Ready'
      : readiness === 'talking'
        ? 'Waiting while you talk'
        : readiness === 'low_signal'
          ? 'Weak breathing signal'
          : 'Paused';

  return (
    <div className="simulator" ref={rootRef} tabIndex={0} role="application" aria-label="Hushkey browser simulator">
      <div className="sim-toolbar">
        <div>
          <p className="eyebrow">Playable switch</p>
          <p className="sim-keys">
            Hold <kbd>Space</kbd> to exhale · <kbd>Enter</kbd> to blink-select · dwell 1.6 s · <kbd>Esc</kbd> leaves the simulator · caregiver always reachable
          </p>
        </div>
        <div className={'readiness readiness-' + readiness} role="status">
          {readinessLabel}
        </div>
      </div>

      <div className="sim-grid">
        {/* A click must not leave focus on a button, or the next Space would press it instead of exhaling. */}
        <div className="sim-stage" onMouseDown={(e) => (e.target as HTMLElement).closest('button') && e.preventDefault()}>
          <BreathInstrument signals={signals} />
          <div className="sim-actions">
            <button
              type="button"
              className="btn btn-breath"
              data-exhale
              onPointerDown={(e) => {
                e.preventDefault();
                startExhale();
              }}
              onPointerUp={endExhale}
              onPointerLeave={endExhale}
              onPointerCancel={endExhale}
            >
              Hold to exhale
            </button>
            <button type="button" className="btn btn-blink" onClick={() => runBlink('Simulated held blink')}>
              Blink to select
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setBlink(1);
                window.setTimeout(() => setBlink(0), 120);
                window.setTimeout(() => setBlink(1), 220);
                window.setTimeout(() => {
                  setBlink(0);
                  live.current.tryGesture('select', 'Simulated double blink');
                }, 380);
              }}
            >
              Double blink
            </button>
            <button type="button" className="btn" onClick={runBack}>
              Shut eyes 2 s (Back)
            </button>
            <button type="button" className="btn" onClick={() => rootRef.current?.focus()}>
              Focus simulator
            </button>
          </div>
          <div className="stress-row" role="group" aria-label="Signal-gate stress controls">
            <button type="button" className={'chip' + (talking ? ' is-on' : '')} aria-pressed={talking} onClick={toggleTalking}>
              Simulate Talking
            </button>
            <button
              type="button"
              className={'chip' + (lowLight ? ' is-on' : '')}
              aria-pressed={lowLight}
              onClick={() => {
                setLowLight((v) => {
                  push(!v ? 'Simulate Weak Breathing Signal · confidence 28/100' : 'Signal recovered · confidence 84/100');
                  return !v;
                });
              }}
            >
              Simulate Weak Breathing Signal
            </button>
            <button
              type="button"
              className="chip chip-care"
              onClick={() => {
                setPaused(true);
                setCaregiverOpen(true);
                push('Caregiver override · breath and blink paused');
              }}
            >
              Caregiver Pause / Override
            </button>
          </div>
          {!gesturesOpen && (
            <p className="gate-note" role="status">
              {blockedReason()}{' '}
              {paused
                ? 'Resume from the caregiver panel to continue.'
                : lowLight
                  ? 'The highlight moves by itself after a few seconds.'
                  : 'Tab, dwell, click and caregiver controls still work.'}
            </p>
          )}
        </div>

        <div className="sim-board">
          {help && (
            <p role="alert" className="help-banner">
              Help requested. Caregiver, please come. This alert stays until a caregiver clicks Acknowledge.
            </p>
          )}

          {view === 'home' && (
            <div className="tile-grid">
              {WORKSPACES.map((w, i) => (
                <button
                  key={w.id}
                  type="button"
                  tabIndex={-1}
                  aria-current={focused.id === w.id || undefined}
                  {...tileProps(w.id)}
                  className={'tile' + (focused.id === w.id ? ' is-focus' : '') + (w.id === 'help' ? ' tile-help' : '')}
                >
                  <span className="dwell-ring" style={{ ['--dwell' as string]: dwell?.id === w.id ? dwell.p : 0 }} />
                  <span className="mono">0{i + 1}</span>
                  <strong>{w.name}</strong>
                  <span>{w.blurb}</span>
                </button>
              ))}
            </div>
          )}

          {view === 'reading' && (
            <article className={'reading' + (highContrast ? ' is-contrast' : '')}>
              <p className="mono">
                Page {page + 1} of {READING.length}
              </p>
              <h3>{READING[page]!.title}</h3>
              <div style={{ fontSize: fontPx, lineHeight: 1.45 }}>
                {READING[page]!.paragraphs.map((p) => (
                  <p key={p}>{p}</p>
                ))}
              </div>
            </article>
          )}

          {view === 'phrases' && (
            <div className="phrases">
              <p className="said" aria-live="polite">
                {spoken ? (
                  <>
                    <span>Said:</span> {spoken}
                  </>
                ) : (
                  'Select a phrase to hear it.'
                )}
              </p>
              {speechNote && <p className="gate-note">{speechNote}</p>}
              <div className="phrase-grid">
                {PHRASES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    tabIndex={-1}
                    aria-current={focused.id === p.id || undefined}
                    {...tileProps(p.id)}
                    className={'tile' + (focused.id === p.id ? ' is-focus' : '')}
                  >
                    <span className="dwell-ring" style={{ ['--dwell' as string]: dwell?.id === p.id ? dwell.p : 0 }} />
                    <strong>{p.text}</strong>
                    <span>{p.hint}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {view === 'media' && (
            <div className="media">
              <p className="said" aria-live="polite">
                {playing ? 'Playing: ' + playing : 'Nothing playing'} · Volume {Math.round(volume * 100)}%
              </p>
              <p className="muted">Soundscapes are generated on this device with the Web Audio API.</p>
            </div>
          )}

          {view === 'help' && !help && (
            <p className="muted">Selecting CALL FOR HELP raises a local banner. It does not call emergency services.</p>
          )}

          {view !== 'home' && (
            <div className="control-row">
              {(view === 'phrases' ? items.filter((it) => it.id === 'mute' || it.id === 'back') : items).map((it) => (
                <button
                  key={it.id}
                  type="button"
                  tabIndex={-1}
                  aria-current={focused.id === it.id || undefined}
                  {...tileProps(it.id)}
                  className={
                    'ctrl' +
                    (focused.id === it.id ? ' is-focus' : '') +
                    (it.id === 'alert' ? ' ctrl-alert' : '') +
                    (it.id === 'ack' ? ' ctrl-ack' : '')
                  }
                >
                  <span className="dwell-ring" style={{ ['--dwell' as string]: dwell?.id === it.id ? dwell.p : 0 }} />
                  {it.label}
                </button>
              ))}
            </div>
          )}

          <ol className="event-log" aria-live="polite" aria-label="Simulator event log">
            {log.map((line, i) => (
              <li key={line + i} className={i === 0 ? 'is-latest' : ''}>
                {line}
              </li>
            ))}
          </ol>
        </div>
      </div>

      {caregiverOpen && (
        <dialog ref={dialogRef} className="care-panel" aria-labelledby="care-title" onClose={() => setCaregiverOpen(false)}>
          <h3 id="care-title">Caregiver control</h3>
          <p>Keyboard, dwell, click, breath and blink are paused. This panel still works while paused.</p>
          <div className="care-actions">
            <button
              type="button"
              className="btn btn-breath"
              onClick={() => {
                setPaused(false);
                closeCare();
                push('Caregiver resumed hands-free control');
              }}
            >
              Resume hands-free control
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                closeCare();
                if (help) {
                  push('Caregiver kept pause · the help alert is still on');
                  return;
                }
                goHome();
                push('Caregiver kept pause and returned to workspaces');
              }}
            >
              Go to workspaces (keep paused)
            </button>
            {help && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setHelp(false);
                  stopChime();
                  push('Caregiver acknowledged the help alert');
                }}
              >
                Acknowledge help alert
              </button>
            )}
            <button
              type="button"
              className="btn"
              onClick={closeCare}
            >
              Close panel
            </button>
          </div>
        </dialog>
      )}
    </div>
  );
}
