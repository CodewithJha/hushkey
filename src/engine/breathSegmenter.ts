/**
 * Splits a breathing movement trace into monotonic segments (one inhale or one
 * exhale each) using a small moving average and an amplitude-relative
 * hysteresis, so noise around turning points does not split a breath.
 */
import type { ExhaleDirection, TracePoint } from './types';

export interface BreathSegment {
  /** 'rising' if the trace went up during the segment, 'falling' if down. */
  direction: ExhaleDirection;
  startT: number;
  endT: number;
  durationMs: number;
  /** Absolute change of the smoothed trace over the segment. */
  amplitude: number;
}

export interface SegmenterOptions {
  /** Moving-average window in samples. */
  smoothing: number;
  /** Reversal threshold as a fraction of the recent amplitude. */
  hysteresisRatio: number;
  /** Absolute minimum reversal threshold, for flat traces. */
  minHysteresis: number;
  /** Segments shorter than this are noise (ms). */
  minSegmentMs: number;
}

export const DEFAULT_SEGMENTER_OPTIONS: SegmenterOptions = {
  smoothing: 3,
  hysteresisRatio: 0.2,
  minHysteresis: 1e-6,
  minSegmentMs: 300,
};

export class BreathSegmenter {
  private readonly opts: SegmenterOptions;
  private window: number[] = [];
  private direction: ExhaleDirection | null = null;
  private segStartT = 0;
  private segStartV = 0;
  private extremeT = 0;
  private extremeV = 0;
  private recentAmplitude = 0;
  private initialised = false;

  constructor(options: Partial<SegmenterOptions> = {}) {
    this.opts = { ...DEFAULT_SEGMENTER_OPTIONS, ...options };
  }

  /** Current smoothed value, if any. */
  get smoothed(): number | undefined {
    return this.window.length > 0 ? this.window.reduce((a, b) => a + b, 0) / this.window.length : undefined;
  }

  push(p: TracePoint): BreathSegment | null {
    this.window.push(p.value);
    if (this.window.length > this.opts.smoothing) this.window.shift();
    const v = this.smoothed!;

    if (!this.initialised) {
      this.initialised = true;
      this.segStartT = p.t;
      this.segStartV = v;
      this.extremeT = p.t;
      this.extremeV = v;
      return null;
    }

    if (this.direction === null) {
      if (v > this.extremeV) {
        this.extremeV = v;
        this.extremeT = p.t;
      }
      const h = this.hysteresis();
      if (v - this.segStartV >= h && v >= this.extremeV) {
        this.direction = 'rising';
      } else if (this.segStartV - v >= h) {
        this.direction = 'falling';
        this.extremeV = v;
        this.extremeT = p.t;
      }
      return null;
    }

    if (this.direction === 'rising') {
      if (v >= this.extremeV) {
        this.extremeV = v;
        this.extremeT = p.t;
        return null;
      }
      if (this.extremeV - v >= this.hysteresis()) return this.reverse('falling', p.t, v);
      return null;
    }

    if (v <= this.extremeV) {
      this.extremeV = v;
      this.extremeT = p.t;
      return null;
    }
    if (v - this.extremeV >= this.hysteresis()) return this.reverse('rising', p.t, v);
    return null;
  }

  /**
   * Live view of the segment in progress, measured up to the latest extreme.
   * Used to fire a deliberate exhale as soon as it is long enough.
   */
  current(): BreathSegment | null {
    if (this.direction === null) return null;
    return this.make(this.direction, this.segStartT, this.extremeT, this.segStartV, this.extremeV);
  }

  /** Ends the open segment at the last extreme (used at the end of calibration). */
  flush(): BreathSegment[] {
    const c = this.current();
    return c && c.durationMs >= this.opts.minSegmentMs ? [c] : [];
  }

  private reverse(next: ExhaleDirection, t: number, v: number): BreathSegment | null {
    const seg = this.make(this.direction!, this.segStartT, this.extremeT, this.segStartV, this.extremeV);
    this.recentAmplitude = this.recentAmplitude === 0 ? seg.amplitude : this.recentAmplitude * 0.7 + seg.amplitude * 0.3;
    this.segStartT = this.extremeT;
    this.segStartV = this.extremeV;
    this.extremeT = t;
    this.extremeV = v;
    this.direction = next;
    return seg.durationMs >= this.opts.minSegmentMs ? seg : null;
  }

  private make(direction: ExhaleDirection, startT: number, endT: number, a: number, b: number): BreathSegment {
    return { direction, startT, endT, durationMs: Math.max(0, endT - startT), amplitude: Math.abs(b - a) };
  }

  private hysteresis(): number {
    return Math.max(this.opts.minHysteresis, this.recentAmplitude * this.opts.hysteresisRatio);
  }
}
