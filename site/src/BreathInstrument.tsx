import { useEffect, useRef } from 'react';

export interface InstrumentSignals {
  /** 0..1 resting breath, inhale high. */
  breath: number;
  /** 0..1 deliberate exhale progress. */
  exhale: number;
  /** 0..1 held-blink progress. */
  blink: number;
  talking: boolean;
  lowSignal: boolean;
  paused: boolean;
  selectPulse: number;
  nextPulse: number;
  confidence: number;
}

const REST_PERIOD = 6.4;
const EXHALE_THRESHOLD = 1;

function restingBreath(t: number): number {
  const p = (t % REST_PERIOD) / REST_PERIOD;
  if (p < 0.38) return 0.5 - 0.5 * Math.cos((p / 0.38) * Math.PI);
  if (p < 0.48) return 1;
  return 0.5 + 0.5 * Math.cos(((p - 0.48) / 0.52) * Math.PI);
}

export function idleBreath(nowMs: number): number {
  return restingBreath(nowMs / 1000);
}

function drawWave(
  ctx: CanvasRenderingContext2D,
  w: number,
  y: number,
  amp: number,
  phase: number,
  color: string,
  width: number,
) {
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (let x = 0; x <= w; x += 2) {
    const n = x / w;
    const yy = y + Math.sin(n * Math.PI * 4 + phase) * amp * (0.55 + 0.45 * Math.sin(n * Math.PI));
    if (x === 0) ctx.moveTo(x, yy);
    else ctx.lineTo(x, yy);
  }
  ctx.stroke();
}

