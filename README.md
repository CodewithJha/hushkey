<div align="center">

# Hushkey

**A hands-free calm switch: a slow breath out moves to the next item and a deliberate blink selects it, for people with limited hand mobility.**

Built with the [Presage SmartSpectra SDK](https://smartspectra.presagetech.com/) (`@smartspectra/node-sdk`) and Electron.

[Live site](https://codewithjha.github.io/hushkey/) · [Source](https://github.com/CodewithJha/hushkey) · [DEV.to challenge: Round Two](https://dev.to/challenges/presage-2026-12-09) · [MIT License](LICENSE)

</div>

---

> **Not a medical device.** Hushkey is an accessibility input switch. It does not diagnose, treat, or monitor any health condition, and it makes no medical claims.

## Why Hushkey

Many switch users rely on a physical button, a sip-and-puff tube, or a head tracker. Those work well, but they need hardware, fitting, or reliable head movement. Almost every laptop already has a webcam, and breathing and blinking are movements many people can still control deliberately.

Hushkey reads live camera signals from SmartSpectra:

- the **chest breathing movement trace**, to spot a deliberate **slow breath out**;
- **blink detection**, to spot a **held blink** or a **double blink**;
- **breathing-rate confidence**, **camera validation**, and **talking detection**, so the switch only acts when the signal can be trusted.

It turns those signals into switch actions inside a calm on-screen workbench. A breath ribbon, blink-hold meter and signal-quality gauge show why Next and Select can fire. Keyboard and dwell fallbacks keep working when the camera signal is weak.

## How it works

### System architecture

```mermaid
flowchart LR
    CAM["Webcam<br/>(user-approved)"] --> SDK["@smartspectra/node-sdk<br/>breathing trace, breathing-rate confidence,<br/>blink detection, talking detection"]
    SDK --> GATE["Signal Quality Gate<br/>confidence, stability, staleness,<br/>camera validation, talking"]
    GATE --> CAL["Personal Calibration<br/>settle, 15 s rest, two slow breaths out<br/>blinks-only fallback, cancel restores"]
    CAL --> SM["Switch State Machine<br/>slow exhale, held blink, double blink"]
    GATE --> SM
    SM --> WB["Calm Workbench<br/>Next (slow exhale), Select (held or double blink), Back (long blink)<br/>instruments, four workspaces, session-log export"]
    FB["Fallbacks<br/>dwell, keyboard, caregiver<br/>Next, Select, Back, Pause, Resume"] --> WB
    GATE -. "low signal: breath and blink gestures pause" .-> FB
```

1. **Webcam.** The camera starts only after the user chooses to start sensing, and the operating system's camera permission prompt and indicator apply.
2. **SmartSpectra SDK.** The renderer runs `@smartspectra/node-sdk/renderer`, which sends frames to the native runtime in the Electron main process over the SDK's IPC bridge. Metrics packets are decoded and normalised into plain signal frames.
3. **Signal Quality Gate.** Breath gestures need breathing-rate confidence of at least 45 out of 100 (the SDK's own stability threshold) and stable samples; blink gestures are judged on their own samples, so they work while the breathing reading is still settling. A dropout shorter than half a second is ignored, so one bad packet cannot cancel a gesture, and unstable samples are never used. Each frame is also checked for freshness (a frame older than 2.5 s counts as stale), the SDK's camera validation status, and talking. While the person is talking, breath and blink gestures are suppressed so ordinary speech does not trigger the switch.
4. **Personal Calibration.** The app first waits until SmartSpectra vouches for the breathing signal, which takes about half a minute. Then for 15 seconds it learns the person's resting breath cycle, breath amplitude and natural blink length. Then it asks for slow breaths out until two of them agree (30 s at most), which tells it which way the trace moves on exhale for this person and camera, and how long their slow exhale is. Thresholds are derived from that person, not from fixed values. If breathing cannot be read, one button sets up a blinks-only switch: the highlight moves by itself every 3 s and a blink selects. Cancel stops calibration in the engine and restores the previous profile when one exists.
5. **Switch State Machine.** It turns a slow exhale, a held blink, or a double blink into switch actions, with timing guards so natural breathing and natural blinks do not fire it. Live exhale and blink-hold progress drive the workbench instruments.
6. **Calm Workbench and Fallbacks.** The workbench has four workspaces (Reading, Quick Phrases, Media, Call for Help), always shows the readiness state, and can export the local session log. Dwell selection, keyboard input, and caregiver controls stay available at all times.

### Gesture and fallback state machine

```mermaid
stateDiagram-v2
    [*] --> Uncalibrated
    Uncalibrated --> Calibrating : user starts calibration
    Calibrating --> Rest : breathing signal trusted
    Rest --> PromptSlowExhale : rest phase complete
    PromptSlowExhale --> Ready : two slow breaths out agree
    Calibrating --> Ready : breathing unreadable, use blinks only
    PromptSlowExhale --> Uncalibrated : not seen clearly, calibrate again
    Calibrating --> Uncalibrated : cancelled

    Ready --> Ready : slow exhale -> Next<br/>held blink or double blink -> Select<br/>eyes shut 2 s -> Back
    Ready --> LowSignal : no usable breath or blink, stale, camera not ready, or talking
    LowSignal --> Ready : signal recovers
    Ready --> Paused : Pause
    LowSignal --> Paused : Pause
    Paused --> Ready : Resume

    LowSignal --> Fallbacks : dwell, keyboard, caregiver
    Paused --> Fallbacks : dwell, keyboard, caregiver
    Fallbacks --> Ready : signal-based control resumes
```

The readiness states shown in the app match the engine: `uncalibrated`, `calibrating`, `ready`, `low_signal` and `paused`. The workbench also shows **Keyboard + Dwell**, **Talking Suppressed**, and **Paused by caregiver** when those apply.

## Features

| Area | What Hushkey does |
| --- | --- |
| Hands-free switch | A deliberate slow breath out moves to the next item. A held blink (at least 600 ms, or longer if the person's natural blinks are long) selects when the eyes open, and so does a double blink (two short blinks within 700 ms). Keeping the eyes shut for 2 s goes back. |
| Switch actions | Gestures emit `NEXT_ITEM`, `SELECT` and `BACK`. Those three, plus `PAUSE` and `RESUME`, are also available through dwell, keyboard and caregiver fallbacks. A 1.2 s cooldown after each gesture action blocks accidental repeats. |
| Live instruments | The workbench shows an exhale-cadence ribbon, a blink-hold meter, and a signal-quality gauge. Values come from derived timings and quality bands, never from raw traces. |
| Personal calibration | Learns resting breath timing, breath amplitude, exhale direction and natural blink length for each person. Cancel stops calibration in the engine (`hushkey:cancel-calibrate`) and restores the previous profile when one exists. |
| Honest readiness | Always shows whether the switch is uncalibrated, calibrating, ready, low signal, or paused, and why. |
| Alignment preview | Optional local camera preview during calibration and low-signal states. It is never recorded or saved. |
| Reading | Four original large-type pages with Previous / Next, Smaller / Larger text, High contrast, and a page progress bar. |
| Quick Phrases | Everyday phrases in groups (Needs, Feelings, Replies), spoken with the Web Speech API and shown on a large "Said:" line. A caregiver can add, change and regroup them; they are saved on the computer. Mute speech keeps the on-screen line. |
| Media | Soft rain, Slow ocean and Warm drone, generated on the device with the Web Audio API, plus Stop, Quieter and Louder. |
| Call for Help | A full-screen red alert and a loud repeating alarm until a caregiver acknowledges it; gestures cannot end it. In the desktop app a caregiver can also open a page on their phone, over the same Wi-Fi, that rings with it. It does not call emergency services. |
| Session log export | The workbench can export the local event log as JSON or Markdown. In the Electron app this uses a save dialog (`hushkey:export-log`). In Keyboard + Dwell Fallback Mode the browser downloads the file. |
| Talking guard | Suppresses breath and blink gestures while the person is talking. |
| Fallbacks | Dwell selection, keyboard input, and caregiver controls, so the app stays usable when the camera signal is weak, and so Back, Pause and Resume are always reachable. |
| Desktop app | Electron app with the native SmartSpectra runtime for live sensing. |
| Hosted site | GitHub Pages site with documentation and a browser simulator for keyboard, dwell, and simulated breath/blink. It does not run SmartSpectra. |

## Presage SmartSpectra usage

| Item | Detail |
| --- | --- |
| SDK | `@smartspectra/node-sdk` 3.5.0 (Electron integration: `/main`, `/preload`, `/renderer`, `/messages`) |
| Breathing | Chest breathing movement trace (`breathing.upperTrace`), falling back to the abdominal trace (`breathing.lowerTrace`) when the chest trace is empty. Used to detect a deliberate slow exhale. |
| Signal confidence | Breathing-rate confidence (`breathing.rate[].confidence`) drives the signal quality gate. |
| Blinks | Face landmarks (`face.landmarks`) give how open the eyes are. Hushkey times each closure against the person's own open-eye level, for held and double blinks. Blink detection (`face.blinking`) is the fallback if no landmarks arrive. |
| Talking | Talking detection (`face.talking`) suppresses gestures while the person speaks. |
| Camera validation | The SDK's validation status is used to flag "camera not ready". |
| SDK telemetry | Disabled with `enableTelemetry: false`. |
| Optional AI service | The SDK's LLM insights (`requestInsight`) are not used. |

## Platforms

The SmartSpectra Node SDK ships native runtimes for macOS Apple Silicon (`darwin-arm64`), Linux x64 and ARM64 (`linux-x64`, `linux-arm64`), and Windows x64 (`win32-x64`). Hushkey itself requires Node.js 22.12 or newer (the version Electron 43 requires).

## Getting started

### Requirements

- Node.js 22.12 or newer and npm
- For live webcam sensing, calibration and SmartSpectra: a desktop computer with a webcam, the Electron app, and a Presage SmartSpectra API key from [physiology.presagetech.com](https://physiology.presagetech.com/)
- Keyboard and dwell control work without a camera, including in a normal browser

Live webcam sensing and `PRESAGE_API_KEY` calibration cannot run in a browser tab or on the hosted GitHub Pages site. Those surfaces stay in Keyboard + Dwell Fallback Mode and never invent camera signals.

### Install

```bash
git clone https://github.com/CodewithJha/hushkey.git
cd hushkey
npm ci
cp .env.example .env
```

Open `.env` and put your key in it:

```dotenv
PRESAGE_API_KEY=your_presage_smartspectra_api_key_here
```

`.env` is git-ignored. Never commit a real key. At startup the app reads `.env` from the folder it was started in, then from the app root, from the folder with the executable, and from the app's data folder. A `PRESAGE_API_KEY` already set in the environment always wins, and variables already set are never overwritten. Without a key the app still starts: keyboard and dwell work, and the first screen has a field to paste a key, which is saved to the app's data folder (readable by your user only).

You can also export the variable for one session instead of using `.env`:

```bash
export PRESAGE_API_KEY=your_presage_smartspectra_api_key_here
```

### Run the desktop app

```bash
npm start
```

`npm start` runs the full build and then launches Electron. Give camera consent in the app ("I agree — start the camera") and allow camera access when the system asks, then follow the calibration prompts: sit and breathe as usual for about half a minute while the signal settles, breathe normally for 15 seconds, then give two slow breaths out when asked. Cancel returns to keyboard / dwell and restores the previous profile when one exists. Choosing "Use keyboard / dwell instead" opens the workbench in Keyboard + Dwell Fallback Mode.

The built interface in `dist/renderer/` can also be opened in a normal browser (for example `npx serve dist/renderer`). There it runs in Keyboard + Dwell Fallback Mode, because live sensing needs the Electron bridge and the native SDK.

### Packaged desktop builds

```bash
npm run dist:mac    # release/Hushkey-<version>-arm64.dmg and .zip (Apple Silicon)
npm run dist:win    # release/Hushkey-<version>-win.zip (x64)
```

The builds contain no API key. Open the app, paste your own Presage key on the first screen, or use keyboard and dwell without one. They are not signed with a paid developer certificate:

- **macOS:** on first launch, open **System Settings > Privacy & Security** and choose **Open Anyway**.
- **Windows:** if SmartScreen appears, choose **More info > Run anyway**. The Windows build is cross-built on macOS and has not been run on a Windows machine yet.

### Record and replay a session

To tune or debug the switch, the app can save the numbers the engine receives (no video, no images) and run them through the same engine again:

```bash
HUSHKEY_RECORD=recordings/session.jsonl npm start
npm run replay -- recordings/session.jsonl
```

The replay prints how often each signal was usable, every eye closure it saw, what it held back and each action with its time. Recording is off unless you set the variable.

### Checks and builds

```bash
npm run typecheck       # installs renderer/site deps (install:ui), then typechecks core, renderer UI and site
npm run lint            # ESLint
npm test                # 72 unit and UI tests (Vitest, 15 files)
npm run test:e2e        # Playwright end-to-end tests for the renderer and showcase site
npm run build:core      # Electron main, preload and dist/renderer/smartspectra.js
npm run build:renderer  # builds renderer/ and copies it into dist/renderer/ (keeps smartspectra.js)
npm run build:site      # builds the showcase site into site/dist/ (base /hushkey/)
npm run build           # build:core, then build:renderer, then build:site
npm run check           # typecheck, lint, tests and the full build
```

`npm test` currently reports **72 passing tests** across **15 files**, covering the signal gate, breath and blink trackers, calibration (including cancel), the switch machine, the session logger, the local status bridge, `.env` loading, and the fallback workbench UI.

`npm run test:e2e` currently reports **29 passing Playwright tests**: 19 for the Electron renderer UI and 10 for the GitHub Pages showcase served at `/hushkey/`.

## Screenshots

Workbench screenshots below were captured from the built renderer in **Keyboard + Dwell Fallback Mode**. The breath ribbon, blink-hold meter and signal gauge are visible and honestly gated because no camera was running. Live SmartSpectra values need the Electron desktop app, a webcam, and `PRESAGE_API_KEY`.

| Consent screen (browser, fallback mode) | Desktop consent screen |
| --- | --- |
| ![Consent screen](docs/assets/consent-gate.png) | ![Electron consent screen](docs/assets/electron-consent.png) |

| Switch workbench with instruments and export | Quick Phrases with speech controls |
| --- | --- |
| ![Workbench with instruments, export and four workspaces](docs/assets/workbench-home.png) | ![Quick Phrases workspace](docs/assets/workbench-phrases.png) |

| Reading, high contrast and font controls | Session log export |
| --- | --- |
| ![Reading workspace in high contrast](docs/assets/workbench-reading.png) | ![Quick Phrases after exporting the session log](docs/assets/workbench-export.png) |

| Media | Call for Help alert |
| --- | --- |
| ![Media workspace playing Soft rain](docs/assets/workbench-media.png) | ![Call for Help alert](docs/assets/workbench-help.png) |

| Caregiver override |
| --- |
| ![Caregiver override dialog](docs/assets/caregiver-override.png) |

| Showcase hero (desktop) | Showcase hero (mobile) |
| --- | --- |
| ![Showcase site hero](docs/assets/showcase-hero.png) | ![Showcase site on a mobile viewport](docs/assets/showcase-mobile.png) |

| Showcase breath/blink simulator (desktop) | Showcase breath/blink simulator (mobile) |
| --- | --- |
| ![Showcase breath and blink simulator](docs/assets/showcase-preview.png) | ![Showcase simulator on a mobile viewport](docs/assets/showcase-mobile-preview.png) |

![Showcase simulator speaking a Quick Phrase](docs/assets/showcase-preview-phrases.png)

Showcase screenshots were captured from the current GitHub Pages build. The hosted simulator uses keyboard, dwell, and simulated breath/blink. It does not open a camera.

## Desktop app and hosted site

| | Desktop Electron app | GitHub Pages site |
| --- | --- | --- |
| Live SmartSpectra sensing | Yes | No |
| Breath and blink switch | Yes, from live SmartSpectra signals | Simulated with Space / Enter and on-screen buttons |
| Keyboard and dwell control | Yes | Yes |
| Needs an API key | Yes, for live sensing | No |
| Needs a webcam | Yes, for live sensing | No |

Live SmartSpectra sensing needs the native SDK runtime, which runs only in the desktop Electron app. The hosted site at [codewithjha.github.io/hushkey](https://codewithjha.github.io/hushkey/) provides the documentation and a browser simulator. Hold Space to simulate a slow exhale, press Enter to simulate a held blink, and use the Talking, Low Light, and Caregiver Pause controls to see the same gates.

## Consent and data handling

- **Explicit consent.** Before the camera is used, the app asks for explicit camera consent and records the decision locally in `consent.json` in the app's data folder. If the consent text changes, the app asks again. The SDK's API key is handed to the renderer only after consent is granted.

- **Camera.** After consent, the operating system's camera permission prompt appears before the camera opens, and the system camera indicator shows when it is in use.
- **Telemetry.** SDK telemetry is turned off with `enableTelemetry: false`. By default the SDK would send session summaries and device readiness reports to Presage; with telemetry off, it sends none.
- **Stored locally.** The calibration profile (`calibration.json`, derived thresholds only, no signal data) and the consent decision stay in the app's data folder on the user's computer.
- **Session log.** The app keeps a local event log of gesture triggers, readiness changes, fallback use and calibration outcomes, including cancel. It never records video, images, raw signal traces, names or other personal data. The workbench **Export JSON** and **Export Markdown** controls save the log. In the Electron app this uses a save dialog (`hushkey:export-log`). In Keyboard + Dwell Fallback Mode the browser downloads the file.
- **Alignment preview.** An optional small camera preview can be shown during calibration and low-signal states so the person can frame themselves. The preview stays in the window and is never recorded or saved.
- **Local status bridge.** A read-only status endpoint on `127.0.0.1` shows the current status and session summary to caregiver tools or judges on the same computer. It never serves video, frames or raw signals, and other machines cannot reach it.
- **Withdrawing consent.** "Stop camera & withdraw consent" in the caregiver panel stops the camera and the session and records consent as withdrawn.
- **Stopping.** Quitting the app shuts down the native SDK sessions.
- **Not for monitoring others.** Hushkey is meant to be used by the person in front of the camera, with their knowledge and consent.

## Continuous integration

- **CI** runs on pushes and pull requests to `main` with Node 22: install, then `npm run check` (typecheck, lint, 72 unit and UI tests, full build of core, renderer and site), then verifies the build outputs, then runs the 28 Playwright end-to-end tests.
- **Pages** builds the site with Node 22 and deploys `site/dist/` to GitHub Pages on pushes to `main`.

## License

[MIT](LICENSE) © 2026 Priyanshu Jha
