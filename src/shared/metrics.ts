/**
 * Normalises a decoded SmartSpectra Metrics message into a SignalFrame.
 * Structural typing keeps this module free of SDK imports so it is unit-testable
 * without loading the native runtime.
 */
import type { DetectionPoint, SignalFrame, TracePoint } from '../engine/types';

type Num = number | { toNumber(): number } | null | undefined;

interface MeasurementLike {
  value?: number | null;
  stable?: boolean | null;
  timestamp?: Num;
}
interface ConfidenceMeasurementLike extends MeasurementLike {
  confidence?: number | null;
}
interface DetectionLike {
  detected?: boolean | null;
  stable?: boolean | null;
  timestamp?: Num;
}
interface PointLike {
  x?: number | null;
  y?: number | null;
}
interface LandmarksLike {
  value?: PointLike[] | null;
  stable?: boolean | null;
  timestamp?: Num;
}

export interface MetricsLike {
  breathing?: {
    rate?: ConfidenceMeasurementLike[] | null;
    upperTrace?: MeasurementLike[] | null;
    lowerTrace?: MeasurementLike[] | null;
  } | null;
  face?: {
    blinking?: DetectionLike[] | null;
    talking?: DetectionLike[] | null;
    landmarks?: LandmarksLike[] | null;
  } | null;
}

const ms = (ts: Num): number => {
  const us = typeof ts === 'number' ? ts : ts && typeof ts === 'object' ? ts.toNumber() : 0;
  return us / 1000;
};

function trace(points: MeasurementLike[] | null | undefined): TracePoint[] {
  const out: TracePoint[] = [];
  for (const p of points ?? []) {
    if (typeof p.value !== 'number' || !Number.isFinite(p.value)) continue;
    out.push({ t: ms(p.timestamp), value: p.value, stable: p.stable === true });
  }
  return out;
}

function detections(points: DetectionLike[] | null | undefined): DetectionPoint[] {
  const out: DetectionPoint[] = [];
  for (const p of points ?? []) {
    out.push({ t: ms(p.timestamp), detected: p.detected === true, stable: p.stable === true });
  }
  return out;
}

// MediaPipe face-mesh indices per eye: corner, upper lid x2, corner, lower lid x2.
const EYE_POINTS = [
  [33, 160, 158, 133, 153, 144],
  [362, 385, 387, 263, 373, 380],
] as const;

const gap = (a: PointLike, b: PointLike): number => Math.hypot((a.x ?? 0) - (b.x ?? 0), (a.y ?? 0) - (b.y ?? 0));

/** Mean lid gap over eye width for both eyes. The face points themselves go no further. */
function openness(sets: LandmarksLike[] | null | undefined): TracePoint[] {
  const out: TracePoint[] = [];
  for (const set of sets ?? []) {
    const pts = set.value ?? [];
    if (pts.length < 468) continue;
    let sum = 0;
    for (const [outer, top1, top2, inner, bottom2, bottom1] of EYE_POINTS) {
      sum += (gap(pts[top1]!, pts[bottom1]!) + gap(pts[top2]!, pts[bottom2]!)) / (2 * gap(pts[outer]!, pts[inner]!));
    }
    if (Number.isFinite(sum)) out.push({ t: ms(set.timestamp), value: sum / 2, stable: set.stable === true });
  }
  return out;
}

/**
 * Converts one decoded metrics packet. The chest (upper) trace is preferred;
 * the abdominal (lower) trace is used only when the chest trace is empty.
 */
export function toSignalFrame(metrics: MetricsLike, receivedAt: number): SignalFrame {
  const breathing = metrics.breathing ?? {};
  const chest = trace(breathing.upperTrace);
  const breathTrace = chest.length > 0 ? chest : trace(breathing.lowerTrace);

  let breathConfidence: number | undefined;
  for (const r of breathing.rate ?? []) {
    if (typeof r.confidence === 'number' && Number.isFinite(r.confidence)) {
      breathConfidence = r.confidence;
    }
  }

  const frame: SignalFrame = {
    receivedAt,
    breathTrace,
    blink: detections(metrics.face?.blinking),
    talking: detections(metrics.face?.talking),
  };
  const eyes = openness(metrics.face?.landmarks);
  if (eyes.length > 0) frame.eyes = eyes;
  if (breathConfidence !== undefined) frame.breathConfidence = breathConfidence;
  return frame;
}
