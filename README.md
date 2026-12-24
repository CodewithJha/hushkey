<div align="center">

# Hushkey

**Control your computer with your breath and eyes.**

A hands-free switch for people who cannot use their hands. An ordinary webcam, read live by the [Presage SmartSpectra SDK](https://smartspectra.presagetech.com/), is the switch.

[Live site](https://codewithjha.github.io/hushkey/) · [Run the desktop app](#run-the-desktop-app) · [Where the SDK is used](#where-presage-smartspectra-is-used) · [DEV challenge: Round Two](https://dev.to/challenges/presage-2026-12-09) · [MIT License](LICENSE)

</div>

| Do this | Hushkey does this |
| --- | --- |
| **Breathe out slowly** | **Next:** the highlight moves to the next item |
| **Close your eyes for about a second, then open** (or blink twice) | **Select:** the highlighted item |
| **Keep your eyes shut for 2 seconds or more** | **Back** |

With that you can read, speak a phrase out loud, play calming sounds, or call a caregiver. No wearable, no special hardware.

![The Hushkey desktop app: live Presage signals above four large choices](docs/assets/workbench-home.png)

> **Not a medical device.** Hushkey is an input switch. It does not diagnose, treat or monitor any health condition.

## Try it

**In a browser, no install:** open the [live site](https://codewithjha.github.io/hushkey/). Its simulator follows the same switch rules as the app: hold Space for a slow breath out, press Enter to select. It does not open a camera.

**With your own breath and eyes** (desktop app, about three minutes):

1. `git clone https://github.com/CodewithJha/hushkey.git && cd hushkey && npm ci && npm start`
2. Paste a free API key from [physiology.presagetech.com](https://physiology.presagetech.com/) into the first screen, then choose **I agree, start the camera**.
3. Follow the calibration (about a minute), try the three gestures on the practice screen, then use the app.

A caregiver, or a pointer you can already control (mouse, eye gaze, head pointer), starts the app. After that it works hands-free.

## Why Hushkey

Switch users often depend on a physical button, a sip-and-puff tube or a head tracker. Those work well, but need hardware, fitting or reliable head movement. Almost every laptop has a webcam, and many people who cannot use their hands can still breathe out and close their eyes on purpose.

## Where Presage SmartSpectra is used

Hushkey has no input of its own for breath or eyes. Every gesture comes from `@smartspectra/node-sdk` 3.5.0.

| SmartSpectra signal | What Hushkey does with it | Code |
| --- | --- | --- |
| Chest breathing trace (abdominal trace as fallback) | Finds a deliberate slow breath out: **Next** | [`breathSegmenter.ts`](src/engine/breathSegmenter.ts), [`switchMachine.ts`](src/engine/switchMachine.ts) |
| Face landmarks | Measures how open the eyes are and times each closure against your own open-eye level: **Select**, **Back** | [`metrics.ts`](src/shared/metrics.ts), [`eyeClosure.ts`](src/engine/eyeClosure.ts) |
| Blink detection | Fallback when no landmarks arrive | [`blinkTracker.ts`](src/engine/blinkTracker.ts) |
| Breathing-rate confidence | Breath gestures only work when the SDK vouches for the reading | [`signalGate.ts`](src/engine/signalGate.ts) |
| Talking detection | Holds gestures while you speak | [`signalGate.ts`](src/engine/signalGate.ts) |
| Camera validation | Tells you what to fix: no face, too dark, moving | [`signalGate.ts`](src/engine/signalGate.ts) |

The SDK starts in [`smartspectra.ts`](src/renderer/smartspectra.ts) (renderer) and [`sdkBridge.ts`](electron/sdkBridge.ts) (native runtime in the Electron main process). SDK telemetry is off (`enableTelemetry: false`), and the SDK's optional LLM insights are not used.

## Built to be relied on

- **It learns you.** Calibration measures your own breathing and blink, so thresholds are not fixed values.
- **You can see why.** A live breathing wave, eye openness and signal quality from the SDK stay on screen.
- **Sound is optional.** Every action shows on screen. Short ticks also mark the eye-closure thresholds for people who can hear them.
- **Weak signal is not a dead end.** If breathing cannot be read for 5 seconds, the highlight moves by itself and blinks still work. If first-time calibration fails, Hushkey switches to blinks only after 20 seconds.
- **Accidents are guarded.** Natural blinks and normal breathing are ignored, talking holds gestures, and each gesture has a 1.2 s cooldown.
- **A help call stays on.** Only a caregiver can end it, and the window cannot be closed while it rings.
- **Failures are recoverable.** A rejected key or a stopped camera shows what happened and a button to fix it.
- **Never stuck.** Keyboard and pointer dwell (1.6 s) work on every screen, and every workspace has a caregiver panel (key **C**).

## Features

| Area | What you get |
| --- | --- |
| Practice screen | Try Next, Select and Back before anything real is on screen |
| Reading | Large-type pages, bigger or smaller text, high contrast |
| Quick Phrases | Everyday phrases in groups, spoken aloud and shown large. A caregiver can edit them |
| Media | Soft rain, slow ocean and warm drone, generated on the computer |
| Call for Help | Full-screen red alert and a repeating alarm. A caregiver can also open a page on their phone, on the same Wi-Fi, that rings with it. It does not call emergency services |
| Caregiver panel | Pause, resume, recalibrate, edit phrases, test the alarm, stop the camera, export the session log |

## Consent and your data

The camera never starts before you agree, and the app's main process refuses camera access without recorded consent. Video is processed on the computer and is never recorded or uploaded. The SDK checks your API key with Presage.

| Data | Where it is kept | Until | Who gets it |
| --- | --- | --- | --- |
| Consent decision | `consent.json` in the app's data folder | Overwritten when you decide again | Nobody |
| Calibration (timing thresholds only) | `calibration.json` in the app's data folder | The next calibration, or you delete it | Nobody |
| API key, if typed into the app | `.env` in the app's data folder, readable by your user only | You delete it | Presage, to check it |
| Quick phrases | The app's local storage | You change them | Nobody |
| Session log (actions, readiness, no signals) | Memory only | The app quits | Only a file you export yourself |
| Phone alert (off by default) | Not stored | Turned off, or the app quits | A phone with the random address, over plain HTTP on your Wi-Fi |
| Session recording (off by default) | The file named in `HUSHKEY_RECORD` | You delete it | Nobody |

The app's data folder is `~/Library/Application Support/Hushkey` on macOS and `%APPDATA%\Hushkey` on Windows. **Stop camera & withdraw consent** in the caregiver panel turns the camera off and records that consent was withdrawn. Details: [consent and privacy](docs/CONSENT_AND_PRIVACY.md).

## How it works

```mermaid
flowchart LR
    CAM["Webcam"] --> SDK["Presage SmartSpectra SDK<br/>breathing, face landmarks, blinks,<br/>talking, confidence, validation"]
    SDK --> GATE["Signal gate<br/>is this trustworthy right now?"]
    GATE --> CAL["Personal calibration"]
    CAL --> SM["Switch machine<br/>Next, Select, Back"]
    SM --> UI["Reading, Phrases,<br/>Media, Call for Help"]
    FB["Keyboard, dwell, caregiver"] --> UI
```

The engine in [`src/engine/`](src/engine) is plain TypeScript with no DOM, so recorded sessions can be replayed through it. More in the [architecture](docs/ARCHITECTURE.md) and the [specification](docs/SPEC.md).

## Run the desktop app

**Download:** get the Mac (Apple Silicon) or Windows (x64) build from the [latest release](https://github.com/CodewithJha/hushkey/releases/latest), then paste your Presage API key into the first screen. The builds are unsigned, so see [Packaged builds](#packaged-builds) for the first launch.

To run from source instead, you need Node.js 22.12 or newer (the tests need 22.22.2+, 24.15+ or 26), a webcam and a Presage API key. Live sensing runs only in the desktop app: browsers and the hosted site cannot run the native SDK, and never invent camera signals.

```bash
git clone https://github.com/CodewithJha/hushkey.git
cd hushkey
npm ci
npm start
```

Paste your key into the first screen, or put it in a `.env` file instead (`cp .env.example .env`):

```dotenv
PRESAGE_API_KEY=your_presage_smartspectra_api_key_here
```

`.env` is git-ignored. The app looks for it in the folder it was started in, the app folder, the folder with the executable and the app's data folder. A `PRESAGE_API_KEY` already set in the environment wins. Without a key, keyboard and pointer control still work (**Use keyboard or mouse instead**).

Calibration takes about a minute: sit still while the signal settles (about 30 s), breathe as usual for 15 s, then give two slow breaths out.

### Packaged builds

```bash
npm run dist:mac    # release/Hushkey-<version>-arm64.dmg and .zip (Apple Silicon)
npm run dist:win    # release/Hushkey-<version>-win.zip (x64)
```

The builds contain no API key. They are not signed with a paid developer certificate:

- **macOS:** on first launch, open **System Settings > Privacy & Security** and choose **Open Anyway**.
- **Windows:** if SmartScreen appears, choose **More info > Run anyway**.

### Platforms and limits

- Tested on macOS with Apple Silicon. The Windows build is cross-built on macOS and has not been run on Windows. The SDK also ships Linux runtimes, which Hushkey has not been tried with.
- The breath and blink defaults have not yet been tested with people who use switches.

## Development

```bash
npm run check       # typecheck, lint, unit and UI tests, full build
npm run test:e2e    # Playwright tests for the app UI and the site
npm test            # unit and UI tests only
```

There are 100 unit and UI tests (Vitest, 22 files) and 30 Playwright tests. CI runs both on every push and pull request to `main`; pushes to `main` also deploy the site to GitHub Pages.

To tune the switch, record the numbers the engine receives (no video, no images) and replay them through the same engine. On Windows, set the variable first (`$env:HUSHKEY_RECORD="recordings/session.jsonl"`).

```bash
HUSHKEY_RECORD=recordings/session.jsonl npm start
npm run replay -- recordings/session.jsonl
```

## Screenshots

App screenshots were captured from the desktop app with a test video of a generated face, not a real person.

| First screen | Calibration |
| --- | --- |
| ![First screen: the three gestures, privacy and consent](docs/assets/electron-consent.png) | ![Calibration with live signals](docs/assets/calibration.png) |

| Practice | Quick Phrases |
| --- | --- |
| ![Practice screen for the three gestures](docs/assets/practice.png) | ![Quick Phrases speaking a phrase](docs/assets/workbench-phrases.png) |

| Reading, high contrast | Call for Help |
| --- | --- |
| ![Reading in high contrast](docs/assets/workbench-reading.png) | ![Call for Help alert](docs/assets/workbench-help.png) |

| Caregiver panel | Site on a phone |
| --- | --- |
| ![Caregiver override panel](docs/assets/caregiver-override.png) | ![Showcase site on a phone](docs/assets/showcase-mobile.png) |

| Site | Site simulator |
| --- | --- |
| ![Showcase site](docs/assets/showcase-hero.png) | ![Browser simulator](docs/assets/showcase-preview.png) |

![Browser simulator speaking a phrase](docs/assets/showcase-preview-phrases.png)

## License

[MIT](LICENSE) © 2026 Priyanshu Jha
