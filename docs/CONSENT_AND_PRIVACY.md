# Hushkey: consent and privacy

## Explicit camera consent

- Hushkey shows a consent screen before any camera use. It explains:
  - the camera is used to read breathing movement, blinks and talking through the Presage SmartSpectra SDK;
  - processing happens on this device;
  - no video is stored or sent anywhere;
  - SDK telemetry is turned off;
  - dwell, keyboard and caregiver controls work without the camera;
  - consent can be withdrawn from the caregiver panel ("Stop camera & withdraw consent").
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
| Calibration profile | `userData/calibration.json` | derived thresholds only (cycle and exhale durations, amplitude, direction, blink durations) |
| Session log | memory; exportable as JSON or Markdown from the workbench (`hushkey:export-log` save dialog in Electron, browser download in fallback mode) | events: session start/stop, consent, calibration outcome including cancel, readiness and quality band, talking on/off, actions and sources, suppressed gestures, SDK status text |
| Alignment preview | renderer only, optional | live camera frames shown in the window for framing; never recorded or saved |

Not stored: video, images, raw breathing traces, blink streams, names or other personal data.

## API key

The Presage API key is read from the `PRESAGE_API_KEY` environment variable, or from a local `.env` file (git-ignored) that the app loads at startup without overriding existing variables. It is never committed or logged, and it is handed to the renderer only after consent.

## Local status bridge

The read-only status bridge listens only on `127.0.0.1` and returns status and summary counts, never video or raw signals.

## No medical claims

Hushkey is an access and communication aid. It does not diagnose, monitor, treat or make decisions about anyone's health. Breathing and blink signals are used only as deliberate switch inputs.
