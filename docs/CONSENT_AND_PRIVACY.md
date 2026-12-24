# Hushkey: consent and privacy

## Explicit camera consent

- Hushkey shows a consent screen before any camera use, every time the app starts. It says:
  - the camera, read by the Presage SmartSpectra SDK, is the switch;
  - video is read on this computer and is never recorded, saved or uploaded;
  - only breathing, blinks, eye openness and talking are read;
  - calibration timings and the consent choice are saved here, and SDK telemetry is off;
  - it is not a medical device, and the camera can be turned off at any time;
  - "Use keyboard or mouse instead" continues without the camera, and records consent as not given.
- Consent can be withdrawn from the caregiver panel ("Stop camera & withdraw consent").
- The decision is stored locally in `consent.json` in the app's userData folder, with the time and the consent text version. If the consent text changes, consent is asked again.
- Enforcement is in the main process, not only in the UI:
  - `hushkey:start` and `hushkey:calibrate` fail without consent;
  - frames sent by the renderer are ignored without consent;
  - the SDK configuration, including the API key, is only returned after consent;
  - the session permission handler grants camera (`media`) access only to this app's own window and only after consent.
- Withdrawing consent stops the session.

## On-device processing

The SmartSpectra SDK processes camera frames on the device. The API key is validated with Presage, as the SDK requires.

## SDK telemetry

The SDK is created with `enableTelemetry: false`. The SDK documents telemetry as session summaries and readiness reports, on by default; Hushkey opts out. The renderer config type fixes `enableTelemetry` to `false`.

## What is stored

| Data | Where | Contents |
| --- | --- | --- |
| Consent decision | `userData/consent.json` | granted yes/no, time, text version |
| Presage API key, only if typed into the app | `userData/.env`, readable by the current user only | the key, used to start SmartSpectra |
| Calibration profile | `userData/calibration.json` | derived thresholds only (cycle and exhale durations, amplitude, direction, blink durations) |
| Quick phrases | the app's local storage | the phrases and group names a caregiver saved |
| Session log | memory; exportable as JSON or Markdown from the caregiver panel (`hushkey:export-log` save dialog in Electron, browser download in fallback mode) | events: session start/stop, consent, calibration outcome including cancel, readiness and quality band, talking on/off, actions and sources, suppressed gestures, SDK status text |
| Session recording (off by default) | only the file named in `HUSHKEY_RECORD` | every number the engine received: chest trace, eye openness, breath confidence, talking and blink flags, validation codes, gesture thresholds, fallback inputs, with times. No video, images or face points |
| Alignment preview | renderer only, optional | live camera frames shown in the window for framing; never recorded or saved |

`userData` is `~/Library/Application Support/Hushkey` on macOS and `%APPDATA%\Hushkey` on Windows.

Never stored: video, images, face points, names. Raw breathing traces and blink streams are stored only when someone starts the app with `HUSHKEY_RECORD` set, to tune or debug the switch. Those files stay on this computer; delete them like any other file.

## API key

The Presage API key is read from the `PRESAGE_API_KEY` environment variable, or from a local `.env` file (git-ignored) that the app loads at startup without overriding existing variables. It is never committed or logged, and it is handed to the renderer only after consent.

## Local status bridge

The read-only status bridge listens only on `127.0.0.1` and returns status and summary counts, never video or raw signals.

## Caregiver phone alert (off by default)

A caregiver can turn on "Alert a phone on this Wi-Fi" in the desktop app. While it is on, the app serves one page on the local network at a random, unguessable address. The page can only read whether help is wanted and since when. It is plain HTTP, so anyone who can watch the Wi-Fi traffic could see that. It turns off when the caregiver turns it off or the app quits, and is never remembered.

## No medical claims

Hushkey is an access and communication aid. It does not diagnose, monitor, treat or make decisions about anyone's health. Breathing and blink signals are used only as deliberate switch inputs.
