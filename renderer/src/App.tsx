import { useState } from 'react';
import { Calibration } from './Calibration';
import { ConsentGate } from './ConsentGate';
import { Workbench } from './Workbench';
import { useEngine } from './useEngine';

type Screen = 'consent' | 'calibration' | 'workbench';

export function App() {
  const engine = useEngine();
  const [screen, setScreen] = useState<Screen>('consent');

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
        onContinue={() => setScreen('workbench')}
        onCamera={() => setScreen('consent')}
        onSkip={() => {
          void engine.cancelCalibration();
          engine.useFallback();
          setScreen('workbench');
        }}
      />
    );
  }
  return (
    <Workbench
      engine={engine}
      onRecalibrate={() => {
        void engine.startCalibration();
        setScreen('calibration');
      }}
      onCamera={() => setScreen('consent')}
    />
  );
}
