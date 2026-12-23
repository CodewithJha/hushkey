import { expect, test } from '@playwright/test';
import { build } from 'esbuild';
import path from 'node:path';

// The app's CSP rightly blocks the injected bundle.
test.use({ bypassCSP: true });

test('every camera size reaches the SDK as 1280x960 frames', async ({ page }) => {
  const bundle = await build({
    entryPoints: [path.resolve(__dirname, '../src/renderer/capture.ts')],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'capture',
  });
  await page.goto('/');
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });

  const sizes = await page.evaluate(async () => {
    const out: string[] = [];
    for (const [width, height] of [[640, 360], [1920, 1080]] as const) {
      const source = Object.assign(document.createElement('canvas'), { width, height });
      const ctx = source.getContext('2d')!;
      const paint = setInterval(() => ctx.fillRect(0, 0, width, height), 30);
      const camera = source.captureStream(30);
      const { capture, MediaStreamTrackProcessor } = window as unknown as {
        capture: typeof import('../src/renderer/capture');
        MediaStreamTrackProcessor: new (init: { track: MediaStreamTrack }) => { readable: ReadableStream<VideoFrame> };
      };
      const track = capture.sizedForSdk(camera).getVideoTracks()[0]!;
      const { value } = await new MediaStreamTrackProcessor({ track }).readable.getReader().read();
      out.push(`${value!.codedWidth}x${value!.codedHeight}`);
      value!.close();
      clearInterval(paint);
      camera.getTracks().forEach((t) => t.stop());
    }
    return out;
  });

  expect(sizes).toEqual(['1280x960', '1280x960']);
});
