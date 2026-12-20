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

  it('falls back to the abdominal trace and handles empty packets', () => {
    const f = toSignalFrame({ breathing: { upperTrace: [], lowerTrace: [{ value: 3, stable: true, timestamp: 0 }] } }, 1);
    expect(f.breathTrace).toHaveLength(1);
    expect(f.breathConfidence).toBeUndefined();
    const empty = toSignalFrame({}, 2);
    expect(empty.breathTrace).toEqual([]);
    expect(empty.blink).toEqual([]);
  });
});
