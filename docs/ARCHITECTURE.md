# Hushkey: architecture

## Overview

```mermaid
flowchart LR
  subgraph Renderer["Renderer (UI)"]
    UI["Hushkey UI"]
    CAM["HushkeyCamera adapter<br/>@smartspectra/node-sdk/renderer"]
  end
  subgraph Preload["Preload (sandboxed)"]
    API["window.hushkey<br/>(contextBridge)"]
    SSB["SmartSpectra bridge<br/>@smartspectra/node-sdk/preload"]
  end
  subgraph Main["Electron main"]
    IPC["IPC handlers + consent gate"]
    SDK["SmartSpectra native SDK 3.5.0<br/>bindSmartSpectraIpc"]
    ENG["Engine: gate -> calibration / switch machine -> session log"]
    STORE["userData: consent.json, calibration.json"]
    HTTP["Local status bridge<br/>127.0.0.1:47831"]
    PHONE["Caregiver phone alert<br/>off by default"]
  end
  UI --> API --> IPC
  CAM -- frames --> SSB -- IPC port --> SDK
  SDK -- metrics --> CAM
  CAM -- normalised SignalFrame --> API --> IPC --> ENG
  IPC --> STORE
  ENG --> HTTP
  IPC --> PHONE
  ENG -- status / action / calibration events --> API --> UI
```

This follows the official SmartSpectra Electron integration used by the SDK: the renderer captures camera frames through `@smartspectra/node-sdk/renderer`, the preload carries the MessagePort, and the main process runs the native SDK bound with `bindSmartSpectraIpc`.

## Processes

### Main (`electron/main.ts`)
- Creates a sandboxed window (`contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`), blocks new windows and navigation.
- Loads the native SDK lazily (`electron/sdkBridge.ts`); if it cannot load, the status reports the error and fallbacks still work.
- Enforces consent: frames are ignored, the SDK config (API key) is withheld, and the camera permission handler refuses `media` until consent is recorded.
- Drives `HushkeyController` and pushes `hushkey:status`, `hushkey:action` and `hushkey:calibration` to the UI.
- Ticks the engine every 100 ms so calibration phases and double-blink windows advance without new frames.
- Saves an API key typed into the app to `userData/.env` (readable by the current user only).
- Keeps the window from closing while a help alert rings, and serves the optional caregiver phone page (`electron/phoneAlert.ts`).
- With `HUSHKEY_RECORD` set, appends every engine input to that file for `npm run replay`.
- Shuts native SDK sessions down before quit.

### Preload (`electron/preload.ts`)
- Exposes the typed `window.hushkey` API.
- Imports `@smartspectra/node-sdk/preload` so the renderer SDK can reach the main process.

### Renderer (`src/renderer/smartspectra.ts`)
- `window.HushkeyCamera`: starts the real SDK with `enableTelemetry: false` and requests `CHEST_BREATHING`, `ABDOMEN_BREATHING`, `BREATHING_RATE`, `FACE_LANDMARKS`, `BLINKING`, `TALKING`.
- Decodes metrics with `decodeMetrics` and converts them with `toSignalFrame` (`src/shared/metrics.ts`), then sends them with `reportFrames`.
- Opens the camera itself (`src/renderer/capture.ts`) and hands the SDK 1280x960 frames through `useMediaStream`, enlarging a smaller camera. SmartSpectra 3.5.0 sent no face landmarks for 1280x720 frames, its default, in our tests.
- Reports validation codes and SDK status. The preview stream can be shown in an optional local alignment preview during calibration and low-signal states. Nothing is recorded.

## Engine (`src/engine/`, pure TypeScript, no DOM)

| Module | Responsibility |
| --- | --- |
| `types.ts` | Shared types: `SignalFrame`, `GatedFrame`, readiness, actions |
| `signalGate.ts` | Confidence/stability/validation gating, talking hold, stale detection, readiness |
| `breathSegmenter.ts` | Splits the breathing trace into inhale/exhale segments with smoothing and hysteresis |
| `eyeClosure.ts` | Times eye closures from face-landmark openness against the person's open-eye level |
| `blinkTracker.ts` | Fallback when no landmarks arrive: turns blink detections into blinks with durations |
| `calibration.ts` | Waits for the breathing signal, 15 s rest, two agreeing slow exhales; blinks-only fallback |
| `switchMachine.ts` | Slow exhale -> NEXT_ITEM; held/double blink -> SELECT; dwell/keyboard/caregiver fallbacks; cooldown |
| `sessionLogger.ts` | Privacy-safe event log, JSON and Markdown export |
| `controller.ts` | Wires everything into one session object with modes |
| `replay.ts` | Runs a recorded session through the same engine |

### Signal flow

