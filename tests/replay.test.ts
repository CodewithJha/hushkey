import { describe, expect, it } from 'vitest';
import { HushkeyController, type EngineInput } from '../src/engine/controller';
import { parseRecording, replay } from '../src/engine/replay';
import { PROFILE, STEP_MS } from './helpers';

/** Eyes open, shut for 1 s, open again, as face landmarks report them. */
function record(): { live: string[]; file: string } {
  let now = 1000;
  const lines: string[] = [];
  const c = new HushkeyController(() => now);
  c.onInput = (input: EngineInput) => lines.push(JSON.stringify(input));
  c.setProfile(PROFILE);
  c.setValidation(0);
  c.start();
  const live: string[] = [];
  for (let i = 0; i < 150; i++, now += STEP_MS) {
    const value = i >= 60 && i < 90 ? 0.08 : 0.3;
    const out = c.frame({ receivedAt: now, breathTrace: [], blink: [], talking: [], eyes: [{ t: now, value, stable: true }] });
    live.push(...out.events.map((e) => e.action + ' ' + e.source + ' ' + e.at));
  }
  c.stop();
  return { live, file: lines.join('\n') + '\n' };
}

describe('recording and replay', () => {
  it('replays the same actions the live session produced', () => {
    const { live, file } = record();
    const result = replay(parseRecording(file));
    expect(live).toHaveLength(1);
    expect(result.events.map((e) => e.action + ' ' + e.source + ' ' + e.at)).toEqual(live);
    expect(result.frames).toBe(150);
    expect(result.closuresMs).toEqual([1000]);
  });

  it('records numbers only, and only while a session runs', () => {
    const lines: EngineInput[] = [];
    const c = new HushkeyController(() => 1);
    c.onInput = (input) => lines.push(input);
    c.setValidation(3);
    c.frame({ receivedAt: 1, breathTrace: [], blink: [], talking: [] });
    expect(lines).toEqual([]);
  });
});
