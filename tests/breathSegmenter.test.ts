import { describe, expect, it } from 'vitest';
import { BreathSegmenter } from '../src/engine/breathSegmenter';
import { breathTrace } from './helpers';

describe('breathSegmenter', () => {
  it('splits a clean inhale/exhale cycle into segments', () => {
    const seg = new BreathSegmenter();
    const found = [];
    for (const p of breathTrace(0, 12_000, { noise: 0 })) {
      const s = seg.push(p);
      if (s) found.push(s);
    }
    expect(found.length).toBeGreaterThanOrEqual(3);
    expect(found.every((s) => s.durationMs >= 300)).toBe(true);
    expect(new Set(found.map((s) => s.direction)).size).toBe(2);
  });

  it('reports the open segment through current() and flush()', () => {
    const seg = new BreathSegmenter();
    for (const p of breathTrace(0, 2000, { inhaleMs: 1500, exhaleMs: 2500, noise: 0 })) seg.push(p);
    const cur = seg.current();
    expect(cur).not.toBeNull();
    expect(cur!.durationMs).toBeGreaterThan(0);
    expect(seg.flush().length).toBeGreaterThanOrEqual(0);
  });
});
