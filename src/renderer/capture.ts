/**
 * Camera capture for SmartSpectra.
 *
 * Held blinks are timed from face landmarks, and the SDK (3.5.0) sends them for
 * 1280x960 frames but not for 1280x720, its default. It also sizes its buffer
 * from a frame's coded size, which Chromium leaves at the camera's native size
 * when it crops or scales. So Hushkey redraws every frame at exactly 1280x960.
 */
export const FRAME_WIDTH = 1280;
export const FRAME_HEIGHT = 960;

export const CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  video: { width: { ideal: FRAME_WIDTH }, height: { ideal: FRAME_HEIGHT }, frameRate: { ideal: 30 }, facingMode: 'user' },
};

// Chromium APIs that TypeScript's DOM library does not declare.
declare class MediaStreamTrackProcessor {
  constructor(init: { track: MediaStreamTrack });
  readonly readable: ReadableStream<VideoFrame>;
}
declare class MediaStreamTrackGenerator extends MediaStreamTrack {
  constructor(init: { kind: 'video' });
  readonly writable: WritableStream<VideoFrame>;
}

/** A 1280x960 centre crop of the camera. Stopping the camera's tracks ends it too. */
export function sizedForSdk(camera: MediaStream): MediaStream {
  const canvas = new OffscreenCanvas(FRAME_WIDTH, FRAME_HEIGHT);
  const ctx = canvas.getContext('2d')!;
  const sized = new MediaStreamTrackGenerator({ kind: 'video' });
  void new MediaStreamTrackProcessor({ track: camera.getVideoTracks()[0]! }).readable
    .pipeThrough(
      new TransformStream<VideoFrame, VideoFrame>({
        transform(frame, out) {
          const scale = Math.max(FRAME_WIDTH / frame.displayWidth, FRAME_HEIGHT / frame.displayHeight);
          const w = frame.displayWidth * scale;
          const h = frame.displayHeight * scale;
          ctx.drawImage(frame, (FRAME_WIDTH - w) / 2, (FRAME_HEIGHT - h) / 2, w, h);
          out.enqueue(new VideoFrame(canvas, { timestamp: frame.timestamp }));
          frame.close();
        },
      }),
    )
    .pipeTo(sized.writable)
    // The pipe rejects when either end is stopped, which is how it ends.
    .catch(() => {});
  return new MediaStream([sized]);
}

/** The SDK locks exposure, white balance and focus only on cameras it opens, so Hushkey does it for its own. */
export function lockCamera(camera: MediaStream): void {
  const track = camera.getVideoTracks()[0];
  const caps: Record<string, unknown> = { ...track?.getCapabilities?.() };
  const advanced = ['exposureMode', 'whiteBalanceMode', 'focusMode']
    .filter((mode) => (caps[mode] as string[] | undefined)?.includes('manual'))
    .map((mode) => ({ [mode]: 'manual' }));
  // Best effort: a camera that refuses stays in auto mode.
  if (advanced.length) void track!.applyConstraints({ advanced }).catch(() => {});
}