export function BreathInstrument({
  signals,
  label,
  idle = false,
}: {
  signals: InstrumentSignals;
  label?: string;
  idle?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fallbackRef = useRef<HTMLDivElement>(null);
  const signalsRef = useRef(signals);
  const idleRef = useRef(idle);
  signalsRef.current = signals;
  idleRef.current = idle;

  useEffect(() => {
    const canvas = canvasRef.current;
    const fallback = fallbackRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      if (fallback) fallback.hidden = false;
      canvas.hidden = true;
      return;
    }

    let raf = 0;
    let running = true;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const draw = (now: number) => {
      if (!running) return;
      const s = signalsRef.current;
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      const breath = reduced ? 0.55 : idleRef.current ? idleBreath(now) : s.breath;
      const gated = s.talking || s.lowSignal || s.paused;
      const ink = '#f3eadc';
      const mist = '#b7aa9a';
      const breathCol = gated ? '#8a7d6c' : '#8fb89a';
      const blinkCol = gated ? '#8a7d6c' : '#d4a45a';
      const alertCol = '#c45d4a';

      // Studio plate
      ctx.fillStyle = '#1a1612';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgb(243 234 220 / 0.08)';
      ctx.lineWidth = 1;
      for (let x = 24; x < w; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }

      // Breath well
      const cx = w * 0.28;
      const cy = h * 0.48;
      const baseR = Math.min(w, h) * 0.22;
      const swell = baseR * (0.78 + breath * 0.28 + s.exhale * 0.08);
      const grd = ctx.createRadialGradient(cx, cy, swell * 0.2, cx, cy, swell * 1.35);
      grd.addColorStop(0, gated ? 'rgb(138 125 108 / 0.18)' : 'rgb(143 184 154 / 0.28)');
      grd.addColorStop(1, 'rgb(26 22 18 / 0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(cx, cy, swell * 1.35, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx, cy, swell, 0, Math.PI * 2);
      ctx.strokeStyle = breathCol;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, swell * 0.62, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgb(243 234 220 / 0.18)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Optical blink ring
      const bx = w * 0.72;
      const by = h * 0.42;
      const br = Math.min(w, h) * 0.16;
      const close = s.blink;
      ctx.beginPath();
      ctx.ellipse(bx, by, br, br * (1 - close * 0.82), 0, 0, Math.PI * 2);
      ctx.strokeStyle = blinkCol;
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(bx, by, br * 0.42, br * 0.42 * (1 - close * 0.7), 0, 0, Math.PI * 2);
      ctx.fillStyle = close > 0.85 ? blinkCol : 'rgb(212 164 90 / 0.18)';
      ctx.fill();

      if (s.selectPulse > 0) {
        ctx.beginPath();
        ctx.arc(bx, by, br + s.selectPulse * 28, 0, Math.PI * 2);
        ctx.strokeStyle = `rgb(212 164 90 / ${0.7 * (1 - s.selectPulse)})`;
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      if (s.nextPulse > 0) {
        ctx.beginPath();
        ctx.arc(cx, cy, swell + s.nextPulse * 22, 0, Math.PI * 2);
        ctx.strokeStyle = `rgb(143 184 154 / ${0.65 * (1 - s.nextPulse)})`;
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // Cadence ribbon
      const ribbonY = h * 0.82;
      const ribbonX = 28;
      const ribbonW = w - 56;
      ctx.fillStyle = 'rgb(243 234 220 / 0.08)';
      ctx.fillRect(ribbonX, ribbonY, ribbonW, 10);
      const fill = Math.min(1, s.exhale / EXHALE_THRESHOLD);
      ctx.fillStyle = fill >= 1 ? '#d4a45a' : breathCol;
      ctx.fillRect(ribbonX, ribbonY, ribbonW * fill, 10);
      const threshX = ribbonX + ribbonW;
      ctx.strokeStyle = '#d4a45a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(threshX, ribbonY - 8);
      ctx.lineTo(threshX, ribbonY + 18);
      ctx.stroke();

      drawWave(ctx, w, h * 0.62, 10 + breath * 16 + s.exhale * 10, reduced ? 0 : now / 700, breathCol, 1.8);

      ctx.fillStyle = mist;
      ctx.font = '500 11px "IBM Plex Mono", ui-monospace, monospace';
      ctx.fillText('BREATH WELL', 20, 22);
      const confLabel = Math.round(s.confidence) + ' / 100';
      const confW = ctx.measureText(confLabel).width;
      if (w >= 400) ctx.fillText('OPTICAL BLINK', Math.max(128, w * 0.5), 22);
      ctx.fillStyle = ink;
      ctx.fillText(confLabel, w - 20 - confW, 22);
      ctx.fillStyle = mist;
      ctx.fillText('EXHALE THRESHOLD', ribbonX, ribbonY - 12);

      if (s.talking) {
        ctx.fillStyle = alertCol;
        ctx.fillText('WAITING WHILE YOU TALK', 20, h - 16);
      } else if (s.lowSignal) {
        ctx.fillStyle = '#d4a45a';
        ctx.fillText('BREATHING WEAK · BLINKS WORK', 20, h - 16);
      } else if (s.paused) {
        ctx.fillStyle = mist;
        ctx.fillText('CAREGIVER PAUSE', 20, h - 16);
      } else {
        ctx.fillStyle = mist;
        ctx.fillText('READY', 20, h - 16);
      }

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return (
    <figure className="instrument-frame">
      <canvas ref={canvasRef} className="instrument-canvas" role="img" aria-label={label ?? 'Breath-wave and optical-blink instrument'} />
      <div ref={fallbackRef} className="instrument-fallback" hidden>
        <div className="fallback-well" style={{ transform: `scale(${0.86 + signals.breath * 0.18})` }} />
        <div className="fallback-eye" style={{ transform: `scaleY(${1 - signals.blink * 0.8})` }} />
        <div className="fallback-ribbon">
          <span style={{ width: signals.exhale * 100 + '%' }} />
        </div>
      </div>
      <figcaption className="instrument-caption">
        Breath well swells on inhale. The cadence ribbon fills while a slow exhale is held. The optical ring closes on a blink.
      </figcaption>
    </figure>
  );
}