```mermaid
sequenceDiagram
  participant SDK as SmartSpectra (renderer)
  participant R as Renderer adapter
  participant M as Main IPC
  participant G as SignalGate
  participant C as Calibration
  participant S as SwitchMachine
  participant L as SessionLogger
  participant UI as UI
  SDK->>R: metrics packet
  R->>M: hushkey:frames [SignalFrame]
  M->>G: process(frame, context)
  G-->>M: GatedFrame (readiness, usable samples)
  alt calibrating
    M->>C: push(gated)
    C-->>M: CalibrationStatus / profile
  else calibrated
    M->>S: push(gated)
    S-->>M: SwitchEvent[]
  end
  M->>L: record events
  M-->>UI: hushkey:status, hushkey:action, hushkey:calibration
```

### Switch machine rules

- Gestures are evaluated only when readiness is `ready` and the person is not talking. Any gap resets half-finished gestures.
- Slow exhale: the current breath segment moves in the calibrated exhale direction, lasts at least `deliberateExhaleMs`, and has at least 60% of resting amplitude. It fires once per segment.
- Eyes shut (`src/engine/eyeClosure.ts`): openness (lid gap / eye width, from face landmarks) below 70% of the upper quartile of the last 10 s; open again above 80%.
- Held blink: eyes closed for at least `max(600 ms, heldBlinkMs)`. Selects when the eyes open.
- Long blink: eyes closed for at least `max(2 s, held threshold + 1 s)`. Emits BACK while still closed; reopening then does nothing. Resting with eyes shut therefore never selects.
- Double blink: two blinks shorter than the held threshold whose starts are within 700 ms.
- Cooldown: 1,200 ms after any action.
- Fallbacks: dwell and keyboard are debounced at 300 ms and blocked while paused; caregiver override is never blocked.

### Engine states

```mermaid
stateDiagram-v2
    [*] --> Uncalibrated
    Uncalibrated --> Calibrating : start calibration
    Calibrating --> Rest : breathing signal trusted
    Rest --> PromptSlowExhale : rest phase complete
    PromptSlowExhale --> Ready : two slow breaths out agree
    Calibrating --> Ready : breathing unreadable, use blinks only
    PromptSlowExhale --> Uncalibrated : not seen clearly, try again
    Calibrating --> Uncalibrated : cancelled

    Ready --> Ready : slow exhale = Next<br/>held or double blink = Select<br/>eyes shut 2 s = Back
    Ready --> LowSignal : nothing usable, stale, camera not ready, or talking
    LowSignal --> Ready : signal recovers
    Ready --> Paused : Pause
    LowSignal --> Paused : Pause
    Paused --> Ready : Resume
```

Keyboard, dwell and caregiver inputs work in low signal and before calibration.

## Local status bridge

`electron/statusBridge.ts` starts a read-only HTTP server on `127.0.0.1:47831`:

| Route | Returns |
| --- | --- |
| `GET /health` | `{ "ok": true }` |
| `GET /status` | Current `EngineStatus` (readiness, quality, mode, calibration, SDK status) |
| `GET /summary` | Session log summary counts |

It serves no video, frames or raw signals and is not reachable from other machines.

## IPC contract (`src/shared/ipc.ts`)

See the `HushkeyApi` interface.

## Configuration

At startup `electron/env.ts` loads `.env` (the app data folder, where a key typed into the app is saved, then the working directory, app root and executable folder) until one provides the key. It reads nothing if `PRESAGE_API_KEY` is already set, and never overrides existing variables.

## Build

`npm run build:core` bundles main and preload as CommonJS and the renderer adapter as an IIFE with esbuild. `@smartspectra/node-sdk` stays external in main because it loads native libraries through koffi, and it copies the adapter to `renderer/public/smartspectra.js` for the Vite dev server. `npm run build:renderer` builds the React UI in `renderer/` and copies `renderer/dist/*` into `dist/renderer/` without removing `smartspectra.js`. `npm run build:site` builds `site/` into `site/dist/` with base `/hushkey/`. `npm run build` runs the three in that order.

## UI (`renderer/`, React + Vite)

Four screens: consent (`ConsentGate`), calibration (`Calibration`), practice (`Practice`) and the workbench (`Workbench`: Reading, Quick Phrases, Media, Call for Help, caregiver panel with session-log export). `LiveSignal` and `Instruments` show the live breathing wave, eye openness and signal quality from the SDK; `Feedback` plays the gesture ticks. It talks to `window.hushkey` and starts `window.HushkeyCamera` after consent. Cancel calibration calls `hushkey:cancel-calibrate`. Without the Electron bridge (plain browser) it runs in Keyboard + Dwell Fallback Mode and shows no simulated signals. Export in that mode downloads a local UI event log. `useSwitchNav` gives every screen the same switch, keyboard and dwell behaviour; dwell starts only when the pointer moves, so content appearing under a resting cursor is not pressed.

## Showcase site (`site/`, React + Vite)

Static site for GitHub Pages with a browser simulator for keyboard, dwell, and simulated breath/blink. It does not use the camera or the SDK.
