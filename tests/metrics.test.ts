import { describe, expect, it } from 'vitest';
import { toSignalFrame } from '../src/shared/metrics';

describe('toSignalFrame', () => {
  it('normalises breathing, blink and talking samples and converts microseconds to ms', () => {
    const f = toSignalFrame(
      {
        breathing: {
          rate: [{ value: 14, confidence: 72, stable: true, timestamp: 2_000_000 }],
          upperTrace: [
            { value: 1.5, stable: true, timestamp: { toNumber: () => 1_000_000 } },
            { value: 1.7, stable: false, timestamp: 1_033_000 },
          ],
        },
        face: {
          blinking: [{ detected: true, stable: true, timestamp: 1_033_000 }],
          talking: [{ detected: false, stable: true, timestamp: 1_033_000 }],
        },
      },
      5000,
    );
    expect(f.receivedAt).toBe(5000);
    expect(f.breathConfidence).toBe(72);
    expect(f.breathTrace).toEqual([
      { t: 1000, value: 1.5, stable: true },
      { t: 1033, value: 1.7, stable: false },
    ]);
    expect(f.blink).toEqual([{ t: 1033, detected: true, stable: true }]);
    expect(f.talking).toEqual([{ t: 1033, detected: false, stable: true }]);
  });

  it('reduces face landmarks to one openness number per sample', () => {
    const points = Array.from({ length: 478 }, () => ({ x: 0, y: 0 }));
    // Both eyes 30 wide with a lid gap of 9.
    for (const [outer, top1, top2, inner, bottom2, bottom1] of [
      [33, 160, 158, 133, 153, 144],
      [362, 385, 387, 263, 373, 380],
    ] as const) {
      points[outer] = { x: 0, y: 0 };
      points[inner] = { x: 30, y: 0 };
      points[top1] = points[top2] = { x: 15, y: 0 };
      points[bottom1] = points[bottom2] = { x: 15, y: 9 };
    }
    const f = toSignalFrame({ face: { landmarks: [{ value: points, stable: true, timestamp: 1_000_000 }] } }, 1);
    expect(f.eyes).toEqual([{ t: 1000, value: 0.3, stable: true }]);
    expect(toSignalFrame({ face: { landmarks: [{ value: [], timestamp: 0 }] } }, 2).eyes).toBeUndefined();
  });

  it('falls back to the abdominal trace and handles empty packets', () => {
    const f = toSignalFrame({ breathing: { upperTrace: [], lowerTrace: [{ value: 3, stable: true, timestamp: 0 }] } }, 1);
    expect(f.breathTrace).toHaveLength(1);
    expect(f.breathConfidence).toBeUndefined();
    const empty = toSignalFrame({}, 2);
    expect(empty.breathTrace).toEqual([]);
    expect(empty.blink).toEqual([]);
  });
});
