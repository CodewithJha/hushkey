import { useState } from 'react';
import { Calibration } from './Calibration';
import { ConsentGate } from './ConsentGate';
import { Workbench } from './Workbench';
import { useEngine } from './useEngine';
import { Feedback } from './Feedback';
import { Practice } from './Practice';

type Screen = 'consent' | 'calibration' | 'practice' | 'workbench';

export function App() {
  const engine = useEngine();
  const [screen, setScreen] = useState<Screen>('consent');
  return (
    <>
      <Screens engine={engine} screen={screen} setScreen={setScreen} />
      <Feedback engine={engine} />
    </>
  );
}

function Screens({ engine, screen, setScreen }: { engine: ReturnType<typeof useEngine>; screen: Screen; setScreen: (s: Screen) => void }) {
  // The first screen says the camera is not on yet, so it has to be off.
  const toCamera = () => {
    void engine.stopCamera();
    void engine.bridge?.stop();
    setScreen('consent');
  };

  if (screen === 'consent') {
    return (
      <ConsentGate
        engine={engine}
        onDone={(path) => setScreen(path === 'camera' ? 'calibration' : 'workbench')}
      />
    );
  }
  if (screen === 'calibration') {
    return (
      <Calibration
        engine={engine}
        onContinue={() => setScreen('practice')}
        onKeep={() => setScreen('workbench')}
        onCamera={toCamera}
        onSkip={() => {
          void engine.cancelCalibration();
          engine.useFallback();
          setScreen('workbench');
        }}
      />
    );
  }
  if (screen === 'practice') {
    return <Practice engine={engine} onDone={() => setScreen('workbench')} />;
  }
  return (
    <Workbench
      engine={engine}
      onRecalibrate={() => {
        void engine.startCalibration();
        setScreen('calibration');
      }}
      onCamera={toCamera}
    />
  );
}
