/**
 * Decides when the eyes are shut from eye openness, relative to the person's
 * own open eyes. The SDK's blinking flag is not documented to stay on while the
 * eyes are held shut, so it cannot be relied on to time a held blink.
 */
import type { DetectionPoint, SignalFrame, TracePoint } from './types';

const BASELINE_WINDOW_MS = 10_000;
// Two thresholds, so a lid flickering around one of them cannot split a hold.
const SHUT_BELOW = 0.7;
const OPEN_ABOVE = 0.8;

export class EyeClosure {
  private recent: TracePoint[] = [];
  private shut = false;

  /** Replaces the frame's blink samples once face landmarks have been seen. */
  apply(frame: SignalFrame): SignalFrame {
    if (!frame.eyes?.length) return this.recent.length ? { ...frame, blink: [] } : frame;
    return { ...frame, blink: frame.eyes.map((e) => this.detect(e)) };
  }

  private detect(e: TracePoint): DetectionPoint {
    if (e.stable) this.recent.push(e);
    while (this.recent[0] && e.t - this.recent[0].t > BASELINE_WINDOW_MS) this.recent.shift();
    // Upper quartile: stays at the open level until the eyes are shut for most of the window.
    const sorted = this.recent.map((p) => p.value).sort((a, b) => a - b);
    const open = sorted[Math.floor(sorted.length * 0.75)] ?? e.value;
    this.shut = e.value < open * (this.shut ? OPEN_ABOVE : SHUT_BELOW);
    return { t: e.t, detected: this.shut, stable: e.stable };
  }
}
