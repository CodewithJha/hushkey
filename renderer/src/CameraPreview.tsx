import { useEffect, useRef } from 'react';

interface Props {
  stream: MediaStream | null;
  visible: boolean;
}

/**
 * Optional live camera alignment preview. The stream stays in this window:
 * nothing is recorded, saved or sent. Shown only when the user turns it on.
 */
export function CameraPreview({ stream, visible }: Props) {
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    el.srcObject = visible ? stream : null;
    if (visible && stream) void el.play().catch(() => undefined);
    return () => {
      el.srcObject = null;
    };
  }, [stream, visible]);

  if (!visible) return null;

  return (
    <figure className="camera-preview">
      <video ref={video} className="camera-preview-video" muted playsInline autoPlay aria-label="Local camera alignment preview" />
      <figcaption>
        <strong>Alignment preview</strong>
        <span>Local only. Never recorded or saved.</span>
      </figcaption>
    </figure>
  );
}
