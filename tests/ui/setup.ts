import { vi } from 'vitest';

class FakeGain {
  gain = {
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    cancelScheduledValues() {},
  };
  connect() {
    return this;
  }
  disconnect() {}
}

class FakeNode {
  type = '';
  frequency = { value: 0 };
  Q = { value: 0 };
  buffer: unknown = null;
  loop = false;
  connect() {
    return this;
  }
  start() {}
  stop() {}
}

class FakeAudioContext {
  state = 'running';
  currentTime = 0;
  sampleRate = 8000;
  destination = {};
  createGain() {
    return new FakeGain();
  }
  createOscillator() {
    return new FakeNode();
  }
  createBuffer() {
    return { getChannelData: () => new Float32Array(16) };
  }
  createBufferSource() {
    return new FakeNode();
  }
  createBiquadFilter() {
    return new FakeNode();
  }
  resume() {
    return Promise.resolve();
  }
}

vi.stubGlobal('AudioContext', FakeAudioContext);

const spoken: string[] = [];
class FakeUtterance {
  text: string;
  rate = 1;
  pitch = 1;
  voice: unknown = null;
  constructor(text: string) {
    this.text = text;
  }
}
vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
vi.stubGlobal('speechSynthesis', {
  getVoices: () => [],
  cancel: () => {
    spoken.length = 0;
  },
  speak: (u: { text: string }) => {
    spoken.push(u.text);
  },
});

if (!URL.createObjectURL) {
  URL.createObjectURL = () => 'blob:hushkey-test';
}
if (!URL.revokeObjectURL) {
  URL.revokeObjectURL = () => undefined;
}

window.matchMedia =
  window.matchMedia ||
  ((query: string) =>
    ({
      matches: false,
      media: query,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
      onchange: null,
    }) as MediaQueryList);
