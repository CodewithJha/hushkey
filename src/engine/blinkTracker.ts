/**
 * Turns SmartSpectra blink detection samples (detected true/false over time)
 * into completed blinks with a measured duration.
 */
import type { DetectionPoint } from './types';

export interface BlinkEvent {
  startT: number;
  endT: number;
  durationMs: number;
}

export class BlinkTracker {
  private closedAt: number | null = null;
  private lastT = Number.NEGATIVE_INFINITY;

  /** Feed one detection sample. Returns a blink when the eyes reopen. */
  push(p: DetectionPoint): BlinkEvent | null {
    if (p.t < this.lastT) return null;
    this.lastT = p.t;
    if (p.detected && this.closedAt === null) {
      this.closedAt = p.t;
      return null;
    }
    if (!p.detected && this.closedAt !== null) {
      const ev = { startT: this.closedAt, endT: p.t, durationMs: p.t - this.closedAt };
      this.closedAt = null;
      return ev;
    }
    return null;
  }

  /** When the eyes are currently closed, how long they have been closed (ms). */
  heldFor(now: number): number | null {
    return this.closedAt === null ? null : Math.max(0, now - this.closedAt);
  }

  get closed(): boolean {
    return this.closedAt !== null;
  }

  /** Drop an in-progress closure (e.g. after talking or signal loss). */
  reset(): void {
    this.closedAt = null;
  }
}
