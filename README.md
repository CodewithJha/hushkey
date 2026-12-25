<div align="center">

<img src="docs/readme/logo.svg" width="96" alt="Hushkey logo">

# Hushkey

**Control your computer with your breath and eyes.**

A hands-free switch for people who cannot use their hands.<br>
An ordinary webcam, read live by the [Presage SmartSpectra SDK](https://smartspectra.presagetech.com/), is the switch.

[![CI](https://github.com/CodewithJha/hushkey/actions/workflows/ci.yml/badge.svg)](https://github.com/CodewithJha/hushkey/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/CodewithJha/hushkey?color=111111&label=release)](https://github.com/CodewithJha/hushkey/releases/latest)
[![Platform](https://img.shields.io/badge/macOS%20%7C%20Windows-111111)](#run-the-desktop-app)
[![SmartSpectra](https://img.shields.io/badge/SmartSpectra%20SDK-3.5.0-111111)](#where-presage-smartspectra-is-used)
[![License](https://img.shields.io/badge/license-MIT-111111)](LICENSE)

[**Download**](https://github.com/CodewithJha/hushkey/releases/latest) · [**Demo video**](https://youtu.be/p77CpITleoE) · [Live site](https://codewithjha.github.io/hushkey/) · [How it works](#how-it-works) · [DEV challenge](https://dev.to/challenges/presage-2026-12-09)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/machine-dark.svg">
  <img src="docs/readme/machine-light.svg" width="100%" alt="The Hushkey switch drawn as a machine: a webcam, a bellows that one slow breath out pushes to move a selector, and two lids whose closing presses the Select key.">
</picture>

</div>

## Three gestures

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/gestures-dark.svg">
  <img src="docs/readme/gestures-light.svg" width="100%" alt="Breathe out slowly for Next. Close your eyes for about a second, then open, for Select (or blink twice). Keep them shut for 2 seconds or more for Back. Normal breathing and natural blinks are ignored.">
</picture>

With these you can read, speak a phrase out loud, play calming sounds or call a caregiver. No wearable and no special hardware. A caregiver, or a pointer you can already control, starts the app; after that it works hands-free.

> [!NOTE]
> Hushkey is an input switch, **not a medical device**. It does not diagnose, treat or monitor any health condition.

## See it

<div align="center">
<a href="https://youtu.be/p77CpITleoE"><img src="https://i.ytimg.com/vi/p77CpITleoE/maxresdefault.jpg" width="80%" alt="Watch the Hushkey demo video on YouTube"></a>
<br><a href="https://youtu.be/p77CpITleoE"><b>▶ Watch the 2-minute demo</b></a>
</div>
<br>

<table>
<tr>
<td width="50%" align="center"><img src="docs/assets/workbench-home.png" alt="Home screen with live signals and four choices"><br><b>Home, with live SmartSpectra signals</b></td>
<td width="50%" align="center"><img src="docs/assets/practice.png" alt="Practice screen"><br><b>Practice the gestures first</b></td>
</tr>
<tr>
<td width="50%" align="center"><img src="docs/assets/workbench-phrases.png" alt="Quick Phrases"><br><b>Quick Phrases, spoken aloud</b></td>
<td width="50%" align="center"><img src="docs/assets/workbench-help.png" alt="Call for Help alert"><br><b>Call for Help</b></td>
</tr>
</table>

<sub>Captured from the desktop app with a test video of a generated face, not a real person.</sub>

## Features

| Feature | What it does |
| --- | --- |
| **Learns you** | Calibration measures your own breathing and blink, so thresholds are not fixed |
| **Shows why** | Live breathing wave, eye openness and signal quality stay on screen. Sound is optional |
| **Guards accidents** | Natural blinks, normal breathing and talking are ignored; gestures have a 1.2 s cooldown |
| **Never stuck** | If breathing cannot be read, the highlight moves by itself and blinks still work. Keyboard and dwell work on every screen |
| **Four workspaces** | Reading, Quick Phrases, calming Media, Call for Help (with an optional phone alert on your Wi-Fi) |
| **Caregiver panel** | Pause, recalibrate, edit phrases, test the alarm, stop the camera, export the log (key **C**) |

A help call can only be ended by a caregiver. It does not call emergency services.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/architecture-dark.svg">
  <img src="docs/readme/architecture-light.svg" width="100%" alt="Architecture: webcam to camera adapter to SmartSpectra SDK to switch engine to screen, all on your computer. Only the API key check goes to Presage. A caregiver phone alert is optional.">
</picture>

A session, from opening the app to hands-free use:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/session-dark.svg">
  <img src="docs/readme/session-light.svg" width="100%" alt="Session flow: camera consent, settle, calibrate, then all gestures or blinks only if breathing cannot be read, practice, use the app. Without consent, keyboard and dwell work.">
</picture>

The engine in [`src/engine/`](src/engine) is plain TypeScript with no DOM, so recorded sessions can be replayed through it. More in the [architecture](docs/ARCHITECTURE.md) and [specification](docs/SPEC.md).

## Where Presage SmartSpectra is used

Hushkey has no other way to read breath or eyes: every gesture comes from `@smartspectra/node-sdk` 3.5.0.

| SmartSpectra signal | What Hushkey does with it | Code |
| --- | --- | --- |
| Chest breathing trace (abdomen as fallback) | Finds a deliberate slow breath out: **Next** | [`breathSegmenter.ts`](src/engine/breathSegmenter.ts), [`switchMachine.ts`](src/engine/switchMachine.ts) |
| Face landmarks | Times each eye closure against your own open-eye level: **Select**, **Back** | [`metrics.ts`](src/shared/metrics.ts), [`eyeClosure.ts`](src/engine/eyeClosure.ts) |
| Blink detection | Fallback when no landmarks arrive | [`blinkTracker.ts`](src/engine/blinkTracker.ts) |
| Breathing-rate confidence | Breath gestures work only when the SDK vouches for the reading | [`signalGate.ts`](src/engine/signalGate.ts) |
| Talking detection | Holds gestures while you speak | [`signalGate.ts`](src/engine/signalGate.ts) |
| Camera validation | Says what to fix: no face, too dark, moving | [`signalGate.ts`](src/engine/signalGate.ts) |

The SDK starts in [`smartspectra.ts`](src/renderer/smartspectra.ts) and [`sdkBridge.ts`](electron/sdkBridge.ts). SDK telemetry is off and its optional LLM insights are not used.

## Run the desktop app

**Download** the Mac (Apple Silicon) or Windows (x64) build from the [latest release](https://github.com/CodewithJha/hushkey/releases/latest), then paste a free API key from [physiology.presagetech.com](https://physiology.presagetech.com/) into the first screen. You need a webcam.

Or run from source (Node.js 22.12 or newer):

```bash
git clone https://github.com/CodewithJha/hushkey.git
cd hushkey
npm ci
npm start
```

Instead of pasting the key, you can put `PRESAGE_API_KEY=...` in a `.env` file (`cp .env.example .env`); it is git-ignored. Calibration takes about a minute. To look around without a camera, use the [live site](https://codewithjha.github.io/hushkey/) or choose **Use keyboard or mouse instead**.

### Packaged builds

```bash
npm run dist:mac    # release/Hushkey-<version>-arm64.dmg and .zip
npm run dist:win    # release/Hushkey-<version>-win.zip
```

The builds contain no API key and are not signed with a paid developer certificate:

- **macOS:** on first launch, open **System Settings > Privacy & Security** and choose **Open Anyway**.
- **Windows:** if SmartScreen appears, choose **More info > Run anyway**.

### Platforms and limits

- Tested on macOS with Apple Silicon. The Windows build is cross-built on macOS and has not been run on Windows.
- The breath and blink defaults have not yet been tested with people who use switches.

## Privacy

- The camera never starts before you agree, and the app refuses camera access without recorded consent.
- Video is processed on your computer. It is never recorded or uploaded.
- Only timing thresholds, your consent choice and any API key or quick phrases you type are saved, on your computer.

Every stored item is listed in [consent and privacy](docs/CONSENT_AND_PRIVACY.md).

## Development

```bash
npm run check       # typecheck, lint, unit and UI tests, full build
npm run test:e2e    # Playwright tests for the app UI and the site
```

102 unit and UI tests (Vitest) and 34 Playwright tests run in CI. To tune the switch, record the numbers the engine receives (no video) and replay them:

```bash
HUSHKEY_RECORD=recordings/session.jsonl npm start
npm run replay -- recordings/session.jsonl
```

```text
src/engine/     switch logic, plain TypeScript
src/renderer/   SmartSpectra camera adapter
electron/       main process, consent gate, SDK bridge
renderer/       app UI (React)
site/           showcase site and browser simulator
tests/  e2e/    Vitest and Playwright
docs/           specification, architecture, privacy
```

## License

[MIT](LICENSE) © 2026 Priyanshu Jha
