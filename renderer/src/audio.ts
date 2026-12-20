/** Small Web Audio helpers: locally synthesised soundscapes and the help chime. No audio files. */

let ctx: AudioContext | null = null;

export function audioContext(): AudioContext {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export type SoundscapeId = 'rain' | 'ocean' | 'drone';

export interface Soundscape {
  id: SoundscapeId;
  stop(): void;
}

function noiseBuffer(ac: AudioContext, seconds = 4): AudioBuffer {
  const buf = ac.createBuffer(1, ac.sampleRate * seconds, ac.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    // Brown-ish noise: integrated white noise, softer than white noise.
    last = (last + 0.02 * white) / 1.02;
    data[i] = last * 3.5;
  }
  return buf;
}

export function playSoundscape(id: SoundscapeId, volume = 0.35): Soundscape {
  const ac = audioContext();
  const master = ac.createGain();
  master.gain.value = 0;
  master.connect(ac.destination);
  master.gain.linearRampToValueAtTime(volume, ac.currentTime + 1.5);
  const stops: Array<() => void> = [];

  if (id === 'drone') {
    for (const [freq, gain] of [
      [110, 0.5],
      [164.81, 0.3],
      [220.5, 0.18],
    ] as const) {
      const osc = ac.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = ac.createGain();
      g.gain.value = gain;
      osc.connect(g).connect(master);
      osc.start();
      stops.push(() => osc.stop());
    }
  } else {
    const src = ac.createBufferSource();
    src.buffer = noiseBuffer(ac);
    src.loop = true;
    const filter = ac.createBiquadFilter();
    if (id === 'rain') {
      filter.type = 'bandpass';
      filter.frequency.value = 1800;
      filter.Q.value = 0.6;
    } else {
      filter.type = 'lowpass';
      filter.frequency.value = 500;
      // Slow swell for ocean waves.
      const lfo = ac.createOscillator();
      lfo.frequency.value = 0.09;
      const lfoGain = ac.createGain();
      lfoGain.gain.value = 320;
      lfo.connect(lfoGain).connect(filter.frequency);
      lfo.start();
      stops.push(() => lfo.stop());
    }
    src.connect(filter).connect(master);
    src.start();
    stops.push(() => src.stop());
  }

  return {
    id,
    stop() {
      const t = ac.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(master.gain.value, t);
      master.gain.linearRampToValueAtTime(0, t + 0.6);
      window.setTimeout(() => {
        stops.forEach((s) => {
          try {
            s();
          } catch {
            /* already stopped */
          }
        });
        master.disconnect();
      }, 700);
    },
  };
}

/** Two-tone attention chime for "Call for Help". */
export function playChime(): void {
  const ac = audioContext();
  const notes = [880, 659.25, 880];
  notes.forEach((f, i) => {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.value = f;
    const t = ac.currentTime + i * 0.45;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.5, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    osc.connect(g).connect(ac.destination);
    osc.start(t);
    osc.stop(t + 0.45);
  });
}

let voice: SpeechSynthesisVoice | null = null;

export function speechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/** Speaks a phrase with the Web Speech API. Returns false if unsupported. */
export function speak(text: string): boolean {
  if (!speechSupported()) return false;
  const synth = window.speechSynthesis;
  if (!voice) {
    const voices = synth.getVoices();
    voice = voices.find((v) => v.lang.startsWith('en') && v.localService) ?? voices.find((v) => v.lang.startsWith('en')) ?? null;
  }
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 0.92;
  u.pitch = 1;
  if (voice) u.voice = voice;
  synth.speak(u);
  return true;
}
