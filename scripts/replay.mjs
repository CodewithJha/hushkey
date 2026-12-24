// npm run replay -- <recording.jsonl>: runs a recorded session through the real engine.
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const file = process.argv[2];
if (!file) {
  console.error('Usage: npm run replay -- <recording.jsonl>');
  process.exit(1);
}
const out = await build({ entryPoints: [fileURLToPath(new URL('../src/engine/replay.ts', import.meta.url))], bundle: true, format: 'esm', write: false });
const { parseRecording, replay } = await import('data:text/javascript,' + encodeURIComponent(out.outputFiles[0].text));

const inputs = parseRecording(await readFile(file, 'utf8'));
const r = replay(inputs);
const pct = (v) => Math.round(v * 100) + '%';
const list = (items) => (items.length ? items.join(', ') : 'none');

console.log(`${r.seconds.toFixed(1)} s, ${r.frames} frames`);
console.log(`breath usable ${pct(r.breathUsable)}, blink usable ${pct(r.blinkUsable)}, median breath confidence ${r.medianConfidence ?? 'n/a'}`);
console.log('gate: ' + list(Object.entries(r.reasons).map(([reason, v]) => reason + ' ' + pct(v))));
console.log('calibration: ' + list(r.calibrations));
console.log('eye closures (ms): ' + list(r.closuresMs));
console.log('held back: ' + list(r.suppressed));
console.log(`actions: ${r.events.length}`);
for (const e of r.events) console.log(`  ${((e.at - inputs[0].t) / 1000).toFixed(1).padStart(7)} s  ${e.action} via ${e.source}`);
